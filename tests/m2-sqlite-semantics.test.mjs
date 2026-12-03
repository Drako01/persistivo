import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function withDatabase(run) {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON");
    assert.equal(db.prepare("PRAGMA foreign_keys").get().foreign_keys, 1);
    run(db);
  } finally {
    db.close();
  }
}

test("SQLite: composite uniqueness, NULL, CHECK and primary key", () => {
  withDatabase((db) => {
    db.exec(`CREATE TABLE entry (
      id INTEGER PRIMARY KEY, tenant INTEGER NOT NULL, external TEXT,
      amount INTEGER NOT NULL CHECK(amount >= 0), UNIQUE(tenant, external)
    ) STRICT`);
    const insert = db.prepare("INSERT INTO entry VALUES (?, ?, ?, ?)");
    insert.run(1, 1, "A", 0);
    insert.run(2, 2, "A", 1);
    insert.run(3, 1, null, 0);
    insert.run(4, 1, null, 0);
    assert.throws(() => insert.run(5, 1, "A", 0), /UNIQUE constraint/);
    assert.throws(() => insert.run(1, 3, "B", 0), /UNIQUE constraint/);
    assert.throws(() => insert.run(5, null, "B", 0), /NOT NULL constraint/);
    assert.throws(() => insert.run(5, 1, "B", -1), /CHECK constraint/);
    assert.equal(db.prepare("SELECT count(*) AS n FROM entry").get().n, 4);
  });
});

test("SQLite: deferred FK repair, orphan rejection and cascade", () => {
  withDatabase((db) => {
    db.exec(`CREATE TABLE parent (id INTEGER PRIMARY KEY);
      CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER,
      FOREIGN KEY(parent_id) REFERENCES parent(id)
      ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY DEFERRED)`);
    db.exec("BEGIN; INSERT INTO child VALUES (1, 7)");
    assert.throws(() => db.exec("COMMIT"), /FOREIGN KEY constraint/);
    db.exec("INSERT INTO parent VALUES (7); COMMIT");
    db.exec("UPDATE parent SET id = 8 WHERE id = 7");
    assert.equal(db.prepare("SELECT parent_id FROM child").get().parent_id, 8);
    db.exec("DELETE FROM parent WHERE id = 8");
    assert.equal(db.prepare("SELECT count(*) AS n FROM child").get().n, 0);
    db.exec("BEGIN; INSERT INTO child VALUES (2, 99)");
    assert.throws(() => db.exec("COMMIT"), /FOREIGN KEY constraint/);
    db.exec("ROLLBACK");
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  });
});

test("SQLite: strict integer bounds, affinity and defaults", () => {
  withDatabase((db) => {
    db.exec(`CREATE TABLE strict_value (value INTEGER NOT NULL) STRICT;
      CREATE TABLE loose_value (value VARCHAR(2));
      INSERT INTO loose_value VALUES ('long')`);
    const insert = db.prepare("INSERT INTO strict_value VALUES (?)");
    insert.run(9223372036854775807n);
    insert.run(-9223372036854775808n);
    assert.throws(() => insert.run("9223372036854775808"), /REAL value/);
    assert.throws(() => insert.run("invalid"), /TEXT value/);
    assert.throws(() => insert.run(null), /NOT NULL constraint/);
    assert.equal(
      db.prepare("SELECT length(value) AS n FROM loose_value").get().n,
      4,
    );
    assert.throws(
      () =>
        db.exec("ALTER TABLE strict_value ADD COLUMN required TEXT NOT NULL"),
      /NOT NULL column/,
    );
    db.exec(
      "ALTER TABLE strict_value ADD COLUMN required TEXT NOT NULL DEFAULT 'x'",
    );
    assert.equal(
      db
        .prepare("SELECT count(*) AS n FROM strict_value WHERE required = 'x'")
        .get().n,
      2,
    );
  });
});

test("SQLite: failed unique index and transactional DDL", () => {
  withDatabase((db) => {
    db.exec("CREATE TABLE item (v INTEGER); INSERT INTO item VALUES (1), (1)");
    db.exec("BEGIN; CREATE INDEX idx_item ON item(v)");
    assert.throws(
      () => db.exec("CREATE UNIQUE INDEX idx_unique ON item(v)"),
      /UNIQUE constraint/,
    );
    db.exec("ROLLBACK");
    assert.equal(db.prepare("PRAGMA index_list(item)").all().length, 0);
    assert.equal(db.prepare("SELECT count(*) AS n FROM item").get().n, 2);
    db.exec(
      "DELETE FROM item WHERE rowid = 2; CREATE UNIQUE INDEX idx_unique ON item(v)",
    );
    assert.throws(
      () => db.exec("INSERT INTO item VALUES (1)"),
      /UNIQUE constraint/,
    );
  });
});

test("SQLite: writer contention in a private disposable database", () => {
  const root = mkdtempSync(join(tmpdir(), "persistivo-m2-lock-"));
  try {
    const a = new DatabaseSync(join(root, "lock.sqlite"));
    try {
      a.exec(
        "CREATE TABLE item (v INTEGER); BEGIN IMMEDIATE; INSERT INTO item VALUES (1)",
      );
      const b = new DatabaseSync(join(root, "lock.sqlite"));
      try {
        b.exec("PRAGMA busy_timeout = 0");
        assert.throws(() => b.exec("BEGIN IMMEDIATE"), /database is locked/);
        a.exec("COMMIT");
        b.exec("BEGIN IMMEDIATE; INSERT INTO item VALUES (2); COMMIT");
        assert.equal(b.prepare("SELECT count(*) AS n FROM item").get().n, 2);
      } finally {
        b.close();
      }
    } finally {
      a.close();
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
