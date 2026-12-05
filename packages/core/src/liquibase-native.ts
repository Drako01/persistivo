import { exactRecord } from "./rehearsal-contract.js";
import { frameworkId, sqlPath } from "./framework-manifest.js";
import { limits, declaredPostgres } from "./migrations.js";
import { resolveEngine } from "./engine-registry.js";
import { describeProductEngine } from "./product-engine-registry.js";
// Strict native Liquibase JSON subset: each changeset contains one SQL file,
// no preconditions, substitutions, includes, rollback, contexts or native execution.
export function parseLiquibaseChangelog(
  input: unknown,
  version: string,
  engine: unknown = "postgresql",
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
      c = exactRecord(wrapper.changeSet, ["id", "author", "changes"]);
    const id = frameworkId(c.id),
      author = frameworkId(c.author);
    if (id.includes(".") || author.includes("."))
      throw Error("AMBIGUOUS_LIQUIBASE_ID");
    if (!Array.isArray(c.changes) || c.changes.length !== 1)
      throw Error("UNSUPPORTED_LIQUIBASE_CHANGESET");
    const change = exactRecord(c.changes[0], ["sqlFile"]);
    const sql = exactRecord(change.sqlFile, [
      "path",
      "relativeToChangelogFile",
    ]);
    if (sql.relativeToChangelogFile !== true)
      throw Error("UNSUPPORTED_LIQUIBASE_PATH");
    // Liquibase identity is (id, author, changelog). Do not merge same ID across authors.
    return { id: frameworkId(author + "." + id), path: sqlPath(sql.path) };
  });
  if (
    new Set(entries.map((e) => e.id.toLowerCase())).size !== entries.length ||
    new Set(entries.map((e) => e.path.toLowerCase())).size !== entries.length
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
