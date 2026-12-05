import { exactRecord, boundedInteger, sha256 } from "./rehearsal-contract.js";

const engines = [
  "postgresql",
  "mysql",
  "mariadb",
  "mongodb",
  "sqlserver",
] as const;
const ports = {
  postgresql: 5432,
  mysql: 3306,
  mariadb: 3306,
  mongodb: 27017,
  sqlserver: 1433,
} as const;
const rules = [
  "sql.migration-edited",
  "sql.drop-table",
  "sql.drop-column",
  "sql.drop-schema",
  "sql.truncate",
  "sql.rename-table",
  "sql.rename-column",
  "sql.alter-column-type",
  "sql.set-not-null",
  "sql.add-column-not-null-no-default",
  "sql.add-unique-or-foreign-key",
  "sql.drop-constraint",
  "sql.drop-index",
  "sql.create-index-blocking",
  "sql.write-without-where",
] as const;
function choose<T extends string>(v: unknown, list: readonly T[]): T {
  if (typeof v !== "string" || !list.includes(v as T))
    throw Error("NATIVE_CONTRACT_ENUM");
  return v as T;
}
function string(v: unknown, max: number): string {
  if (
    typeof v !== "string" ||
    !v.length ||
    v.length > max ||
    /[\x00-\x1f\x7f]/.test(v)
  )
    throw Error("NATIVE_CONTRACT_STRING");
  return v;
}
export function noditrivoEvidenceMaterial(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "id",
    "analyzer",
    "rule",
    "severity",
    "confidence",
    "file",
    "subject",
    "location",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.analyzer !== "sql" ||
    typeof r.id !== "string" ||
    !/^[a-f0-9]{16}$/.test(r.id)
  )
    throw Error("NODITRIVO_EVIDENCE");
  const file = string(r.file, 240);
  if (!/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.sql$/i.test(file))
    throw Error("NODITRIVO_PATH");
  const rule = choose(r.rule, rules),
    severity = choose(r.severity, [
      "breaking",
      "potentially-breaking",
      "info",
    ] as const),
    confidence = choose(r.confidence, ["high", "medium"] as const),
    subject = string(r.subject, 512),
    location = string(r.location, 64);
  if (!/^(?:file|statement\[\d{1,6}\])$/.test(location))
    throw Error("NODITRIVO_LOCATION");
  return {
    id: r.id,
    rule,
    severity,
    confidence,
    material: ["sql", rule, file, subject, location].join("\0"),
  };
}
export function orquestivoIntent() {
  return {
    version: 1,
    criteria: [
      { kind: "run-tests" },
      { kind: "block-merge-on-build-failure" },
      { kind: "produce-artifacts" },
      { kind: "min-coverage", percent: 80 },
      { kind: "publish-only-from-branch", branch: "main" },
      { kind: "no-secret-exposure" },
    ],
  };
}
export function vivativoAttachManifest(engine: unknown, port: unknown) {
  const databaseEngine = choose(engine, engines);
  const selectedPort =
    port === null ? ports[databaseEngine] : boundedInteger(port, 1, 65535);
  return {
    version: 1,
    workspace: { name: "Persistivo review", defaultProfile: "review" },
    profiles: { review: { services: ["database"] } },
    services: {
      database: {
        kind: "service",
        adapter: "database",
        databaseEngine,
        mode: "attach",
        health: { type: "tcp", host: "127.0.0.1", port: selectedPort },
      },
    },
  };
}
export const contractivoVerdicts = [
  "PASS",
  "FAIL",
  "INCONCLUSIVE",
  "BLOCKED",
  "SKIP",
  "CANCELLED",
  "UNSUPPORTED",
] as const;
const reasons = [
  "matched",
  "mismatch",
  "undeclared",
  "missing",
  "ambiguous",
  "notObserved",
  "noExpectation",
  "incompleteContract",
  "present",
  "empty",
  "undeclaredBody",
  "optionalBody",
  "protocolExcluded",
  "protocolSuppressed",
  "unsupported",
  "typeMismatch",
  "invalidJson",
  "observationLimit",
  "ambiguousJson",
] as const;
export function parseContractivoReport(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "runId",
    "startedAt",
    "finishedAt",
    "contractSha256",
    "planSha256",
    "method",
    "executionStatus",
    "observation",
    "results",
    "counts",
    "verdict",
    "limitations",
    "digest",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "single-request" ||
    typeof r.runId !== "string" ||
    !/^[a-f0-9]{32}$/.test(r.runId)
  )
    throw Error("CONTRACTIVO_EVIDENCE");
  const startedAt = boundedInteger(r.startedAt, 0, 8640000000000000),
    finishedAt = boundedInteger(r.finishedAt, startedAt, 8640000000000000);
  const method = choose(r.method, [
    "GET",
    "HEAD",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
  ] as const);
  if (!r.observation || typeof r.observation !== "object")
    throw Error("CONTRACTIVO_OBSERVATION");
  const outcome = choose((r.observation as Record<string, unknown>).outcome, [
    "observed",
    "redirect",
    "blocked",
    "cancelled",
    "timeout",
    "responseLimit",
    "encoding",
    "connection",
  ] as const);
  const o = exactRecord(
    r.observation,
    outcome === "observed" || outcome === "redirect"
      ? ["outcome", "status", "bytes"]
      : ["outcome"],
  );
  const redirects = [301, 302, 303, 307, 308];
  const observation =
    outcome === "observed" || outcome === "redirect"
      ? {
          outcome,
          status: boundedInteger(o.status, 200, 599),
          bytes: boundedInteger(o.bytes, 0, 1048576),
        }
      : { outcome };
  if (
    "status" in observation &&
    ((outcome === "redirect") !== redirects.includes(observation.status!) ||
      (outcome === "redirect" && observation.bytes !== 0))
  )
    throw Error("CONTRACTIVO_OBSERVATION");
  const executionStatus =
    outcome === "observed"
      ? "completed"
      : outcome === "blocked"
        ? "blocked"
        : outcome === "cancelled"
          ? "cancelled"
          : "error";
  if (
    r.executionStatus !== executionStatus ||
    !Array.isArray(r.results) ||
    r.results.length < 5 ||
    r.results.length > 15
  )
    throw Error("CONTRACTIVO_STATUS");
  const results = r.results.map((value) => {
    const a = exactRecord(value, ["id", "verdict", "reason"]),
      id = string(a.id, 32);
    if (
      !/^(?:declared-(?:status|media|headers|body|schema)|manual-(?:status|body|header-[1-4]|pointer-[1-4]))$/.test(
        id,
      )
    )
      throw Error("CONTRACTIVO_ROW");
    const verdict = choose(a.verdict, contractivoVerdicts),
      reason = choose(a.reason, reasons);
    if (reason === "noExpectation" && verdict !== "SKIP")
      throw Error("CONTRACTIVO_REASON");
    return { id, verdict, reason };
  });
  const ids = results.map((x) => x.id),
    declared = [
      "declared-status",
      "declared-media",
      "declared-headers",
      "declared-body",
      "declared-schema",
    ];
  if (
    new Set(ids).size !== ids.length ||
    declared.some((id, i) => ids[i] !== id)
  )
    throw Error("CONTRACTIVO_ORDER");
  let index = 5;
  if (ids[index] === "manual-status") index++;
  if (ids[index] === "manual-body") index++;
  for (const type of ["header", "pointer"])
    for (let i = 1; i <= 4 && ids[index] === "manual-" + type + "-" + i; i++)
      index++;
  if (index !== ids.length) throw Error("CONTRACTIVO_ORDER");
  const counts = {
    PASS: 0,
    FAIL: 0,
    INCONCLUSIVE: 0,
    BLOCKED: 0,
    SKIP: 0,
    CANCELLED: 0,
    UNSUPPORTED: 0,
  };
  for (const row of results) counts[row.verdict]++;
  const declaredCounts = exactRecord(r.counts, contractivoVerdicts);
  if (contractivoVerdicts.some((v) => declaredCounts[v] !== counts[v]))
    throw Error("CONTRACTIVO_COUNTS");
  const verdict =
    counts.FAIL > 0
      ? "FAIL"
      : outcome === "observed" &&
          counts.PASS > 0 &&
          results.every(
            (row) =>
              row.verdict === "PASS" ||
              (row.verdict === "SKIP" && row.reason === "noExpectation"),
          )
        ? "PASS"
        : "INCONCLUSIVE";
  const limitations = [
    "single-request-only",
    "no-business-coverage-claim",
    "no-raw-payload-or-credentials",
    "fixture-equivalence-not-verified",
  ];
  if (
    r.verdict !== verdict ||
    JSON.stringify(r.limitations) !== JSON.stringify(limitations)
  )
    throw Error("CONTRACTIVO_VERDICT");
  return {
    body: {
      schemaVersion: 1,
      kind: "single-request",
      runId: r.runId,
      startedAt,
      finishedAt,
      contractSha256: sha256(r.contractSha256),
      planSha256: sha256(r.planSha256),
      method,
      executionStatus,
      observation,
      results,
      counts,
      verdict,
      limitations,
    },
    digest: sha256(r.digest),
  };
}
