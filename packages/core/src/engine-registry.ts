import { summarizeGrammar } from "./postgres-grammar.js";
import {
  inspectMysql,
  inspectMariaDb,
  inspectSqlite,
  type DialectInspection,
} from "./relational-lexical.js";

export type EngineFamily = "postgresql" | "mysql" | "mariadb" | "sqlite";
export type Support = "supported" | "partial" | "unknown" | "unsupported";
export type Capability = {
  support: Support;
  rationale: string;
};
export type EngineProfile = {
  schemaVersion: 1;
  family: EngineFamily;
  version: string;
  versionStatus: "candidate" | "unknown";
  provenance: "declared";
  capabilities: Readonly<Record<string, Capability>>;
};
export type EngineAdapter = {
  readonly family: EngineFamily;
  describe(version: string): EngineProfile;
  inspect(sql: string): DialectInspection;
};

const capability = (support: Support, rationale: string): Capability => ({
  support,
  rationale,
});
const partial = capability("partial", "STATIC_RESTRICTED_SUBSET");
const unknown = capability("unknown", "REAL_ENGINE_QUALIFICATION_REQUIRED");
const unsupported = capability("unsupported", "NOT_AVAILABLE_FOR_ENGINE");
const pending = capability(
  "unknown",
  "PRODUCT_IMPLEMENTATION_NOT_YET_AVAILABLE",
);
const common = {
  metadataOnly: pending,
  catalog: pending,
  execution: pending,
  journal: pending,
  backupRestore: pending,
  cancellation: pending,
  recovery: pending,
  sqlInspection: partial,
  ledger: unknown,
  drift: unknown,
  typedSyntheticCompiler: partial,
};
function profile(
  family: EngineFamily,
  version: string,
  candidate: boolean,
  specific: Record<string, Capability>,
): EngineProfile {
  if (
    !(
      family === "postgresql"
        ? /^[0-9]{1,2}(?:\.[0-9]{1,3}){0,2}$/
        : /^[0-9]{1,2}(?:\.[0-9]{1,3}){2}$/
    ).test(version)
  )
    throw Error("INVALID_ENGINE_VERSION");
  return {
    schemaVersion: 1,
    family,
    version,
    versionStatus: candidate ? "candidate" : "unknown",
    provenance: "declared",
    capabilities: { ...common, ...specific },
  };
}
const postgres: EngineAdapter = {
  family: "postgresql",
  describe: (version) =>
    profile("postgresql", version, /^16\./.test(version), {
      metadataOnly: partial,
      catalog: partial,
      drift: partial,
      ledger: partial,
      execution: partial,
      journal: partial,
      backupRestore: partial,
      cancellation: partial,
      recovery: partial,
      transactionalDdl: capability("partial", "CONCURRENT_INDEX_EXCEPTIONS"),
      implicitCommitDdl: unsupported,
      truncate: partial,
      concurrentIndex: partial,
    }),
  inspect: (sql) => {
    const result = summarizeGrammar(sql);
    return {
      family: "postgresql",
      status: result.status,
      executable: false,
      reason: "POSTGRES_RESTRICTED_GRAMMAR",
      statements: result.statements.map((s) => ({
        kind: s.kind,
        span: s.span,
        line: s.line,
        column: s.column,
        ...(s.references ? { references: s.references } : {}),
        ...(s.features ? { features: s.features } : {}),
        durability: s.kind.includes("concurrently")
          ? "standalone"
          : s.kind === "unsupported"
            ? "unknown"
            : "transactional",
        risk: "unknown",
        executable: false,
      })),
    };
  },
};
const mysql: EngineAdapter = {
  family: "mysql",
  describe: (version) =>
    profile("mysql", version, /^8\.4\./.test(version), {
      metadataOnly: partial,
      catalog: partial,
      drift: partial,
      ledger: partial,
      execution: partial,
      journal: partial,
      backupRestore: partial,
      cancellation: partial,
      recovery: partial,
      transactionalDdl: unsupported,
      implicitCommitDdl: capability(
        "supported",
        "DDL_IMPLICIT_COMMIT_SEMANTICS",
      ),
      transactionalDml: capability("partial", "INNODB_ONLY_REQUIRES_PROBE"),
      truncate: capability("supported", "DDL_IMPLICIT_COMMIT_SEMANTICS"),
      concurrentIndex: unsupported,
      sqlModes: partial,
      charsetCollation: partial,
      returning: unsupported,
      sequences: unsupported,
    }),
  inspect: inspectMysql,
};
const mariadb: EngineAdapter = {
  family: "mariadb",
  describe: (version) =>
    profile("mariadb", version, /^11\.4\./.test(version), {
      metadataOnly: partial,
      catalog: partial,
      drift: partial,
      ledger: partial,
      execution: partial,
      journal: partial,
      backupRestore: partial,
      cancellation: partial,
      recovery: partial,
      transactionalDdl: unsupported,
      implicitCommitDdl: capability(
        "supported",
        "DDL_IMPLICIT_COMMIT_SEMANTICS",
      ),
      transactionalDml: capability(
        "partial",
        "TRANSACTIONAL_STORAGE_ENGINE_REQUIRES_PROBE",
      ),
      truncate: capability("supported", "DDL_IMPLICIT_COMMIT_SEMANTICS"),
      concurrentIndex: unsupported,
      sqlModes: partial,
      charsetCollation: partial,
      returning: unknown,
      sequences: unknown,
      systemVersioning: unknown,
    }),
  inspect: inspectMariaDb,
};
const sqlite: EngineAdapter = {
  family: "sqlite",
  describe: (version) =>
    profile("sqlite", version, /^3\.(?:4[5-9]|5[0-9])\./.test(version), {
      transactionalDdl: capability(
        "supported",
        "SQLITE_SCHEMA_TRANSACTION_SEMANTICS",
      ),
      implicitCommitDdl: unsupported,
      transactionalDml: capability("supported", "SQLITE_TRANSACTION_SEMANTICS"),
      truncate: unsupported,
      concurrentIndex: unsupported,
      attach: unsupported,
      foreignKeys: capability("partial", "CONNECTION_PRAGMA_REQUIRED"),
      wal: partial,
      metadataOnly: partial,
      catalog: partial,
      drift: partial,
      ledger: partial,
      execution: partial,
      journal: partial,
      backupRestore: partial,
      cancellation: partial,
      recovery: partial,
      alterType: unsupported,
      alterNullability: unsupported,
      tableRebuild: partial,
    }),
  inspect: inspectSqlite,
};

const registry: ReadonlyMap<EngineFamily, EngineAdapter> = new Map(
  [postgres, mysql, mariadb, sqlite].map((a) => [a.family, Object.freeze(a)]),
);
export function resolveEngine(family: unknown): EngineAdapter {
  if (typeof family !== "string") throw Error("UNSUPPORTED_ENGINE");
  const adapter = registry.get(family as EngineFamily);
  if (!adapter) throw Error("UNSUPPORTED_ENGINE");
  return adapter;
}
export function engineFamilies(): EngineFamily[] {
  return [...registry.keys()];
}
