import type { OperationKind } from "../../core/src/typed-migration-contract.js";
import type { PlannedGroup } from "../../core/src/typed-migration-plan.js";
import type { FixtureState } from "../../core/src/typed-migration-state.js";
const table = "persistivo_typed.orders";
const statements: Readonly<Record<OperationKind, string>> = {
  "add-reference": "ALTER TABLE " + table + " ADD COLUMN reference text",
  "backfill-reference":
    "UPDATE " + table + " SET reference='synthetic' WHERE reference IS NULL",
  "require-reference":
    "ALTER TABLE " + table + " ALTER COLUMN reference SET NOT NULL",
  "relax-reference":
    "ALTER TABLE " + table + " ALTER COLUMN reference DROP NOT NULL",
  "drop-reference": "ALTER TABLE " + table + " DROP COLUMN reference RESTRICT",
  "add-index": "CREATE INDEX typed_reference_idx ON " + table + " (reference)",
  "drop-index": "DROP INDEX persistivo_typed.typed_reference_idx RESTRICT",
  "add-status": "ALTER TABLE " + table + " ADD COLUMN status text",
  "backfill-status":
    "UPDATE " + table + " SET status='pending' WHERE status IS NULL",
  "require-status":
    "ALTER TABLE " + table + " ALTER COLUMN status SET NOT NULL",
  "relax-status": "ALTER TABLE " + table + " ALTER COLUMN status DROP NOT NULL",
  "drop-status": "ALTER TABLE " + table + " DROP COLUMN status RESTRICT",
  "add-amount-check":
    "ALTER TABLE " +
    table +
    " ADD CONSTRAINT typed_amount_check CHECK (amount >= 0) NOT VALID",
  "validate-amount-check":
    "ALTER TABLE " + table + " VALIDATE CONSTRAINT typed_amount_check",
  "drop-amount-check":
    "ALTER TABLE " + table + " DROP CONSTRAINT typed_amount_check RESTRICT",
};
export const typedSetupStatements = Object.freeze([
  "CREATE ROLE persistivo_typed_role NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION",
  "CREATE SCHEMA persistivo_typed AUTHORIZATION persistivo_typed_role",
  "SET ROLE persistivo_typed_role",
  "CREATE TABLE " +
    table +
    " (id integer PRIMARY KEY, amount integer NOT NULL)",
  "INSERT INTO " + table + " VALUES (1,10),(2,20),(3,30),(4,40)",
]);
export const typedSetup = typedSetupStatements.join("; ") + ";";
export function typedOperationSql(kind: OperationKind) {
  if (!Object.hasOwn(statements, kind)) throw Error("TYPED_GROUP_BLOCKED");
  return statements[kind];
}
export function compileTypedGroup(group: PlannedGroup) {
  if (
    group.outcome === "BLOCKED" ||
    group.operations.length < 1 ||
    group.operations.length > 16 ||
    group.operations.some((k) => !Object.hasOwn(statements, k))
  )
    throw new Error("TYPED_GROUP_BLOCKED");
  const body = group.operations.map((k) => statements[k]).join("; ") + ";";
  // One psql invocation with explicit transaction; expected constraint error must be last.
  return (
    "BEGIN; SET LOCAL ROLE persistivo_typed_role; " +
    body +
    " " +
    (group.mode === "commit" ? "COMMIT;" : "ROLLBACK;")
  );
}
export function snapshotSql(s: FixtureState) {
  const ref = s.reference === "absent" ? "NULL" : "reference",
    status = s.status === "absent" ? "NULL" : "status";
  return (
    "SET ROLE persistivo_typed_role; SELECT json_build_object('rows',(SELECT json_agg(json_build_array(id,amount," +
    ref +
    "," +
    status +
    ") ORDER BY id) FROM " +
    table +
    "),'columns',(SELECT json_agg(json_build_array(column_name,is_nullable) ORDER BY column_name) FROM information_schema.columns WHERE table_schema='persistivo_typed' AND table_name='orders'),'indexes',(SELECT json_agg(indexname ORDER BY indexname) FROM pg_indexes WHERE schemaname='persistivo_typed' AND tablename='orders'),'constraints',(SELECT json_agg(json_build_array(c.conname,c.convalidated) ORDER BY c.conname) FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='persistivo_typed' AND t.relname='orders'));"
  );
}
