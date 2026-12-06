import { exactRecord } from "./rehearsal-contract.js";
import { frameworkId, sqlPath } from "./framework-manifest.js";
import { limits, declaredPostgres } from "./migrations.js";
import { resolveEngine } from "./engine-registry.js";
import { describeProductEngine } from "./product-engine-registry.js";
// Strict native Liquibase JSON subset: each changeset contains one SQL file,
// No preconditions, substitutions, includes, contexts or native execution.
// Only the phase-aware entry point accepts explicit local rollback files.
export function parseLiquibaseChangelog(
  input: unknown,
  version: string,
  engine: unknown = "postgresql",
  allowRollback = false,
) {
  const profile =
    engine === "sqlserver"
      ? describeProductEngine(engine, version)
      : resolveEngine(engine).describe(version);
  const r = exactRecord(input, ["databaseChangeLog"]);
  if (
    !Array.isArray(r.databaseChangeLog) ||
    !r.databaseChangeLog.length ||
    r.databaseChangeLog.length > limits.files
  )
    throw Error("UNSUPPORTED_LIQUIBASE_CHANGELOG");
  const entries = r.databaseChangeLog.map((item) => {
    const wrapper = exactRecord(item, ["changeSet"]),
      hasRollback =
        !!wrapper.changeSet &&
        typeof wrapper.changeSet === "object" &&
        Object.hasOwn(wrapper.changeSet, "rollback"),
      c = exactRecord(wrapper.changeSet, [
        "id",
        "author",
        "changes",
        ...(allowRollback && hasRollback ? ["rollback"] : []),
      ]);
    const id = frameworkId(c.id),
      author = frameworkId(c.author);
    if (id.includes(".") || author.includes("."))
      throw Error("AMBIGUOUS_LIQUIBASE_ID");
    const sqlFile = (value: unknown) => {
      if (!Array.isArray(value) || value.length !== 1)
        throw Error("UNSUPPORTED_LIQUIBASE_CHANGESET");
      const change = exactRecord(value[0], ["sqlFile"]);
      const sql = exactRecord(change.sqlFile, [
        "path",
        "relativeToChangelogFile",
      ]);
      if (sql.relativeToChangelogFile !== true)
        throw Error("UNSUPPORTED_LIQUIBASE_PATH");
      return sqlPath(sql.path);
    };
    return {
      id: frameworkId(author + "." + id),
      path: sqlFile(c.changes),
      ...(hasRollback ? { down: sqlFile(c.rollback) } : {}),
    };
  });
  const paths = entries.flatMap((e) => (e.down ? [e.path, e.down] : [e.path]));
  if (
    paths.length > limits.files ||
    new Set(entries.map((e) => e.id.toLowerCase())).size !== entries.length ||
    new Set(paths.map((path) => path.toLowerCase())).size !== paths.length
  )
    throw Error("AMBIGUOUS_LIQUIBASE_CHANGESET");
  return {
    framework: "liquibase" as const,
    version:
      profile.family === "postgresql"
        ? declaredPostgres(version).version
        : profile.version,
    entries,
  };
}
