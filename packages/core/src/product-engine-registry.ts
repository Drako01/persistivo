import {
  isM9MetadataVersion,
  isM9RehearsalVersion,
} from "./m9-engine-versions.js";
import {
  engineFamilies,
  resolveEngine,
  type Capability,
} from "./engine-registry.js";

export const expandedFamilies = ["sqlserver", "mongodb"] as const;
export function productEngineFamilies() {
  return [...engineFamilies(), ...expandedFamilies];
}
export type ProductEngineFamily = ReturnType<
  typeof productEngineFamilies
>[number];
export function isProductEngineFamily(
  value: unknown,
): value is ProductEngineFamily {
  return (productEngineFamilies() as readonly unknown[]).includes(value);
}
const partial = (rationale: string): Capability => ({
  support: "partial",
  rationale,
});
const pending = (rationale: string): Capability => ({
  support: "unknown",
  rationale,
});
const unsupported = (rationale: string): Capability => ({
  support: "unsupported",
  rationale,
});
export function describeProductEngine(engine: unknown, version: string) {
  if (engine !== "mongodb" && engine !== "sqlserver")
    return resolveEngine(engine).describe(version);
  const family =
    engine === "mongodb" ? ("mongodb" as const) : ("sqlserver" as const);
  const mongo = family === "mongodb";
  if (!isM9MetadataVersion(family, version))
    throw Error("INVALID_ENGINE_VERSION");
  // Owned rehearsal is qualified only on the rehearsal version family.
  const rehearsal = (capability: Capability) =>
    isM9RehearsalVersion(family, version)
      ? capability
      : pending("OWNED_REHEARSAL_VERSION_UNQUALIFIED");
  const capabilities = {
    metadataOnly: pending("NATIVE_SOURCE_QUALIFICATION_REQUIRED"),
    catalog: partial("DECLARED_METADATA_ONLY"),
    execution: rehearsal(partial("OWNED_SYNTHETIC_FIXTURE_ONLY")),
    journal: rehearsal(partial("OWNED_JOURNAL_CANDIDATE")),
    backupRestore: rehearsal(partial("NATIVE_OWNED_RESTORE_CANDIDATE")),
    cancellation: rehearsal(partial("OWNED_CANCELLATION_CANDIDATE")),
    recovery: rehearsal(partial("EXACT_OWNED_TARGET_ONLY")),
    sqlInspection: mongo
      ? unsupported("DOCUMENT_ENGINE_NOT_SQL")
      : partial("TSQL_RESTRICTED_SUBSET"),
    ledger: mongo
      ? unsupported("NO_UNIVERSAL_DOCUMENT_LEDGER")
      : partial("SEVEN_DECLARED_FRAMEWORK_LEDGER_CONTRACTS"),
    drift: partial("DECLARED_METADATA_COMPARISON_ONLY"),
    typedSyntheticCompiler: rehearsal(partial("SYNTHETIC_FIXTURE_ONLY")),
    transactionalDdl: mongo
      ? unsupported("NO_DDL_TRANSACTION_CLAIM")
      : pending("TSQL_GROUP_QUALIFICATION_REQUIRED"),
    implicitCommitDdl: pending("ENGINE_OPERATION_SPECIFIC"),
    transactionalDml: mongo
      ? rehearsal(partial("SINGLE_NODE_REPLICA_SYNTHETIC_DML_PROBE"))
      : pending("TSQL_GROUP_QUALIFICATION_REQUIRED"),
  };
  return {
    schemaVersion: 1 as const,
    family,
    version,
    versionStatus: "candidate" as const,
    provenance: "declared" as const,
    capabilities,
  };
}
