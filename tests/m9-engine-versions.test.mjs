import test from "node:test";
import assert from "node:assert/strict";
import {
  isM9MetadataVersion,
  isM9RehearsalVersion,
} from "../dist/packages/core/src/m9-engine-versions.js";
import { describeProductEngine } from "../dist/packages/core/src/product-engine-registry.js";
import { parseM9Source } from "../dist/packages/core/src/m9-source-contract.js";
import { sqlServerRuntimePolicy } from "../dist/packages/core/src/sqlserver-runtime-policy.js";
import { parseSqlServerFixturePlan } from "../dist/packages/core/src/sqlserver-fixture-plan.js";
import { sqlServerMetadataProgram } from "../dist/packages/adapters/src/m9-source-program.js";

const digest = "sha256:" + "a".repeat(64);

test("SQL Server 2025 is a metadata source version, never an owned rehearsal version", () => {
  assert.equal(isM9MetadataVersion("sqlserver", "16.0.4315.2"), true);
  assert.equal(isM9MetadataVersion("sqlserver", "17.0.5065.9"), true);
  assert.equal(isM9RehearsalVersion("sqlserver", "16.0.4315.2"), true);
  assert.equal(isM9RehearsalVersion("sqlserver", "17.0.5065.9"), false);
  for (const bad of ["15.0.4415.2", "18.0.1.1", "17.0", "17.0.1.1 ", 17, null])
    assert.equal(isM9MetadataVersion("sqlserver", bad), false);
  assert.equal(isM9MetadataVersion("mongodb", "8.0.13"), true);
  assert.equal(isM9RehearsalVersion("mongodb", "8.0.01"), false);
  assert.equal(isM9MetadataVersion("mongodb", "17.0.5065.9"), false);

  assert.throws(
    () => sqlServerRuntimePolicy("17.0.5065.9", digest),
    /SQLSERVER_RUNTIME_PROFILE/,
  );
  assert.throws(
    () =>
      parseSqlServerFixturePlan({
        schemaVersion: 1,
        kind: "sqlserver-synthetic-plan",
        version: "17.0.5065.9",
        seed: 1,
        rows: 8,
        variant: "safe",
        license: "developer-nonproduction",
      }),
    /SQLSERVER_PLAN_INVALID/,
  );
});

test("SQL Server 2025 capabilities keep owned rehearsal unqualified", () => {
  const current = describeProductEngine("sqlserver", "17.0.5065.9");
  const rehearsal = describeProductEngine("sqlserver", "16.0.4315.2");
  for (const key of [
    "execution",
    "journal",
    "backupRestore",
    "cancellation",
    "recovery",
    "typedSyntheticCompiler",
  ]) {
    assert.deepEqual(current.capabilities[key], {
      support: "unknown",
      rationale: "OWNED_REHEARSAL_VERSION_UNQUALIFIED",
    });
    assert.equal(rehearsal.capabilities[key].support, "partial");
  }
  assert.deepEqual(
    current.capabilities.catalog,
    rehearsal.capabilities.catalog,
  );
});

test("SQL Server 2025 source profiles compile the same metadata-only guard", () => {
  const p = parseM9Source({
    schemaVersion: 1,
    kind: "persistivo-m9-metadata-source",
    engine: "sqlserver",
    version: "17.0.5065.9",
    ip: "127.0.0.1",
    port: 1433,
    database: "app",
    scope: "dbo",
    role: "reader",
    certificateFile: "server.pem",
    certificateSha256: "b".repeat(64),
    clientSha256: "c".repeat(64),
  });
  const sql = sqlServerMetadataProgram(p);
  assert.match(
    sql,
    /SERVERPROPERTY\('ProductVersion'\)\),''\)<>N'17\.0\.5065\.9'/,
  );
  // Permissions SQL Server 2022+ derives from VIEW DEFINITION are metadata-only.
  for (const code of ["50003", "50004", "50006"]) {
    const line = sql.split("\n").find((l) => l.includes("THROW " + code));
    assert.match(
      line,
      /'VIEW SECURITY DEFINITION','VIEW PERFORMANCE DEFINITION'/,
    );
    assert.doesNotMatch(line, /'SELECT'|'CONTROL'|'ALTER'/);
  }
});
