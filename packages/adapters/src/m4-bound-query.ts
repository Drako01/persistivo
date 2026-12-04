import { sqliteNamedCheck } from "../../core/src/sqlite-check-constraint.js";
import type { DatabaseSync } from "node:sqlite";
import type { CompiledCheck } from "../../core/src/relational-plan.js";

type Parameter = NonNullable<CompiledCheck["bound"]>["parameters"][number];
function safe(p: Parameter) {
  const valid =
    p.type === "text"
      ? /^[a-z][a-z0-9_]{0,47}$/.test(p.value)
      : p.type === "integer"
        ? /^-?(?:0|[1-9]\d{0,14})$/.test(p.value)
        : p.type === "decimal" &&
          /^-?(?:0|[1-9]\d{0,11})\.\d{2}$/.test(p.value);
  if (!valid) throw Error("M4_INVALID_PARAMETER");
  return p.value;
}
function binding(check: CompiledCheck) {
  const b = check.bound;
  if (!b) return null;
  if (
    !b.parameters.length ||
    b.parameters.length > 32 ||
    b.sql.length > 8192 ||
    /[;\r\n\\\0]/.test(b.sql) ||
    !/^SELECT /i.test(b.sql) ||
    b.sql.split("?").length !== b.parameters.length + 1
  )
    throw Error("M4_PARAMETER_TEMPLATE");
  for (const p of b.parameters) safe(p);
  return b;
}
export function sqliteInvariantMetric(db: DatabaseSync, check: CompiledCheck) {
  if (check.sqliteCheckConstraint) {
    const { table, name } = check.sqliteCheckConstraint;
    if (!/^[a-z][a-z0-9_]{0,47}$/.test(table)) return null;
    const row = db
      .prepare(
        "SELECT sql FROM main.sqlite_schema WHERE type='table' AND name=?",
      )
      .get(table);
    if (!row) return 0;
    if (typeof row.sql !== "string") return null;
    return sqliteNamedCheck(row.sql, name);
  }
  const b = binding(check);
  if (!b) return db.prepare(check.sql).get()?.metric;
  const parameters = b.parameters.map((p) => {
    const value = safe(p);
    if (p.type === "decimal") throw Error("SQLITE_DECIMAL_UNSUPPORTED");
    return p.type === "integer" ? BigInt(value) : value;
  });
  return db.prepare(b.sql).get(...parameters)?.metric;
}
// The CLI transports have no driver parameter API. Bind validated scalars to
// native prepared statements in the same short-lived owned session.
export function boundServerInvariant(check: CompiledCheck, postgres = false) {
  const b = binding(check);
  if (!b) return check.sql;
  const literal = (p: Parameter) =>
    p.type === "text" ? "'" + safe(p) + "'" : safe(p);
  if (postgres) {
    let i = 0;
    const sql = b.sql.replace(/\?/g, () => "$" + ++i);
    const types = b.parameters
      .map((p) => (p.type === "text" ? "text" : "numeric"))
      .join(",");
    return (
      "PREPARE persistivo_m4_check (" +
      types +
      ") AS " +
      sql +
      "; EXECUTE persistivo_m4_check (" +
      b.parameters.map(literal).join(",") +
      "); DEALLOCATE persistivo_m4_check"
    );
  }
  const names = b.parameters.map((_, i) => "@persistivo_m4_" + i);
  const assignments = b.parameters.map(
    (p, i) =>
      names[i] +
      "=" +
      (p.type === "text"
        ? literal(p)
        : "CAST(" +
          literal(p) +
          " AS " +
          (p.type === "integer" ? "SIGNED" : "DECIMAL(30,2)") +
          ")"),
  );
  return (
    "PREPARE persistivo_m4_check FROM '" +
    b.sql.replaceAll("'", "''") +
    "'; SET " +
    assignments.join(",") +
    "; EXECUTE persistivo_m4_check USING " +
    names.join(",") +
    "; DEALLOCATE PREPARE persistivo_m4_check"
  );
}
