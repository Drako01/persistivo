import { mkdir, writeFile, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
/** New, isolated workspace only; never write into the operator's actual project. */
export async function writeProductSmokeFixture(workspace) {
  const migrations = join(workspace, "migrations");
  await mkdir(migrations);
  await writeFile(
    join(workspace, "persistivo-engine.json"),
    JSON.stringify({
      schemaVersion: 1,
      engine: "sqlite",
      version: "3.49.1",
      directory: "migrations",
      mode: "offline",
    }) + "\n",
    { flag: "wx", mode: 0o600 },
  );
  await writeFile(
    join(migrations, "001_init.sql"),
    "CREATE TABLE items (id INTEGER PRIMARY KEY);\n",
    { flag: "wx", mode: 0o600 },
  );
  await writeFile(join(migrations, "002_drop.sql"), "DROP TABLE items;\n", {
    flag: "wx",
    mode: 0o600,
  });
  const sha = (v) => createHash("sha256").update(v).digest("hex");
  const put = (file, value) =>
    writeFile(join(workspace, file), JSON.stringify(value) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
  const snapshot = {
    schemaVersion: 1,
    family: "sqlite",
    version: "3.49.1",
    scopeSha256: sha("scope"),
    sourceSha256: sha("source"),
    objects: [
      {
        key: sha("items"),
        digest: sha("before"),
        dependencies: [sha("parent")],
      },
      { key: sha("parent"), digest: sha("parent-content"), dependencies: [] },
    ],
    omissions: ["RAW_NAMES"],
  };
  await put("m2-integrated.json", {
    schemaVersion: 2,
    engine: "sqlite",
    version: "3.49.1",
    directory: "migrations",
    mode: "offline",
    evidence: {
      ledger: "m2-ledger.json",
      before: "m2-before.json",
      after: "m2-after.json",
    },
  });
  await put("m2-ledger.json", {
    schemaVersion: 1,
    family: "sqlite",
    version: "3.49.1",
    entries: [
      {
        name: "001_init.sql",
        sha256: sha(await readFile(join(migrations, "001_init.sql"))),
      },
    ],
  });
  await put("m2-before.json", snapshot);
  await put("m2-after.json", {
    ...snapshot,
    objects: [{ ...snapshot.objects[0], digest: sha("after") }],
  });
}

export function relationalSmokePlan(version) {
  const column = (
    name,
    type = "integer",
    nullable = false,
    primary = false,
  ) => ({ name, type, nullable, primary });
  const add = {
    kind: "add-column",
    table: "orders",
    column: column("currency", "text", true),
  };
  const fill = {
    kind: "backfill-null",
    table: "orders",
    column: "currency",
    value: "ARS",
  };
  return {
    schemaVersion: 1,
    engine: "sqlite",
    version,
    setup: [
      {
        kind: "create-table",
        table: "orders",
        columns: [column("id", "integer", false, true), column("amount")],
      },
      {
        kind: "insert",
        table: "orders",
        columns: ["id", "amount"],
        values: [1, 10],
      },
    ],
    up: [add, fill],
    down: [{ kind: "drop-column", table: "orders", column: "currency" }],
    forward: [add, fill],
    beforeChecks: [
      { id: "rows", kind: "count", table: "orders", expected: 1 },
      {
        id: "sum",
        kind: "sum",
        table: "orders",
        column: "amount",
        expected: 10,
      },
    ],
    afterChecks: [
      { id: "rows", kind: "count", table: "orders", expected: 1 },
      {
        id: "filled",
        kind: "null-count",
        table: "orders",
        column: "currency",
        expected: 0,
      },
      {
        id: "sum",
        kind: "sum",
        table: "orders",
        column: "amount",
        expected: 10,
      },
    ],
  };
}
