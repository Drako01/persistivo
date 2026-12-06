import { isM9MetadataVersion } from "../../core/src/m9-engine-versions.js";
import { sqlServerDependencyCollector } from "./sqlserver-static-dependencies.js";
import { exactRecord } from "../../core/src/rehearsal-contract.js";
import {
  frameworkId,
  frameworks,
  sqlPath,
  frameworkPath,
  type Framework,
} from "../../core/src/framework-manifest.js";
import { reviewEngineFrameworkLedger } from "./engine-framework.js";
import { limits } from "../../core/src/migrations.js";
import { sha256 } from "../../core/src/rehearsal-contract.js";
import { inspectSqlServerStatic } from "../../core/src/sqlserver-static.js";
import { reviewSqlServerTransactions } from "../../core/src/sqlserver-transaction-review.js";
import { rootGuard } from "./runtime-journal-store.js";
import { checkedPath, verifyFrameworkInputs } from "./framework-analysis.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { localPath } from "./local-path.js";

export async function reviewSqlServerFramework(
  root: string,
  manifestFile: string,
  ledgerFile: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root)) throw Error("M9_ROOT_MISMATCH");
  await guard.verify();
  const raw = await readLocalJson(guard.selected, manifestFile, 262144);
  const r = exactRecord(raw.value, [
    "schemaVersion",
    "kind",
    "framework",
    "engine",
    "version",
    "entries",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "framework-sql-export" ||
    r.engine !== "sqlserver" ||
    !isM9MetadataVersion("sqlserver", r.version) ||
    typeof r.framework !== "string" ||
    !frameworks.includes(r.framework as Framework) ||
    !Array.isArray(r.entries) ||
    !r.entries.length ||
    r.entries.length > limits.files
  )
    throw Error("TSQL_FRAMEWORK_MANIFEST");
  const framework = r.framework as Framework;
  const entries = r.entries.map((value) => {
    const e = exactRecord(value, ["id", "path", "sha256", "dependsOn"]);
    const id = frameworkId(e.id),
      path = sqlPath(e.path);
    if (
      !frameworkPath(framework, path) ||
      !Array.isArray(e.dependsOn) ||
      e.dependsOn.length > limits.files
    )
      throw Error("TSQL_FRAMEWORK_ENTRY");
    const dependsOn = e.dependsOn.map(frameworkId);
    if (new Set(dependsOn).size !== dependsOn.length)
      throw Error("TSQL_FRAMEWORK_ENTRY");
    return { id, path, sha256: sha256(e.sha256), dependsOn };
  });
  if (
    new Set(entries.map((e) => e.id.toLowerCase())).size !== entries.length ||
    new Set(entries.map((e) => e.path.toLowerCase())).size !== entries.length
  )
    throw Error("TSQL_FRAMEWORK_DUPLICATE");
  let total = 0,
    statements = 0;
  const files = [];
  const collector = sqlServerDependencyCollector();
  for (const [i, e] of entries.entries()) {
    await guard.verify();
    const bytes = await readBounded(
      await checkedPath(guard.selected, e.path),
      limits.bytes - total,
    );
    total += bytes.length;
    if (hash(bytes) !== e.sha256) throw Error("FRAMEWORK_SOURCE_CHANGED");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (framework === "goose" && /--\s*\+goose\b/i.test(text))
      throw Error("GOOSE_NATIVE_PHASES_REQUIRE_SEPARATE_REVIEW");
    const batches = inspectSqlServerStatic(text, (ref) =>
      collector.capture(i + 1, ref),
    );
    const count = batches.reduce((n, b) => n + b.statements.length, 0);
    statements += count;
    if (statements > 10000) throw Error("TSQL_FRAMEWORK_LIMIT");
    files.push({
      ordinal: i + 1,
      sha256: e.sha256,
      batches: batches.length,
      statements: count,
      transactions: reviewSqlServerTransactions(batches),
    });
  }
  const ledgerInput = await readLocalJson(guard.selected, ledgerFile, 262144);
  const ledger = exactRecord(ledgerInput.value, [
    "schemaVersion",
    "engine",
    "version",
    "ledger",
  ]);
  if (
    ledger.schemaVersion !== 1 ||
    ledger.engine !== "sqlserver" ||
    ledger.version !== r.version
  )
    throw Error("TSQL_FRAMEWORK_LEDGER_BINDING");
  const review = reviewEngineFrameworkLedger(
    { framework, entries },
    ledger.ledger,
  );
  const { inspectFrameworkDependencies } = await import(
    "../../core/src/framework-dependencies.js"
  );
  const dependencies = inspectFrameworkDependencies(entries);
  await verifyFrameworkInputs(guard, manifestFile, hash(raw.bytes), entries);
  if (
    !(await readLocalJson(guard.selected, ledgerFile, 262144)).bytes.equals(
      ledgerInput.bytes,
    )
  )
    throw Error("FRAMEWORK_LEDGER_CHANGED");
  await guard.verify();
  return {
    kind: "sqlserver-framework-review",
    framework,
    version: r.version,
    files,
    manifestSha256: hash(raw.bytes),
    ledgerSha256: hash(ledgerInput.bytes),
    ledger: review,
    dependencies,
    staticDependencies: collector.review(),
    statements,
    totalBytes: total,
    provenance: "declared-unverified",
    verdict: "INCONCLUSIVE",
    executable: false,
  };
}
