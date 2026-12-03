import { compilePostgresCommerceFixture } from "../../core/src/relational-plan.js";
import { hash } from "./runtime-preflight.js";

const role = "persistivo_commerce";
const prefix =
  "BEGIN; SET LOCAL ROLE " +
  role +
  "; SET LOCAL search_path TO " +
  role +
  ",pg_catalog; ";
export function postgresCommerceProgram(spec: unknown) {
  const fixture = compilePostgresCommerceFixture(spec);
  const setup =
    "BEGIN; CREATE ROLE " +
    role +
    " NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS; CREATE SCHEMA " +
    role +
    " AUTHORIZATION " +
    role +
    "; SET LOCAL ROLE " +
    role +
    "; SET LOCAL search_path TO " +
    role +
    ",pg_catalog; " +
    fixture.setup.map((s) => s.sql).join("; ") +
    "; COMMIT;";
  const checks = fixture.checks.map((c) => ({
    id: c.id,
    sql: prefix + c.sql + "; ROLLBACK;",
    expected: String(c.expected),
  }));
  const negatives =
    prefix +
    "DO $commerce$ BEGIN " +
    "BEGIN INSERT INTO m3_payments(id,order_id,amount_cents,amount_decimal) VALUES (999,999,0,0.00); RAISE EXCEPTION 'missing FK failure'; EXCEPTION WHEN foreign_key_violation THEN NULL; END; " +
    "BEGIN INSERT INTO m3_tenants(id) VALUES (1); RAISE EXCEPTION 'missing duplicate failure'; EXCEPTION WHEN unique_violation THEN NULL; END; " +
    "BEGIN INSERT INTO m3_payments(id,order_id,amount_cents,amount_decimal) VALUES (999,1,NULL,0.00); RAISE EXCEPTION 'missing NOT NULL failure'; EXCEPTION WHEN not_null_violation THEN NULL; END; " +
    "END $commerce$; ROLLBACK;";
  const rows =
    prefix +
    "SELECT jsonb_build_array(" +
    "(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM m3_tenants t)," +
    "(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM m3_orders t)," +
    "(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM m3_payments t)); ROLLBACK;";
  const program = {
    manifest: fixture.manifest,
    setup,
    checks,
    negatives,
    rows,
  };
  if (Buffer.byteLength(JSON.stringify(program)) > 65536)
    throw Error("COMMERCE_PROGRAM_BUDGET");
  return { ...program, programSha256: hash(JSON.stringify(program)) };
}
export async function runPostgresCommerce(
  spec: unknown,
  query: (sql: string) => Promise<string>,
) {
  const program = postgresCommerceProgram(spec);
  if ((await query(program.setup)).trim() !== "") throw Error("COMMERCE_SETUP");
  for (const check of program.checks)
    if ((await query(check.sql)).trim() !== check.expected)
      throw Error("COMMERCE_CHECK");
  const before = (await query(program.rows)).trim();
  if (!before || Buffer.byteLength(before) > 32768)
    throw Error("COMMERCE_DATA_BUDGET");
  if ((await query(program.negatives)).trim() !== "")
    throw Error("COMMERCE_NEGATIVE");
  const after = (await query(program.rows)).trim();
  if (after !== before) throw Error("COMMERCE_ROLLBACK");
  return {
    programSha256: program.programSha256,
    dataSha256: hash(before),
    rows: program.manifest.materializedRows,
    negativeSqlStates: ["23503", "23505", "23502"],
    checks: program.checks.length,
    result: "PASS" as const,
  };
}
