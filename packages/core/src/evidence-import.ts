import {
  OFFLINE_LIMITATIONS,
  knownOfflineFinding,
  type OfflineEvidence,
} from "./offline-evidence.js";
import { RULE_VERSION, type Severity } from "./risk-rules.js";
import { declaredPostgres, limits } from "./migrations.js";

type Source = OfflineEvidence["sources"][number];
type StaticFinding = Source["staticFindings"][number];
const severityKeys = ["critical", "high", "medium", "low", "info"] as const;
function reject(): never {
  throw new Error("INVALID_OFFLINE_EVIDENCE");
}
function record(
  value: unknown,
  keys: readonly string[],
): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    return reject();
  const row = value as Record<string, unknown>;
  if (
    Object.keys(row).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(row, k))
  )
    return reject();
  return row;
}
function array(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) return reject();
  return value;
}
function num(value: unknown, min: number, max: number): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    return reject();
  return value;
}
function hash(value: unknown): string {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value))
    return reject();
  return value;
}
function literal<T extends string>(value: unknown, choices: readonly T[]): T {
  if (typeof value !== "string" || !choices.includes(value as T))
    return reject();
  return value as T;
}
function finding(value: unknown, bytes: number): StaticFinding {
  const f = record(value, [
    "id",
    "severity",
    "rationale",
    "span",
    "line",
    "column",
  ]);
  const severity: Severity = literal(f.severity, severityKeys);
  if (
    typeof f.id !== "string" ||
    typeof f.rationale !== "string" ||
    !knownOfflineFinding(f.id, severity, f.rationale)
  )
    return reject();
  const span = record(f.span, ["start", "end"]);
  const start = num(span.start, 0, bytes);
  return {
    id: f.id,
    severity,
    rationale: f.rationale,
    span: { start, end: num(span.end, start + 1, bytes) },
    line: num(f.line, 1, bytes + 1),
    column: num(f.column, 1, bytes + 1),
  };
}
export function findingIdentity(f: StaticFinding): string {
  return JSON.stringify([
    f.id,
    f.severity,
    f.rationale,
    f.span.start,
    f.span.end,
    f.line,
    f.column,
  ]);
}
// Imports are external and unverified even when structurally valid. No raw fields are retained.
export function importOfflineEvidence(value: unknown): OfflineEvidence {
  const r = record(value, [
    "schemaVersion",
    "kind",
    "engine",
    "ruleVersion",
    "targetKind",
    "executionStatus",
    "verdict",
    "executable",
    "summary",
    "sources",
    "limitations",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "persistivo-offline-evidence" ||
    r.targetKind !== "none" ||
    r.executionStatus !== "NOT_RUN" ||
    r.verdict !== "INCONCLUSIVE" ||
    r.executable !== false
  )
    return reject();
  if (r.ruleVersion !== RULE_VERSION)
    throw new Error("UNSUPPORTED_RULE_VERSION");
  const engine = record(r.engine, ["family", "version", "provenance"]);
  if (
    engine.family !== "postgresql" ||
    engine.provenance !== "declared" ||
    typeof engine.version !== "string"
  )
    return reject();
  const version = declaredPostgres(engine.version).version;
  if (
    JSON.stringify(array(r.limitations, OFFLINE_LIMITATIONS.length)) !==
    JSON.stringify(OFFLINE_LIMITATIONS)
  )
    return reject();
  const severity = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  let totalBytes = 0,
    unknownFiles = 0,
    statements = 0,
    findings = 0,
    orderingGaps = 0;
  const duplicateOrdinals = new Set<number>();
  const sources = array(r.sources, limits.files).map((value, index): Source => {
    const s = record(value, [
      "sourceId",
      "ordinal",
      "sha256",
      "bytes",
      "status",
      "statementCount",
      "staticFindings",
    ]);
    if (s.sourceId !== index + 1) return reject();
    const ordinal = num(s.ordinal, 0, 999999999999),
      bytes = num(s.bytes, 0, limits.bytes);
    const status = literal(s.status, [
      "partial",
      "unsupported",
      "malformed",
    ] as const);
    const statementCount = num(s.statementCount, 0, 10000);
    if (status === "malformed" && statementCount !== 0) return reject();
    if (bytes === 0 && (statementCount !== 0 || status !== "partial"))
      return reject();
    if (statementCount > bytes) return reject();
    totalBytes += bytes;
    statements += statementCount;
    if (totalBytes > limits.bytes || statements > 10000) return reject();
    if (status !== "partial") unknownFiles++;
    const unique = new Set<string>(),
      spans = new Set<string>();
    const staticFindings = array(s.staticFindings, 20000 - findings).map(
      (value) => {
        const f = finding(value, bytes),
          key = findingIdentity(f);
        if (unique.has(key)) return reject();
        unique.add(key);
        spans.add(JSON.stringify(f.span));
        if (status === "partial" && f.id === "SQL-UNKNOWN") return reject();
        severity[f.severity]++;
        findings++;
        return f;
      },
    );
    if (spans.size > statementCount) return reject();
    return {
      sourceId: index + 1,
      ordinal,
      sha256: hash(s.sha256),
      bytes,
      status,
      statementCount,
      staticFindings,
    };
  });
  for (let i = 1; i < sources.length; i++) {
    const a = sources[i - 1]!.ordinal,
      b = sources[i]!.ordinal;
    if (b < a) return reject();
    if (b === a) duplicateOrdinals.add(b);
    if (b > a + 1) orderingGaps++;
  }
  const summary = {
    files: sources.length,
    totalBytes,
    unknownFiles,
    statements,
    findings,
    severity,
    duplicateOrdinals: duplicateOrdinals.size,
    orderingGaps,
  };
  const supplied = record(r.summary, Object.keys(summary));
  for (const key of [
    "files",
    "totalBytes",
    "unknownFiles",
    "statements",
    "findings",
    "duplicateOrdinals",
    "orderingGaps",
  ] as const)
    if (supplied[key] !== summary[key]) return reject();
  const counts = record(supplied.severity, severityKeys);
  for (const key of severityKeys)
    if (counts[key] !== severity[key]) return reject();
  return {
    schemaVersion: 1,
    kind: "persistivo-offline-evidence",
    engine: { family: "postgresql", version, provenance: "declared" },
    ruleVersion: RULE_VERSION,
    targetKind: "none",
    executionStatus: "NOT_RUN",
    verdict: "INCONCLUSIVE",
    executable: false,
    summary,
    sources,
    limitations: OFFLINE_LIMITATIONS,
  };
}
