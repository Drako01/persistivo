import { randomBytes, createHash } from "node:crypto";
import { link, lstat, open, opendir, realpath, unlink } from "node:fs/promises";
import { join } from "node:path";
import {
  inspectRuntimeJournal,
  parseRuntimeJournalEntry,
  runtimeJournalLimit,
  runtimeRunId,
  type RuntimeCheckpoint,
} from "../../core/src/runtime-journal.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { localPath } from "./local-path.js";

const hash = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
const name = (id: string, seq: number) =>
  "runtime-" + id + "-" + String(seq).padStart(3, "0") + ".json";
export async function rootGuard(root: string) {
  const selected = localPath(root),
    before = await lstat(selected, { bigint: true });
  if (
    !before.isDirectory() ||
    before.ino === 0n ||
    before.isSymbolicLink() ||
    (await realpath(selected)) !== selected
  )
    throw new Error("UNSAFE_JOURNAL_ROOT");
  const verify = async () => {
    const s = await lstat(selected, { bigint: true });
    if (
      !s.isDirectory() ||
      s.isSymbolicLink() ||
      s.dev !== before.dev ||
      s.ino !== before.ino ||
      (await realpath(selected)) !== selected
    )
      throw new Error("JOURNAL_ROOT_CHANGED");
  };
  const identitySha256 = hash(
    JSON.stringify([selected, before.dev.toString(), before.ino.toString()]),
  );
  return { selected, verify, identitySha256 };
}
async function syncDirectory(path: string) {
  if (process.platform !== "linux") return; // file sync only on other platforms
  const h = await open(path, "r");
  try {
    await h.sync();
  } finally {
    await h.close();
  }
}
export async function createRuntimeJournal(root: string) {
  const guard = await rootGuard(root),
    { selected, verify } = guard,
    runId = randomBytes(16).toString("hex");
  const records: { entry: unknown; sha256: string }[] = [];
  let writing = false,
    failed = false;
  return {
    runId,
    append: async (checkpoint: RuntimeCheckpoint) => {
      if (writing || failed) throw new Error("JOURNAL_WRITE_BLOCKED");
      writing = true;
      try {
        const seq = records.length + 1;
        const entry = parseRuntimeJournalEntry({
          schemaVersion: 2,
          kind: "runtime-checkpoint",
          runId,
          seq,
          previousSha256: records.at(-1)?.sha256 ?? null,
          checkpoint,
        });
        const bytes = JSON.stringify(entry) + "\n",
          digest = hash(bytes);
        inspectRuntimeJournal([...records, { entry, sha256: digest }]);
        await verify();
        await publishRuntimeArtifact(selected, name(runId, seq), bytes, guard);
        await verify();
        records.push({ entry, sha256: digest });
      } catch (e) {
        failed = true;
        throw e;
      } finally {
        writing = false;
      }
    },
  };
}
export async function readRuntimeJournal(root: string, input: string) {
  const runId = runtimeRunId(input),
    { selected, verify } = await rootGuard(root);
  const matches: string[] = [];
  let entries = 0;
  for await (const item of await opendir(selected)) {
    if (++entries > 10000) throw new Error("JOURNAL_ROOT_LIMIT");
    if (!item.name.startsWith("runtime-" + runId + "-")) continue;
    if (
      !item.isFile() ||
      item.isSymbolicLink() ||
      !/^runtime-[a-f0-9]{32}-\d{3}\.json$/.test(item.name)
    )
      throw new Error("INVALID_JOURNAL_ENTRY");
    matches.push(item.name);
    if (matches.length > runtimeJournalLimit) throw new Error("JOURNAL_LIMIT");
  }
  matches.sort();
  const records = [];
  for (const [i, file] of matches.entries()) {
    if (file !== name(runId, i + 1)) throw new Error("JOURNAL_GAP");
    await verify();
    const raw = await readLocalJson(selected, file, 8192);
    const entry = parseRuntimeJournalEntry(raw.value);
    if (entry.runId !== runId) throw new Error("JOURNAL_ID_MISMATCH");
    records.push({ entry, sha256: hash(raw.bytes) });
  }
  await verify();
  return inspectRuntimeJournal(records);
}

// Shared append-only artifact publication; filenames are reserved and input is bounded.
export async function publishRuntimeArtifact(
  root: string,
  file: string,
  bytes: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const snapshot =
    /^relational-snapshot-[a-f0-9]{32}-(?:setup|up|down|forward)-snapshot-(?:before|after)\.json$/.test(
      file,
    ) || /^workspace-snapshot-[a-f0-9]{32}-(?:before|after)\.json$/.test(file);
  const plan = /^relational-plan-[a-f0-9]{32}\.json$/.test(file);
  const report = /^m5-report-[a-f0-9]{64}\.json$/.test(file);
  const rendered = /^m5-export-[a-f0-9]{64}\.(md|xml)$/.test(file);
  const maxBytes = snapshot
    ? 1048576
    : plan || report || rendered
      ? 262144
      : 65536;
  if (
    (!snapshot &&
      !plan &&
      !report &&
      !rendered &&
      !/^(?:m9-(?:mongo|mssql)-[a-f0-9]{32}-\d{3}|cleanup-[a-f0-9]{32}-[a-f0-9]{32}-\d{2}|relational-cleanup-[a-f0-9]{32}|m4-workspace-check-[a-f0-9]{32}-[a-z0-9_]{1,64}-(?:intent|observed)|m4-restore-approval-[a-f0-9]{32}|relational-evidence-[a-f0-9]{32}|relational-[a-f0-9]{32}-\d{3}|runtime-[a-f0-9]{32}-\d{3}|runtime-evidence-[a-f0-9]{32}|independent-[a-f0-9]{32}-\d{3}|typed-[a-f0-9]{32}-\d{3}|statement-[a-f0-9]{32}-\d{3}|statement-binding-[a-f0-9]{32}|workspace-[a-f0-9]{32}-\d{3}|workspace-binding-[a-f0-9]{32}|workspace-evidence-[a-f0-9]{32}|workspace-independent-binding-[a-f0-9]{32}|workspace-independent-evidence-[a-f0-9]{32}|workspace-cleanup-[a-f0-9]{32}-(?:runtime|origin|destination))\.json$/.test(
        file,
      )) ||
    Buffer.byteLength(bytes) > maxBytes
  )
    throw new Error("INVALID_RUNTIME_ARTIFACT");
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root)) throw Error("JOURNAL_ROOT_CHANGED");
  const { selected, verify } = guard,
    digest = hash(bytes);
  await verify();
  const temp = join(
      selected,
      ".persistivo-runtime-" + randomBytes(16).toString("hex") + ".tmp",
    ),
    out = join(selected, file);
  const h = await open(temp, "wx", 0o600);
  const identity = await h.stat({ bigint: true });
  const verifyTemp = async (size?: number) => {
    await verify();
    const named = await lstat(temp, { bigint: true });
    if (
      !named.isFile() ||
      named.isSymbolicLink() ||
      (await realpath(temp)) !== temp
    )
      throw Error("JOURNAL_TEMP_CHANGED");
    const check = await open(temp, "r");
    try {
      const actual = await check.stat({ bigint: true });
      if (
        !actual.isFile() ||
        actual.ino === 0n ||
        actual.dev !== identity.dev ||
        actual.ino !== identity.ino ||
        (size !== undefined && actual.size !== BigInt(size)) ||
        (process.platform !== "win32" &&
          (actual.dev !== named.dev || actual.ino !== named.ino))
      )
        throw Error("JOURNAL_TEMP_CHANGED");
    } finally {
      await check.close();
    }
  };
  try {
    try {
      await h.writeFile(bytes, "utf8");
      await h.sync();
    } finally {
      await h.close();
    }
    await verifyTemp(Buffer.byteLength(bytes));
    if (hash(await readBounded(temp, maxBytes)) !== digest)
      throw Error("JOURNAL_TEMP_CHANGED");
    await verifyTemp(Buffer.byteLength(bytes));
    await link(temp, out); // immutable publish: never overwrite
    const actual = rendered
      ? await readBounded(out, maxBytes)
      : (await readLocalJson(selected, file, maxBytes)).bytes;
    if (hash(actual) !== digest) throw Error("JOURNAL_PUBLISH_CHANGED");
    await syncDirectory(selected);
    await verify();
    return digest;
  } finally {
    // A failed append does not grant permission to delete a replaced temp or
    // an existing final artifact. Only our exact temporary inode is removed.
    await verifyTemp();
    await unlink(temp);
    await syncDirectory(selected);
  }
}
