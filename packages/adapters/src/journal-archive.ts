import { randomBytes } from "node:crypto";
import { link, lstat, open, realpath, unlink } from "node:fs/promises";
import { join } from "node:path";
import { journalSummary } from "./journal-analysis.js";
import { readLocalJson } from "./local-file.js";
import { localPath } from "./local-path.js";

// Explicit local export only. No overwrite, no resource cleanup, no automatic retention.
// Publish with hard link (same filesystem) so competing writers cannot replace an archive.
export async function archiveJournal(root: string, file: string) {
  const selected = localPath(root);
  const before = await lstat(selected, { bigint: true });
  if (
    !before.isDirectory() ||
    before.isSymbolicLink() ||
    (await realpath(selected)) !== selected
  )
    throw new Error("UNSAFE_ARCHIVE_ROOT");
  const review = await journalSummary(selected, file);
  const basename = "journal-review-" + review.inputSha256 + ".json";
  const output = join(selected, basename);
  const temporary = join(
    selected,
    ".persistivo-review-" + randomBytes(16).toString("hex") + ".tmp",
  );
  const assertRoot = async () => {
    const now = await lstat(selected, { bigint: true });
    if (
      !now.isDirectory() ||
      now.isSymbolicLink() ||
      now.dev !== before.dev ||
      now.ino !== before.ino ||
      (await realpath(selected)) !== selected
    )
      throw new Error("ARCHIVE_ROOT_CHANGED");
  };
  const content = JSON.stringify(review, null, 2) + "\n";
  await assertRoot();
  const handle = await open(temporary, "wx", 0o600);
  const identity = await handle.stat({ bigint: true });
  let closed = false;
  try {
    await handle.writeFile(content, "utf8");
    await handle.sync();
    await handle.close();
    closed = true;
    await assertRoot();
    const temp = await lstat(temporary, { bigint: true });
    // Windows reports handle/path identity differently; require a regular file and exact size,
    // and verify the published bytes below. No use in an actively hostile directory.
    if (
      !temp.isFile() ||
      temp.isSymbolicLink() ||
      temp.size !== BigInt(Buffer.byteLength(content)) ||
      (process.platform !== "win32" &&
        (temp.dev !== identity.dev || temp.ino !== identity.ino))
    )
      throw new Error("ARCHIVE_TEMP_CHANGED");
    try {
      await link(temporary, output);
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !("code" in error) ||
        error.code !== "EEXIST"
      )
        throw error;
      const existing = await readLocalJson(selected, basename, 65536);
      if (existing.bytes.toString("utf8") !== content)
        throw new Error("ARCHIVE_COLLISION");
      return {
        kind: "journal-review-archive" as const,
        created: false,
        inputSha256: review.inputSha256,
        verdict: "BLOCKED" as const,
      };
    }
    const published = await readLocalJson(selected, basename, 65536);
    if (published.bytes.toString("utf8") !== content)
      throw new Error("ARCHIVE_CHANGED");
    return {
      kind: "journal-review-archive" as const,
      created: true,
      inputSha256: review.inputSha256,
      verdict: "BLOCKED" as const,
    };
  } finally {
    if (!closed) await handle.close();
    // Only delete our exact temporary path if its identity remains verifiable.
    await assertRoot();
    const temp = await lstat(temporary, { bigint: true });
    if (
      temp.isFile() &&
      !temp.isSymbolicLink() &&
      temp.dev === identity.dev &&
      temp.ino === identity.ino
    )
      await unlink(temporary);
    else if (
      process.platform === "win32" &&
      temp.isFile() &&
      !temp.isSymbolicLink()
    ) {
      // Compare two handle identities rather than trusting a Windows path stat.
      const check = await open(temporary, "r");
      try {
        const stat = await check.stat({ bigint: true });
        if (
          stat.dev !== identity.dev ||
          stat.ino !== identity.ino ||
          stat.ino === 0n
        )
          throw new Error("ARCHIVE_TEMP_RESIDUAL");
      } finally {
        await check.close();
      }
      await unlink(temporary);
    } else throw new Error("ARCHIVE_TEMP_RESIDUAL");
  }
}
