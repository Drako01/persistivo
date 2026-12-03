// Synthetic private cluster only: never run privilege probes on an external source.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { importCatalogCapture } from "../../dist/packages/core/src/catalog-capture.js";
export async function runReadOnlySmoke({ bin, env, socket }) {
  const base = [
    "-h",
    socket,
    "-p",
    "55432",
    "-d",
    "postgres",
    "-w",
    "-X",
    "-q",
    "-A",
    "-t",
    "-v",
    "ON_ERROR_STOP=1",
    "-v",
    "VERBOSITY=verbose",
  ];
  const run = (role, args) =>
    execFileSync(bin + "/psql", [...base, "-U", role, ...args], {
      env,
      encoding: "utf8",
      timeout: 20000,
      maxBuffer: 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const admin = (sql) => run("postgres", ["-c", sql]),
    reader = (sql) => run("persistivo_metadata_reader", ["-c", sql]);
  admin(
    "CREATE ROLE persistivo_metadata_reader LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS; REVOKE CREATE,TEMPORARY ON DATABASE postgres FROM PUBLIC; REVOKE CREATE ON SCHEMA public FROM PUBLIC; GRANT CONNECT ON DATABASE postgres TO persistivo_metadata_reader; GRANT USAGE ON SCHEMA persistivo_typed TO persistivo_metadata_reader; ALTER ROLE persistivo_metadata_reader SET default_transaction_read_only=on;",
  );
  assert.equal(
    reader("SELECT current_setting('transaction_read_only'),current_user;"),
    "on|persistivo_metadata_reader",
  );
  assert.equal(
    reader(
      "SELECT has_table_privilege(current_user,'persistivo_typed.orders','SELECT'),has_table_privilege(current_user,'persistivo_typed.orders','INSERT'),has_table_privilege(current_user,'persistivo_typed.orders','UPDATE'),has_table_privilege(current_user,'persistivo_typed.orders','DELETE'),has_schema_privilege(current_user,'persistivo_typed','CREATE'),has_database_privilege(current_user,current_database(),'TEMP');",
    ),
    "f|f|f|f|f|f",
  );
  const capture = run("persistivo_metadata_reader", [
    "-v",
    "scope=persistivo_typed",
    "-f",
    fileURLToPath(new URL("./catalog-capture.sql", import.meta.url)),
  ]);
  const imported = importCatalogCapture(JSON.parse(capture));
  assert.equal(imported.snapshot.tables.length, 1);
  assert.equal(imported.snapshot.tables[0].columns.length, 2);
  assert.equal(imported.snapshot.tables[0].indexes.length, 1);
  assert.equal(imported.executable, false);
  assert.equal(imported.snapshot.tables[0].indexes[0].ready, true);
  assert.equal(imported.snapshot.tables[0].indexes[0].live, true);
  assert.equal(imported.snapshot.tables[0].constraints[0].deferrable, false);
  assert.equal(
    imported.snapshot.tables[0].constraints[0].initiallyDeferred,
    false,
  );
  for (const sql of [
    "SELECT * FROM persistivo_typed.orders",
    "UPDATE persistivo_typed.orders SET amount=999",
    "DELETE FROM persistivo_typed.orders",
    "CREATE TABLE persistivo_typed.forbidden(id int)",
    "CREATE TEMP TABLE forbidden(id int)",
    "SET ROLE persistivo_typed_role",
  ]) {
    assert.throws(
      () =>
        run("persistivo_metadata_reader", [
          "-c",
          "SET default_transaction_read_only=off",
          "-c",
          sql,
        ]),
      (e) => /ERROR:\s+42501:/.test(String(e.stderr)),
    );
  }
  const unsafe = run("persistivo_metadata_reader", [
    "-v",
    "scope=pg_catalog",
    "-f",
    fileURLToPath(new URL("./catalog-capture.sql", import.meta.url)),
  ]);
  assert.throws(() => importCatalogCapture(JSON.parse(unsafe)));
  assert.equal(
    admin("SELECT count(*),sum(amount) FROM persistivo_typed.orders;"),
    "4|100",
  );
  console.log(
    "PASS metadata-only role, catalog capture/import, six privilege-denial probes, system scope rejection, unchanged fixture; external source NOT RUN",
  );
}
