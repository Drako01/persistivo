// The caller creates a private, disposable PostgreSQL cluster with a private socket.
// All statements and assertions are fixed synthetic fixtures, never workspace SQL.
import assert from "node:assert/strict";

export function runM2Semantics(sql) {
  const rejected = (statement, reason) =>
    assert.throws(
      () => sql(statement),
      (e) => reason.test(String(e.stderr)),
    );
  sql("CREATE SCHEMA m2_fixture");
  try {
    sql("CREATE TABLE m2_fixture.parent (id integer PRIMARY KEY)");
    sql(
      "CREATE TABLE m2_fixture.child (id integer PRIMARY KEY, parent_id integer REFERENCES m2_fixture.parent(id) ON UPDATE CASCADE ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED)",
    );
    rejected(
      "BEGIN; INSERT INTO m2_fixture.child VALUES (1, 7); COMMIT",
      /foreign key constraint/,
    );
    assert.equal(sql("SELECT count(*) FROM m2_fixture.child"), "0");
    sql(
      "BEGIN; INSERT INTO m2_fixture.child VALUES (1, 7); INSERT INTO m2_fixture.parent VALUES (7); COMMIT",
    );
    sql("UPDATE m2_fixture.parent SET id=8 WHERE id=7");
    assert.equal(sql("SELECT parent_id FROM m2_fixture.child"), "8");
    sql("DELETE FROM m2_fixture.parent WHERE id=8");
    assert.equal(sql("SELECT count(*) FROM m2_fixture.child"), "0");

    sql(
      "CREATE TABLE m2_fixture.entry (id integer PRIMARY KEY, tenant integer NOT NULL, external text, value integer, UNIQUE (tenant, external))",
    );
    sql(
      "INSERT INTO m2_fixture.entry VALUES (1, 1, 'A', 32768), (2, 2, 'A', NULL), (3, 1, NULL, -1), (4, 1, NULL, 10)",
    );
    rejected(
      "INSERT INTO m2_fixture.entry VALUES (5, 1, 'A', 0)",
      /duplicate key/,
    );
    rejected(
      "ALTER TABLE m2_fixture.entry ALTER COLUMN value TYPE smallint",
      /out of range/,
    );
    rejected(
      "ALTER TABLE m2_fixture.entry ALTER COLUMN value SET NOT NULL",
      /contains null values/,
    );
    sql(
      "ALTER TABLE m2_fixture.entry ADD CONSTRAINT nonnegative CHECK(value >= 0) NOT VALID",
    );
    rejected(
      "ALTER TABLE m2_fixture.entry VALIDATE CONSTRAINT nonnegative",
      /violated by some row/,
    );
    sql(
      "UPDATE m2_fixture.entry SET value=0 WHERE value IS NULL OR value < 0 OR value > 32767",
    );
    sql("ALTER TABLE m2_fixture.entry VALIDATE CONSTRAINT nonnegative");
    sql(
      "ALTER TABLE m2_fixture.entry ALTER COLUMN value TYPE smallint; ALTER TABLE m2_fixture.entry ALTER COLUMN value SET NOT NULL",
    );
    assert.equal(sql("SELECT count(*) FROM m2_fixture.entry"), "4");

    sql(
      "CREATE TABLE m2_fixture.decimal_value(v numeric(5,2), label varchar(2))",
    );
    sql("INSERT INTO m2_fixture.decimal_value VALUES (1.235, 'ok')");
    assert.equal(sql("SELECT v FROM m2_fixture.decimal_value"), "1.24");
    rejected(
      "INSERT INTO m2_fixture.decimal_value VALUES (1000, 'ok')",
      /numeric field overflow/,
    );
    rejected(
      "INSERT INTO m2_fixture.decimal_value VALUES (1, 'long')",
      /value too long/,
    );

    sql(
      "CREATE TABLE m2_fixture.duplicate_value(v integer); INSERT INTO m2_fixture.duplicate_value VALUES (1), (1)",
    );
    rejected(
      "CREATE UNIQUE INDEX CONCURRENTLY m2_unique ON m2_fixture.duplicate_value(v)",
      /could not create unique index/,
    );
    assert.equal(
      sql(
        "SELECT indisvalid FROM pg_index WHERE indexrelid='m2_fixture.m2_unique'::regclass",
      ),
      "f",
    );
    sql("DROP INDEX CONCURRENTLY m2_fixture.m2_unique");
    sql(
      "TRUNCATE m2_fixture.duplicate_value; INSERT INTO m2_fixture.duplicate_value VALUES (1)",
    );
    sql(
      "CREATE UNIQUE INDEX CONCURRENTLY m2_unique ON m2_fixture.duplicate_value(v)",
    );
    assert.equal(
      sql(
        "SELECT indisvalid FROM pg_index WHERE indexrelid='m2_fixture.m2_unique'::regclass",
      ),
      "t",
    );
  } finally {
    sql("DROP SCHEMA m2_fixture CASCADE");
  }
  console.log(
    "M2 PostgreSQL constraints, type conversion and concurrent index semantics PASS",
  );
}
