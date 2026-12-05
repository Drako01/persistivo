import { mkdir, open, readdir } from "node:fs/promises";
import { join } from "node:path";
import { syntheticDemo } from "../../core/src/synthetic-demo.js";
import { rootGuard } from "./runtime-journal-store.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { localPath } from "./local-path.js";

type Guard = Awaited<ReturnType<typeof rootGuard>>;
export async function previewSyntheticDemo(
  root: string,
  engine: unknown,
  version: string,
  variant: unknown,
  binding?: Guard,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root)) throw Error("DEMO_ROOT_CHANGED");
  await guard.verify();
  const demo = syntheticDemo(engine, version, variant);
  const files = demo.entries.map(({ path, content }) => ({
    path,
    bytes: Buffer.byteLength(content),
    sha256: hash(content),
  }));
  const approvalSha256 = hash(
    JSON.stringify({
      kind: "create-synthetic-demo",
      workspaceSha256: guard.identitySha256,
      directory: demo.directory,
      engine: demo.engine,
      version,
      variant,
      files,
    }),
  );
  await guard.verify();
  return { ...demo, files, approvalSha256 };
}

/** Explicit create-only local sample, no database or Docker action.
 * A failed multi-file creation leaves its new folder for manual inspection;
 * it never deletes, replaces or resumes an existing directory. */
export async function publishSyntheticDemo(
  root: string,
  engine: unknown,
  version: string,
  variant: unknown,
  approval: unknown,
  current: () => boolean = () => true,
  binding?: Guard,
) {
  const parent = binding ?? (await rootGuard(root));
  const preview = await previewSyntheticDemo(
    root,
    engine,
    version,
    variant,
    parent,
  );
  if (approval !== preview.approvalSha256) throw Error("DEMO_APPROVAL");
  const active = async () => {
    if (!current()) throw Error("DEMO_CANCELLED");
    await parent.verify();
  };
  await active();
  const folder = join(parent.selected, preview.directory);
  await mkdir(folder, { mode: 0o700 });
  const guard = await rootGuard(folder);
  const sync = async (dir: Guard) => {
    await dir.verify();
    if (process.platform !== "linux") return;
    const handle = await open(dir.selected, "r");
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  };
  const write = async (dir: Guard, name: string, content: string) => {
    await active();
    await guard.verify();
    await dir.verify();
    const path = join(dir.selected, name);
    const handle = await open(path, "wx", 0o600);
    try {
      await handle.writeFile(content, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    if (hash(await readBounded(path, 262144)) !== hash(content))
      throw Error("DEMO_FILE_CHANGED");
    await sync(dir);
  };
  let migrations: Guard | undefined;
  try {
    if (preview.entries.some((entry) => entry.path.startsWith("migrations/"))) {
      await active();
      await guard.verify();
      const dir = join(folder, "migrations");
      await mkdir(dir, { mode: 0o700 });
      migrations = await rootGuard(dir);
    }
    for (const entry of preview.entries) {
      if (entry.path.startsWith("migrations/")) {
        if (!migrations) throw Error("DEMO_FILE_CHANGED");
        await write(migrations, entry.path.slice(11), entry.content);
      } else await write(guard, entry.path, entry.content);
    }
    for (const file of preview.files) {
      await active();
      await guard.verify();
      if (file.path.startsWith("migrations/")) await migrations?.verify();
      if (
        hash(await readBounded(join(folder, file.path), 262144)) !== file.sha256
      )
        throw Error("DEMO_FILE_CHANGED");
    }
    const receipt = demoReceipt(preview);
    await write(
      guard,
      "demo-receipt.json",
      JSON.stringify(receipt, null, 2) + "\n",
    );
    await sync(parent);
    await active();
    await guard.verify();
    await verifySyntheticDemo(root, engine, version, variant, parent);
    await active();
    return receipt;
  } catch {
    throw Error("DEMO_PARTIAL");
  }
}

function demoReceipt(
  preview: Awaited<ReturnType<typeof previewSyntheticDemo>>,
) {
  return {
    kind: "synthetic-demo-publication",
    engine: preview.engine,
    version: preview.version,
    variant: preview.variant,
    directory: preview.directory,
    files: preview.files,
    approvalSha256: preview.approvalSha256,
    created: true,
    executable: false,
    release: "INCONCLUSIVE",
  };
}

/** Read-only verification of the original deterministic fixture, not runtime evidence. */
export async function verifySyntheticDemo(
  root: string,
  engine: unknown,
  version: string,
  variant: unknown,
  binding?: Guard,
) {
  const parent = binding ?? (await rootGuard(root));
  const preview = await previewSyntheticDemo(
    root,
    engine,
    version,
    variant,
    parent,
  );
  const folder = await rootGuard(join(parent.selected, preview.directory));
  const expected = demoReceipt(preview);
  const expectedReceipt = JSON.stringify(expected, null, 2) + "\n";
  const checkInventory = async (dir: Guard, expectedNames: string[]) => {
    await parent.verify();
    await dir.verify();
    const names = (await readdir(dir.selected)).sort();
    if (JSON.stringify(names) !== JSON.stringify(expectedNames.sort()))
      throw Error("DEMO_INVENTORY_CHANGED");
    await dir.verify();
  };
  const rootNames = ["demo-receipt.json"];
  const nested = preview.files.filter((f) => f.path.startsWith("migrations/"));
  const migrations = nested.length
    ? await rootGuard(join(folder.selected, "migrations"))
    : undefined;
  if (migrations) rootNames.push("migrations");
  for (const file of preview.files) {
    const inMigrations = file.path.startsWith("migrations/");
    const dir = inMigrations ? migrations! : folder;
    const name = inMigrations ? file.path.slice(11) : file.path;
    if (!inMigrations) rootNames.push(name);
    await parent.verify();
    await folder.verify();
    await dir.verify();
    const bytes = await readBounded(join(dir.selected, name), 262144);
    if (bytes.length !== file.bytes || hash(bytes) !== file.sha256)
      throw Error("DEMO_FILE_CHANGED");
    await dir.verify();
  }
  await checkInventory(folder, rootNames);
  if (migrations)
    await checkInventory(
      migrations,
      nested.map((f) => f.path.slice(11)),
    );
  const receipt = await readLocalJson(
    folder.selected,
    "demo-receipt.json",
    16384,
  );
  if (!receipt.bytes.equals(Buffer.from(expectedReceipt)))
    throw Error("DEMO_RECEIPT_CHANGED");
  await migrations?.verify();
  await folder.verify();
  await parent.verify();
  return { ...expected, verified: true as const };
}
