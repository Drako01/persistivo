import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  symlinkSync,
  realpathSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  inspectSqliteSource,
  summarizeSqliteCatalog,
  compareSqliteCatalog,
  readSqliteCatalog,
} from "../dist/packages/adapters/src/sqlite-catalog.js";

test("real SQLite metadata-only catalog preserves source bytes and engine semantics", () => {
  const dir = mkdtempSync(
    join(realpathSync(tmpdir()), "persistivo-sqlite-test-"),
  );
  try {
    const path = join(dir, "source.db");
    const db = new DatabaseSync(path);
    db.exec(
      "CREATE TABLE parents(id INTEGER PRIMARY KEY); CREATE TABLE child(id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES parents(id) ON DELETE CASCADE, label TEXT DEFAULT 'SECRET_CANARY', quantity INTEGER NOT NULL); CREATE UNIQUE INDEX ux ON child(label COLLATE NOCASE DESC) WHERE quantity>0; INSERT INTO parents VALUES(1); INSERT INTO child VALUES(1,1,'PRIVATE_ROW',2);",
    );
    db.close();
    const bytes = readFileSync(path);
    const catalog = inspectSqliteSource(dir, "source.db"),
      summary = summarizeSqliteCatalog(catalog);
    assert.deepEqual(readFileSync(path), bytes);
    assert.equal(summary.tables, 2);
    assert.equal(summary.columns, 5);
    assert.equal(summary.foreignKeys, 1);
    assert.equal(summary.indexes, 1);
    const child = catalog.tables.find((t) => t.name === "child");
    assert.equal(child.foreignKeys[0].onDelete, "CASCADE");
    assert.equal(child.indexes[0].partial, true);
    assert.equal(child.indexes[0].entries[0].descending, true);
    assert.ok(child.columns.find((c) => c.name === "label").defaultSha256);
    assert.ok(!JSON.stringify(catalog).includes("PRIVATE_ROW"));
    assert.ok(!JSON.stringify(catalog).includes("SECRET_CANARY"));
    assert.ok(!JSON.stringify(summary).includes("child"));
    const writer = new DatabaseSync(path);
    writer.exec("ALTER TABLE child ADD COLUMN active INTEGER");
    const later = readSqliteCatalog(writer);
    writer.close();
    assert.equal(compareSqliteCatalog(catalog, later).changed, 1);
    assert.equal(compareSqliteCatalog(catalog, later).ddlChanged, true);
    assert.equal(
      compareSqliteCatalog(catalog, { ...later, version: "3.0.0" }).comparable,
      false,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("real SQLite rejects traversal, corrupted sources, sidecars, symlinks and WAL source files", () => {
  const dir = mkdtempSync(
    join(realpathSync(tmpdir()), "persistivo-sqlite-test-"),
  );
  try {
    const file = join(dir, "source.db"),
      db = new DatabaseSync(file);
    db.exec("CREATE TABLE t(id INTEGER);");
    db.close();
    assert.throws(
      () => inspectSqliteSource(dir, "../source.db"),
      /SQLITE_SOURCE_NAME/,
    );
    writeFileSync(join(dir, "broken.db"), Buffer.alloc(1024));
    assert.throws(
      () => inspectSqliteSource(dir, "broken.db"),
      /SQLITE_SOURCE_BLOCKED/,
    );
    writeFileSync(file + "-wal", "not a journal");
    assert.throws(
      () => inspectSqliteSource(dir, "source.db"),
      /SQLITE_SOURCE_SIDECAR/,
    );
    rmSync(file + "-wal");
    if (process.platform !== "win32") {
      symlinkSync(file, join(dir, "alias.db"));
      assert.throws(
        () => inspectSqliteSource(dir, "alias.db"),
        /SQLITE_SOURCE_UNSAFE/,
      );
    }
    const wal = new DatabaseSync(file);
    wal.exec("PRAGMA journal_mode=WAL; INSERT INTO t VALUES(1);");
    wal.close();
    assert.throws(
      () => inspectSqliteSource(dir, "source.db"),
      /SQLITE_SOURCE_BLOCKED|SQLITE_SOURCE_SIDECAR/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
