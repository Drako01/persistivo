import { createHash } from "node:crypto";
import {
  constants,
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  realpathSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { localPath } from "./local-path.js";

type Row = Record<string, unknown>;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const text = (v: unknown): string => {
  if (typeof v !== "string" || v.length > 65536 || v.includes("\0"))
    throw Error("SQLITE_CATALOG_VALUE");
  return v;
};
const nullableText = (v: unknown) => (v === null ? null : text(v));
const integer = (v: unknown): number => {
  if (typeof v !== "number" || !Number.isSafeInteger(v))
    throw Error("SQLITE_CATALOG_VALUE");
  return v;
};
function rows(
  db: DatabaseSync,
  sql: string,
  limit: number,
  name?: string,
): Row[] {
  const statement = db.prepare(sql);
  const result = name === undefined ? statement.all() : statement.all(name);
  if (result.length > limit) throw Error("SQLITE_CATALOG_LIMIT");
  return result;
}
// Fixed metadata statements only. No business rows or imported SQL are queried.
export function readSqliteCatalog(db: DatabaseSync) {
  const version = text(
    db.prepare("SELECT sqlite_version() AS version").get()?.version,
  );
  const objects = rows(
    db,
    "SELECT type,name,tbl_name,sql FROM main.sqlite_schema ORDER BY type,name LIMIT 1001",
    1000,
  );
  const descriptions = rows(
    db,
    "SELECT name,type,wr,strict FROM pragma_table_list WHERE schema='main' ORDER BY name LIMIT 1002",
    1001,
  );
  let count = objects.length;
  const budget = (n: number) => {
    count += n;
    if (count > 10000) throw Error("SQLITE_CATALOG_LIMIT");
  };
  const tables = descriptions
    .filter((r) => r.type === "table" && r.name !== "sqlite_schema")
    .map((r) => {
      const name = text(r.name);
      const columns = rows(
        db,
        "SELECT cid,name,type,[notnull],dflt_value,pk,hidden FROM pragma_table_xinfo(?) ORDER BY cid LIMIT 1601",
        1600,
        name,
      ).map((c) => ({
        ordinal: integer(c.cid),
        name: text(c.name),
        declaredType: text(c.type),
        notNull: integer(c.notnull) === 1,
        defaultSha256: c.dflt_value === null ? null : hash(text(c.dflt_value)),
        primaryOrdinal: integer(c.pk),
        hidden: integer(c.hidden),
      }));
      const foreignKeys = rows(
        db,
        "SELECT id,seq,[table],[from],[to],on_update,on_delete,match FROM pragma_foreign_key_list(?) ORDER BY id,seq LIMIT 257",
        256,
        name,
      ).map((f) => ({
        id: integer(f.id),
        sequence: integer(f.seq),
        targetTable: text(f.table),
        from: text(f.from),
        to: nullableText(f.to),
        onUpdate: text(f.on_update),
        onDelete: text(f.on_delete),
        match: text(f.match),
      }));
      const indexes = rows(
        db,
        "SELECT name,[unique],origin,partial FROM pragma_index_list(?) ORDER BY name LIMIT 257",
        256,
        name,
      ).map((i) => {
        const indexName = text(i.name);
        const entries = rows(
          db,
          "SELECT seqno,cid,name,[desc],coll,[key] FROM pragma_index_xinfo(?) ORDER BY seqno LIMIT 257",
          256,
          indexName,
        ).map((x) => ({
          sequence: integer(x.seqno),
          columnId: integer(x.cid),
          name: nullableText(x.name),
          descending: integer(x.desc) === 1,
          collation: nullableText(x.coll),
          key: integer(x.key) === 1,
        }));
        budget(entries.length);
        return {
          name: indexName,
          unique: integer(i.unique) === 1,
          origin: text(i.origin),
          partial: integer(i.partial) === 1,
          entries,
        };
      });
      budget(columns.length + foreignKeys.length + indexes.length);
      return {
        name,
        withoutRowid: integer(r.wr) === 1,
        strict: integer(r.strict) === 1,
        columns,
        foreignKeys,
        indexes,
      };
    });
  const schemaObjects = objects.map((o) => ({
    type: text(o.type),
    name: text(o.name),
    table: text(o.tbl_name),
    ddlSha256: o.sql === null ? null : hash(text(o.sql)),
  }));
  // Raw names and declared types stay internal; consumers must use explicit local preview or the redacted summary.
  return {
    schemaVersion: 1 as const,
    family: "sqlite" as const,
    version,
    scope: "main" as const,
    tables,
    schemaObjects,
    omissions: [
      "RAW_DDL_EXPRESSIONS",
      "VIRTUAL_TABLE_DETAILS",
      "BUSINESS_ROWS",
      "EFFECTIVE_SOURCE_WRITE_PERMISSIONS",
    ],
  };
}
export type SqliteSnapshot = ReturnType<typeof readSqliteCatalog>;
export function compareSqliteCatalog(
  before: SqliteSnapshot,
  after: SqliteSnapshot,
) {
  const comparable =
    before.family === after.family &&
    before.version === after.version &&
    before.scope === after.scope;
  const left = new Map(
    before.tables.map((t) => [t.name, hash(JSON.stringify(t))]),
  );
  const right = new Map(
    after.tables.map((t) => [t.name, hash(JSON.stringify(t))]),
  );
  let added = 0,
    removed = 0,
    changed = 0;
  if (comparable) {
    for (const [name, digest] of left) {
      if (!right.has(name)) removed++;
      else if (right.get(name) !== digest) changed++;
    }
    for (const name of right.keys()) if (!left.has(name)) added++;
  }
  return {
    comparable,
    added,
    removed,
    changed,
    ddlChanged: comparable
      ? hash(JSON.stringify(before.schemaObjects)) !==
        hash(JSON.stringify(after.schemaObjects))
      : null,
    verdict: "INCONCLUSIVE" as const,
  };
}
export function summarizeSqliteCatalog(snapshot: SqliteSnapshot) {
  return {
    schemaVersion: 1,
    family: snapshot.family,
    version: snapshot.version,
    tables: snapshot.tables.length,
    columns: snapshot.tables.reduce((sum, t) => sum + t.columns.length, 0),
    foreignKeys: snapshot.tables.reduce(
      (sum, t) => sum + t.foreignKeys.length,
      0,
    ),
    indexes: snapshot.tables.reduce((sum, t) => sum + t.indexes.length, 0),
    digest: hash(JSON.stringify(snapshot)),
    omissions: snapshot.omissions,
    release: "INCONCLUSIVE" as const,
  };
}
function absent(path: string) {
  try {
    lstatSync(path);
    throw Error("SQLITE_SOURCE_SIDECAR");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
}
function identity(path: string) {
  const s = lstatSync(path, { bigint: true });
  if (
    !s.isFile() ||
    s.isSymbolicLink() ||
    s.nlink !== 1n ||
    realpathSync(path) !== path
  )
    throw Error("SQLITE_SOURCE_UNSAFE");
  return s;
}
const same = (a: ReturnType<typeof identity>, b: ReturnType<typeof identity>) =>
  a.dev === b.dev &&
  a.ino === b.ino &&
  a.size === b.size &&
  a.mtimeNs === b.mtimeNs &&
  a.ctimeNs === b.ctimeNs;
// This conservative source connector intentionally refuses WAL/hot-journal sources.
// Opening an arbitrary WAL source read-only can still create a -shm file.
export function inspectSqliteSource(
  root: string,
  filename: string,
): SqliteSnapshot {
  if (!/^[A-Za-z0-9_-]{1,80}\.(?:db|sqlite|sqlite3)$/.test(filename))
    throw Error("SQLITE_SOURCE_NAME");
  const folder = localPath(root);
  const parent = lstatSync(folder, { bigint: true });
  if (
    !parent.isDirectory() ||
    parent.isSymbolicLink() ||
    realpathSync(folder) !== folder
  )
    throw Error("SQLITE_SOURCE_ROOT");
  const path = join(folder, filename),
    before = identity(path);
  if (before.size < 100n || before.size > 67108864n)
    throw Error("SQLITE_SOURCE_SIZE");
  for (const suffix of ["-wal", "-shm", "-journal"]) absent(path + suffix);
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  let db: DatabaseSync | undefined;
  try {
    const opened = fstatSync(fd, { bigint: true });
    if (
      !opened.ino ||
      opened.size !== before.size ||
      (process.platform !== "win32" && !same(before, opened))
    )
      throw Error("SQLITE_SOURCE_CHANGED");
    const header = Buffer.alloc(100);
    if (
      readSync(fd, header, 0, 100, 0) !== 100 ||
      header.subarray(0, 16).toString("latin1") !== "SQLite format 3\0" ||
      header[18] !== 1 ||
      header[19] !== 1
    )
      throw Error("SQLITE_SOURCE_WAL_OR_FORMAT");
    db = new DatabaseSync(path, {
      readOnly: true,
      allowExtension: false,
      enableForeignKeyConstraints: true,
    });
    db.exec(
      "PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1000; BEGIN;",
    );
    const snapshot = readSqliteCatalog(db);
    db.exec("ROLLBACK;");
    db.close();
    db = undefined;
    if (
      !same(before, identity(path)) ||
      !same(opened, fstatSync(fd, { bigint: true }))
    )
      throw Error("SQLITE_SOURCE_CHANGED");
    const reopened = openSync(
      path,
      constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
    );
    try {
      if (!same(opened, fstatSync(reopened, { bigint: true })))
        throw Error("SQLITE_SOURCE_CHANGED");
    } finally {
      closeSync(reopened);
    }
    const current = lstatSync(folder, { bigint: true });
    if (
      current.dev !== parent.dev ||
      current.ino !== parent.ino ||
      realpathSync(folder) !== folder
    )
      throw Error("SQLITE_SOURCE_CHANGED");
    for (const suffix of ["-wal", "-shm", "-journal"]) absent(path + suffix);
    return snapshot;
  } catch {
    throw Error("SQLITE_SOURCE_BLOCKED");
  } finally {
    try {
      db?.close();
    } finally {
      closeSync(fd);
    }
  }
}
