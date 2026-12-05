import { relationalFailureMessage } from "./relational-failure.js";
import type { RelationalFailure } from "../../core/src/relational-failure.js";
import {
  runtimeProductDetails,
  runtimeDetailCopy,
} from "./runtime-product-details.js";
import { sourceProfileCopy } from "./source-profile-copy.js";
import { credentialCopy } from "./credential-copy.js";
import { controlCopy } from "./product-controls.js";
import { historyCopy } from "./history-controls.js";
import { dependencyView, type DependencyView } from "./dependency-view.js";
import { messages, type Locale } from "./i18n.js";
import type { Action } from "./actions.js";
import {
  riskAlternatives,
  riskGuidance,
} from "../../core/src/risk-guidance.js";
import { riskDescriptor } from "../../core/src/risk-descriptors.js";
import {
  dependencySourceIndex,
  maxReviewSources,
} from "../../core/src/review-source-slots.js";
import { riskGuidanceCopy } from "./risk-guidance-copy.js";

export type Cell = string | number | boolean;
export type ProductTable = {
  title: string;
  columns: readonly string[];
  rows: readonly (readonly Cell[])[];
  truncated: boolean;
  rowFilters?: readonly string[];
  rowPriorities?: readonly string[];
  sourceLinked?: boolean;
  sourceIndexes?: readonly (number | null)[];
  historyLinked?: boolean;
};
export type ProductResult = {
  locale?: Locale;
  graph?: DependencyView;
  catalogGraphs?: readonly {
    role: "before" | "after";
    graph: DependencyView;
  }[];
  action:
    | Action
    | "onboarding"
    | "manageCredential"
    | "removeReviewArchive"
    | "configureSource";
  tables: ProductTable[];
  metrics: readonly (readonly [string, Cell])[];
};
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const bounded = (v: unknown): Cell =>
  typeof v === "boolean"
    ? v
    : typeof v === "number" && Number.isSafeInteger(v) && v >= 0
      ? v
      : "—";
const signed = (v: unknown): Cell =>
  typeof v === "number" && Number.isSafeInteger(v) ? v : "—";
const safeId = (v: unknown): string =>
  typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : "—";
const hash = (v: unknown): string =>
  typeof v === "string" && /^[a-f0-9]{64}$/.test(v) ? v : "—";
const path = (v: unknown): string =>
  typeof v === "string" && v.length <= 240 && /^[a-zA-Z0-9_.-]+\.sql$/i.test(v)
    ? v
    : "—";
const allowed = (v: unknown, values: readonly string[]): string =>
  typeof v === "string" && values.includes(v) ? v : "—";
const runtimeFailureCodes = [
  "UNSUPPORTED",
  "STALE",
  "APPROVAL_DENIED",
  "INTERRUPTED",
  "IDENTITY",
  "TLS",
  "AUTH",
  "PRIVILEGES",
  "CONNECTION",
  "CLIENT",
  "INTEGRITY",
  "JOURNAL",
  "UNCERTAIN",
  "BLOCKED",
] as const;
const outcomes = [
  "PASS",
  "FAIL",
  "BLOCKED",
  "INCONCLUSIVE",
  "UNSUPPORTED",
  "NOT RUN",
  "OK",
  "UNKNOWN",
  "CLEANED",
  "NOT_REQUIRED",
] as const;
const engines = [
  "postgresql",
  "mysql",
  "mariadb",
  "sqlite",
  "sqlserver",
  "mongodb",
] as const;
const stages = [
  "provision",
  "setup",
  "up",
  "down",
  "forward",
  "backup",
  "cleanup",
] as const;
const riskLevels = ["critical", "high", "medium", "low", "info"] as const;
export const resultFilterValues = [
  ...riskLevels,
  "added",
  "removed",
  "changed",
  "unknown",
] as const;
export const tableCopy = {
  en: {
    migrations: "Migrations",
    findings: "Static findings",
    checks: "Observed invariant checks",
    dependencies: "Dependencies",
    history: "Run history",
    stages: "Observed stages",
    catalog: "Catalog objects",
    drift: "Catalog changes",
    driftSources: "Snapshot sources",
    previousSnapshot: "Previous snapshot",
    currentSnapshot: "Current snapshot",
    components: "Component changes",
    capabilities: "Engine capabilities",
    truncated:
      "First 200 rows shown. Review the complete local evidence separately.",
    notice: "Local evidence only. Release qualification remains independent.",
    engine: "Engine",
    version: "Version",
    result: "Outcome",
    cleanup: "Cleanup",
    release: "Release",
    source: "Source",
    digest: "Digest",
    ordinal: "Ordinal",
    status: "Status",
    rule: "Rule",
    severity: "Severity",
    reviewPriority: "Review priority",
    line: "Line",
    column: "Column",
    from: "From",
    to: "To",
    kind: "Kind",
    id: "ID",
    terminal: "Terminal",
    pending: "Pending",
    evidence: "Evidence",
    residual: "Residual risk",
    stage: "Stage",
    elapsed: "Elapsed (ms)",
    rollback: "Rollback verified",
    count: "Count",
    object: "Object",
    component: "Component",
    support: "Support",
    bytes: "Bytes",
    statements: "Statements",
    records: "Records",
    observed: "Observed",
    failed: "Failed",
    unknown: "Unknown",
    backup: "Backup verified",
  },
  "es-AR": {
    migrations: "Migraciones",
    findings: "Hallazgos estáticos",
    checks: "Comprobaciones de invariantes observadas",
    dependencies: "Dependencias",
    history: "Historial de ejecuciones",
    stages: "Etapas observadas",
    catalog: "Objetos del catálogo",
    drift: "Cambios del catálogo",
    driftSources: "Fuentes de snapshots",
    previousSnapshot: "Snapshot anterior",
    currentSnapshot: "Snapshot actual",
    components: "Cambios de componentes",
    capabilities: "Capacidades del motor",
    truncated:
      "Primeras 200 filas. Revisá la evidencia local completa por separado.",
    notice:
      "Solo evidencia local. La cualificación de release es independiente.",
    engine: "Motor",
    version: "Versión",
    result: "Resultado",
    cleanup: "Limpieza",
    release: "Release",
    source: "Origen",
    digest: "Digest",
    ordinal: "Ordinal",
    status: "Estado",
    rule: "Regla",
    severity: "Severidad",
    reviewPriority: "Prioridad de revisión",
    line: "Línea",
    column: "Columna",
    from: "Desde",
    to: "Hasta",
    kind: "Tipo",
    id: "ID",
    terminal: "Terminal",
    pending: "Pendiente",
    evidence: "Evidencia",
    residual: "Riesgo residual",
    stage: "Etapa",
    elapsed: "Duración (ms)",
    rollback: "Rollback verificado",
    count: "Cantidad",
    object: "Objeto",
    component: "Componente",
    support: "Soporte",
    bytes: "Bytes",
    statements: "Statements",
    records: "Registros",
    observed: "Observados",
    failed: "Fallidos",
    unknown: "Desconocidos",
    backup: "Backup verificado",
  },
  "pt-BR": {
    migrations: "Migrações",
    findings: "Achados estáticos",
    checks: "Verificações de invariantes observadas",
    dependencies: "Dependências",
    history: "Histórico de execuções",
    stages: "Etapas observadas",
    catalog: "Objetos do catálogo",
    drift: "Alterações do catálogo",
    driftSources: "Fontes dos snapshots",
    previousSnapshot: "Snapshot anterior",
    currentSnapshot: "Snapshot atual",
    components: "Alterações de componentes",
    capabilities: "Capacidades do motor",
    truncated:
      "Primeiras 200 linhas. Revise a evidência local completa separadamente.",
    notice:
      "Somente evidência local. A qualificação de release é independente.",
    engine: "Motor",
    version: "Versão",
    result: "Resultado",
    cleanup: "Limpeza",
    release: "Release",
    source: "Origem",
    digest: "Digest",
    ordinal: "Ordinal",
    status: "Estado",
    rule: "Regra",
    severity: "Severidade",
    reviewPriority: "Prioridade de revisão",
    line: "Linha",
    column: "Coluna",
    from: "De",
    to: "Para",
    kind: "Tipo",
    id: "ID",
    terminal: "Terminal",
    pending: "Pendente",
    evidence: "Evidência",
    residual: "Risco residual",
    stage: "Etapa",
    elapsed: "Duração (ms)",
    rollback: "Rollback verificado",
    count: "Quantidade",
    object: "Objeto",
    component: "Componente",
    support: "Suporte",
    bytes: "Bytes",
    statements: "Statements",
    records: "Registros",
    observed: "Observados",
    failed: "Falhas",
    unknown: "Desconhecidos",
    backup: "Backup verificado",
  },
} as const;
const m5Copy = {
  en: {
    baseline: "Baseline digest",
    change: "Regression classification",
    reason: "Reasons / omissions",
    claimed: "Claimed verdict",
    partial: "Partial history",
    expected: "Expected",
    actual: "Actual",
    metric: "Metric",
  },
  "es-AR": {
    baseline: "Digest de referencia",
    change: "Clasificación de regresión",
    reason: "Motivos / omisiones",
    claimed: "Veredicto declarado",
    partial: "Historial parcial",
    expected: "Esperado",
    actual: "Observado",
    metric: "Métrica",
  },
  "pt-BR": {
    baseline: "Digest de referência",
    change: "Classificação de regressão",
    reason: "Motivos / omissões",
    claimed: "Veredito declarado",
    partial: "Histórico parcial",
    expected: "Esperado",
    actual: "Observado",
    metric: "Métrica",
  },
} as const;
const mongoTopologyCopy = {
  en: { topology: "MongoDB topology", probe: "DML transaction probe" },
  "es-AR": {
    topology: "Topología MongoDB",
    probe: "Prueba de transacción DML",
  },
  "pt-BR": { topology: "Topologia MongoDB", probe: "Teste de transação DML" },
} as const;

export function projectProductResult(
  locale: Locale,
  action: ProductResult["action"],
  value: unknown,
): ProductResult {
  const t = tableCopy[locale],
    outer = record(value),
    r = record(outer.report ?? outer.evidence ?? outer.plan ?? value),
    p = record(r.profile),
    snapshot = record(r.snapshot ?? r);
  const metrics: [string, Cell][] = [];
  const tables: ProductTable[] = [];
  const metric = (label: string, v: unknown) => {
    if (v !== undefined) metrics.push([label, bounded(v)]);
  };
  const table = (
    title: string,
    columns: string[],
    items: unknown[],
    row: (v: Record<string, unknown>) => Cell[],
  ) => {
    if (items.length)
      tables.push({
        title,
        columns,
        rows: items.slice(0, 200).map((x) => row(record(x))),
        truncated: items.length > 200,
      });
  };
  if (r.kind === "synthetic-demo-publication") {
    metrics.push(
      [t.engine, allowed(r.engine, engines)],
      [t.kind, allowed(r.variant, ["safe", "regressed"])],
      [t.digest, hash(r.approvalSha256)],
      [t.release, "INCONCLUSIVE"],
    );
    table(t.migrations, [t.kind, t.bytes, t.digest], list(r.files), (f) => [
      allowed(f.path, [
        "persistivo.json",
        "migrations/001_initial.sql",
        "migrations/002_expand.sql",
        "relational.json",
        "mongo-plan.json",
        "sqlserver-plan.json",
      ]),
      bounded(f.bytes),
      hash(f.sha256),
    ]);
    metrics.push([
      t.status,
      allowed(
        r.directory,
        engines.flatMap((e) =>
          ["safe", "regressed"].map((v) => "persistivo-demo-" + e + "-" + v),
        ),
      ),
    ]);
    return { locale, action, metrics, tables };
  }
  if (r.kind === "framework-phase-review") {
    metrics.push(
      [t.engine, allowed(p.family, engines)],
      [
        t.kind,
        allowed(r.framework, [
          "flyway",
          "liquibase",
          "prisma",
          "typeorm",
          "alembic",
          "go-migrate",
          "goose",
        ]),
      ],
      [t.release, "INCONCLUSIVE"],
    );
    metric(t.bytes, r.totalBytes);
    metric(t.statements, r.statements);
    if (r.framework === "prisma") {
      const lock = record(r.prismaLock);
      metrics.push(
        [
          t.engine,
          allowed(lock.provider, [
            "postgresql",
            "mysql",
            "sqlite",
            "sqlserver",
          ]),
        ],
        [t.digest, hash(lock.sha256)],
      );
      metrics.push([
        {
          en: "Provider lock",
          "es-AR": "Bloqueo de proveedor",
          "pt-BR": "Bloqueio de provedor",
        }[locale],
        r.prismaLockBound === true
          ? lock.sha256
            ? { en: "Bound", "es-AR": "Vinculado", "pt-BR": "Vinculado" }[
                locale
              ]
            : {
                en: "Absent (bound)",
                "es-AR": "Ausente (vinculado)",
                "pt-BR": "Ausente (vinculado)",
              }[locale]
          : t.unknown,
      ]);
    }
    const migrations = list(r.migrations);
    table(
      t.migrations,
      [t.ordinal, t.kind, t.digest, t.statements, t.count, t.rollback],
      migrations,
      (m) => [
        bounded(m.ordinal),
        allowed(m.kind, ["versioned", "repeatable"]),
        hash(record(m.upReview).sourceSha256),
        bounded(record(m.upReview).statements),
        bounded(record(m.downReview).statements),
        allowed(m.rollback, ["declared", "unknown"]),
      ],
    );
    const findings = migrations.flatMap((m) =>
      ["up", "down"].flatMap((phase) =>
        list(record(record(m)[phase + "Review"]).findings).map((f) => ({
          ...record(f),
          phase,
          ordinal: record(m).ordinal,
        })),
      ),
    );
    table(
      t.findings,
      [t.ordinal, t.stage, t.severity, t.line, t.column],
      findings,
      (f) => [
        bounded(f.ordinal),
        allowed(f.phase, ["up", "down"]),
        allowed(f.severity, [...riskLevels, "unknown"]),
        bounded(f.line),
        bounded(f.column),
      ],
    );
    if (findings.length) {
      const last = tables[tables.length - 1]!;
      last.sourceLinked = true;
      last.sourceIndexes = findings.slice(0, 200).map((f) => {
        const index = record(f).sourceIndex;
        return typeof index === "number" &&
          Number.isInteger(index) &&
          index >= 0 &&
          index < maxReviewSources
          ? index
          : null;
      });
    }
    if (p.family === "sqlserver") {
      const groups = migrations.flatMap((m) =>
        ["up", "down"].flatMap((phase) =>
          list(
            record(record(record(m)[phase + "Review"]).transactions).groups,
          ).map((g) => ({ ...record(g), phase, ordinal: record(m).ordinal })),
        ),
      );
      table(
        t.stages,
        [t.ordinal, t.stage, t.from, t.to, t.result],
        groups,
        (g) => [
          bounded(g.ordinal),
          allowed(g.phase, ["up", "down"]),
          bounded(record(g.begin).batch),
          bounded(record(g.end).batch),
          allowed(g.outcome, [
            "declared-commit",
            "declared-rollback",
            "unknown",
          ]),
        ],
      );
      const savepoints = migrations.flatMap((m) =>
        ["up", "down"].flatMap((phase) =>
          list(
            record(record(record(m)[phase + "Review"]).transactions).savepoints,
          ).map((v) => ({ ...record(v), phase, ordinal: record(m).ordinal })),
        ),
      );
      table(
        t.stages,
        [t.ordinal, t.stage, t.line, t.kind, t.digest, t.status],
        savepoints,
        (v) => [
          bounded(v.ordinal),
          allowed(v.phase, ["up", "down"]),
          bounded(record(v.at).statement),
          allowed(v.operation, ["savepoint", "rollback-savepoint"]),
          hash(v.digest),
          allowed(v.status, ["declared", "unknown"]),
        ],
      );
    }
    const deps = record(r.dependencies);
    table(t.dependencies, [t.from, t.to, t.status], list(deps.edges), (e) => [
      bounded(e.from),
      bounded(e.to),
      allowed(e.status, ["resolved", "missing", "out-of-order"]),
    ]);
    const forward = record(r.dependencyAssessment),
      rollback = record(r.rollbackDependencyAssessment);
    for (const [phase, assessment] of [
      ["up", forward],
      ["down", rollback],
    ] as const) {
      table(
        t.dependencies,
        [t.stage, t.from, t.to, t.status],
        list(assessment.edges),
        (e) => [
          phase,
          bounded(e.from),
          bounded(e.to),
          allowed(e.kind ?? e.status, [
            "resolved",
            "missing",
            "out-of-order",
            "forward",
            "ambiguous",
          ]),
        ],
      );
      table(
        t.dependencies,
        [t.stage, t.ordinal, t.status],
        list(assessment.unknownOrdinals).map((ordinal) => ({ ordinal })),
        (v) => [phase, bounded(v.ordinal), "unknown"],
      );
    }
    const ledger = record(r.ledger);
    table(t.history, [t.ordinal, t.rule], list(ledger.findings), (f) => [
      bounded(f.ordinal),
      allowed(f.code, [
        "DUPLICATE",
        "MISSING_LOCAL",
        "NOT_APPLIED",
        "NOT_LISTED",
        "CHECKSUM_CHANGED",
        "CHECKSUM_UNCOMPARABLE",
        "FAILED",
        "UNKNOWN_STATE",
        "REORDERED",
        "SCRIPT_MISMATCH",
      ]),
    ]);
    if (ledger.kind === "native-state-review") {
      const copy = detailCopy[locale];
      metric(copy.completeHistory, ledger.completeHistory);
      metric(copy.dirty, ledger.dirty);
      metric(copy.matchedCurrent, ledger.matchedCurrent);
      metric(copy.currentOrdinal, ledger.currentOrdinal);
      metric(copy.unknownHeads, ledger.unknownHeads);
      metric(copy.baselineObserved, ledger.baselineObserved);
      metric(t.unknown, ledger.unknownVersions);
      for (const [label, ordinals] of [
        [copy.matchedHeads, ledger.matchedHeads],
        [copy.appliedOrdinals, ledger.appliedOrdinals],
        [copy.revertedOrdinals, ledger.revertedOrdinals],
        [copy.unlistedOrdinals, ledger.unlistedOrdinals],
      ] as const)
        table(
          label,
          [t.ordinal],
          list(ordinals).map((ordinal) => ({ ordinal })),
          (v) => [bounded(v.ordinal)],
        );
      if (ledger.headAlignment !== undefined) {
        const labels = {
          en: ["Head alignment", "Declared heads", "Redundant observed heads"],
          "es-AR": [
            "Correspondencia de cabezas",
            "Cabezas declaradas",
            "Cabezas observadas redundantes",
          ],
          "pt-BR": [
            "Correspondência de pontas",
            "Pontas declaradas",
            "Pontas observadas redundantes",
          ],
        }[locale];
        metrics.push([
          labels[0]!,
          allowed(ledger.headAlignment, [
            "unknown",
            "aligned",
            "different",
            "inconsistent",
          ]),
        ]);
        for (const [index, ordinals] of [
          [1, ledger.expectedHeads],
          [2, ledger.redundantHeads],
        ] as const)
          table(
            labels[index]!,
            [t.ordinal],
            list(ordinals).map((ordinal) => ({ ordinal })),
            (v) => [bounded(v.ordinal)],
          );
      }
    }
    if (ledger.kind === "framework-ledger-review") {
      const copy = detailCopy[locale];
      metric(copy.ledgerMatched, ledger.matched);
      metric(copy.completeHistory, ledger.completeHistory);
      metrics.push([
        copy.ledgerCoverage,
        allowed(ledger.coverage, [
          "legacy-unverified",
          "partial",
          "declared-complete",
        ]),
      ]);
    }
    table(
      detailCopy[locale].rankGaps,
      [t.from, t.to],
      list(ledger.rankGaps),
      (v) => [bounded(v.after), bounded(v.before)],
    );
    if (ledger.kind === "flyway-discovery-ledger-review")
      table(
        t.history,
        [t.ordinal, t.kind, t.count, t.status],
        list(ledger.states),
        (v) => [
          bounded(v.ordinal),
          allowed(v.kind, ["versioned", "repeatable"]),
          bounded(v.observedRuns),
          allowed(v.state, ["observed-applied", "observed-failed", "unknown"]),
        ],
      );
    return { locale, action, metrics, tables };
  }
  if (r.kind === "framework-discovery-review") {
    metrics.push(
      [t.engine, allowed(p.family, engines)],
      [
        t.kind,
        allowed(r.framework, ["flyway", "prisma", "go-migrate", "goose"]),
      ],
      [t.release, "INCONCLUSIVE"],
    );
    metric(t.bytes, r.totalBytes);
    metric(t.statements, r.statements);
    table(
      t.migrations,
      [t.ordinal, t.kind, t.digest, t.statements, t.count],
      list(r.migrations).map((row, i) => ({ ...record(row), ordinal: i + 1 })),
      (v) => [
        bounded(v.ordinal),
        allowed(v.kind, ["versioned", "repeatable"]),
        hash(v.sourceSha256),
        bounded(record(v.upReview).statements),
        bounded(record(v.downReview).statements),
      ],
    );
    metric(t.pending, list(r.gaps).length);
    const lock = record(r.prismaLock);
    if (r.framework === "prisma")
      metrics.push(
        [
          t.engine,
          allowed(lock.provider, [
            "postgresql",
            "mysql",
            "sqlite",
            "sqlserver",
          ]),
        ],
        [t.digest, hash(lock.sha256)],
      );
    const spans = list(r.migrations).flatMap((m, i) =>
      ["up", "down"].flatMap((phase) =>
        list(record(record(m)[phase + "Review"]).spans).map((s) => ({
          ...record(s),
          ordinal: i + 1,
          phase,
        })),
      ),
    );
    table(
      t.migrations,
      [t.ordinal, t.stage, t.kind, t.line, t.column],
      spans,
      (v) => [
        bounded(v.ordinal),
        allowed(v.phase, ["up", "down"]),
        allowed(v.kind, [
          "create-table",
          "alter-table",
          "drop-table",
          "create-index",
          "drop-index",
          "insert",
          "update",
          "delete",
          "select",
          "truncate-table",
          "transaction-control",
          "unknown",
          "unsupported",
        ]),
        bounded(v.line),
        bounded(v.column),
      ],
    );
    if (spans.length) {
      const last = tables.at(-1)!;
      last.sourceLinked = true;
      last.sourceIndexes = spans.slice(0, 200).map((s) => {
        const v = record(s).sourceIndex;
        return typeof v === "number" &&
          Number.isInteger(v) &&
          v >= 0 &&
          v < maxReviewSources
          ? v
          : null;
      });
    }
    const ledger = record(r.ledger);
    if (ledger.kind === "flyway-discovery-ledger-review") {
      metrics.push([t.digest, hash(r.ledgerSha256)]);
      table(
        t.history,
        [t.ordinal, t.kind, t.count, t.status],
        list(ledger.states),
        (v) => [
          bounded(v.ordinal),
          allowed(v.kind, ["versioned", "repeatable"]),
          bounded(v.observedRuns),
          allowed(v.state, ["unknown", "observed-applied", "observed-failed"]),
        ],
      );
      table(t.findings, [t.ordinal, t.rule], list(ledger.findings), (v) => [
        bounded(v.ordinal),
        allowed(v.code, [
          "NOT_APPLIED",
          "NOT_LISTED",
          "DUPLICATE",
          "SCRIPT_MISMATCH",
          "FAILED",
          "CHECKSUM_UNCOMPARABLE",
          "MISSING_LOCAL",
        ]),
      ]);
    }
    return { locale, action, metrics, tables };
  }
  if (r.kind === "persistivo-native-consumer-review") {
    metrics.push(
      [t.kind, allowed(r.consumer, ["noditrivo", "contractivo"])],
      [t.digest, hash(r.nativeDigest)],
      [t.release, "INCONCLUSIVE"],
    );
    const counters = record(r.metrics);
    const keys = [
      "findings",
      "breaking",
      "potential",
      "PASS",
      "FAIL",
      "INCONCLUSIVE",
      "BLOCKED",
      "SKIP",
      "CANCELLED",
      "UNSUPPORTED",
    ];
    table(
      t.evidence,
      [t.kind, t.count],
      keys
        .filter((k) => Object.hasOwn(counters, k))
        .map((k) => ({ key: k, count: counters[k] })),
      (v) => [allowed(v.key, keys), bounded(v.count)],
    );
    return { locale, action, metrics, tables };
  }
  if (r.kind === "m9-source-capture") {
    metrics.push(
      [t.engine, allowed(r.engine, engines)],
      [t.release, "INCONCLUSIVE"],
      [t.digest, hash(r.profileSha256)],
    );
    const s = record(r.snapshot);
    const objects = list(s.objects ?? s.collections);
    metric(t.count, objects.length);
    table(t.catalog, [t.digest, t.component], objects, (v) => [
      hash(v.identitySha256),
      hash(v.definitionSha256 ?? v.optionsSha256),
    ]);
    if (r.engine === "sqlserver")
      table(
        t.findings,
        [t.digest, t.rule],
        objects.flatMap((o) =>
          list(record(o).riskCodes).map((code) => ({
            identitySha256: record(o).identitySha256,
            code,
          })),
        ),
        (f) => [
          hash(f.identitySha256),
          allowed(f.code, [
            "SQLSERVER_CONSTRAINT_DISABLED",
            "SQLSERVER_CONSTRAINT_UNTRUSTED",
            "SQLSERVER_INDEX_DISABLED",
          ]),
        ],
      );
    if (r.engine === "mongodb") {
      const collections = list(record(r.documentAnalysis).collections);
      table(
        t.components,
        [t.digest, t.status, t.count, t.records],
        collections,
        (c) => [
          hash(c.identitySha256),
          allowed(c.validator, ["absent", "partial", "declared-subset"]),
          list(c.fields).length,
          list(c.indexes).length,
        ],
      );
      table(
        t.findings,
        [t.digest, t.rule],
        collections.flatMap((c) =>
          list(record(c).findings).map((code) => ({
            identitySha256: record(c).identitySha256,
            code,
          })),
        ),
        (f) => [
          hash(f.identitySha256),
          allowed(f.code, [
            "VALIDATION_NOT_ENFORCED",
            "VALIDATION_PARTIAL",
            "TTL_DELETION_POLICY",
            "UNSUPPORTED_METADATA",
          ]),
        ],
      );
    }
    return { locale, action, metrics, tables };
  }
  if (r.kind === "enterprise-policy-preview") {
    const policy = record(r.policy);
    const labels = {
      en: ["Critical limit", "High limit", "Drift limit", "Require complete"],
      "es-AR": [
        "Límite crítico",
        "Límite alto",
        "Límite de drift",
        "Exigir cobertura completa",
      ],
      "pt-BR": [
        "Limite crítico",
        "Limite alto",
        "Limite de drift",
        "Exigir cobertura completa",
      ],
    }[locale];
    metrics.push(
      [t.release, "INCONCLUSIVE"],
      [t.digest, hash(r.approvalSha256)],
      [t.source, hash(r.draftSha256)],
      [t.status, r.created === true],
      [labels[0]!, bounded(policy.maxCritical)],
      [labels[1]!, bounded(policy.maxHigh)],
      [labels[2]!, bounded(policy.maxDrift)],
      [labels[3]!, bounded(policy.requireComplete)],
    );
    return { locale, action, metrics, tables };
  }
  if (r.kind === "enterprise-portfolio-preview") {
    metrics.push(
      [t.release, "INCONCLUSIVE"],
      [t.digest, hash(r.approvalSha256)],
    );
    metric(t.status, r.created === true);
    const snapshots = list(record(r.portfolio).snapshots);
    metric(t.records, snapshots.length);
    table(
      t.catalog,
      [t.digest, t.engine, t.kind, t.count, t.status],
      snapshots,
      (v) => [
        hash(v.projectSha256),
        allowed(v.engine, [...engines, "mongodb", "sqlserver"]),
        allowed(v.environment, ["development", "staging", "production"]),
        list(v.objects).length,
        allowed(v.coverage, ["partial"]),
      ],
    );
    return { locale, action, metrics, tables };
  }
  if (r.kind === "persistivo-enterprise-gate") {
    metrics.push(
      [t.release, "INCONCLUSIVE"],
      [t.result, allowed(r.verdict, outcomes)],
      [t.digest, hash(r.policySha256)],
    );
    metric(t.records, r.snapshots);
    metric(t.failed, r.violations);
    metric(t.count, r.changes);
    metric(t.unknown, r.unknownChanges);
    metric(t.history, r.historicalChanges);
    metric(
      {
        en: "Blocked observations",
        "es-AR": "Observaciones bloqueadas",
        "pt-BR": "Observações bloqueadas",
      }[locale],
      r.blockedObservations,
    );
    metric(
      {
        en: "Version transitions",
        "es-AR": "Transiciones de versión",
        "pt-BR": "Transições de versão",
      }[locale],
      r.versionTransitions,
    );
    return { locale, action, metrics, tables };
  }
  if (r.kind === "persistivo-enterprise-review") {
    metrics.push(
      [t.release, "INCONCLUSIVE"],
      [t.result, allowed(r.verdict, outcomes)],
      [t.digest, hash(r.policySha256)],
    );
    metric(t.records, r.projects);
    const policyCodes = [
      "critical-limit",
      "high-limit",
      "drift-limit",
      "coverage",
      "history-coverage",
      "comparison-coverage",
      "dependency-coverage",
    ];
    const scopeLabel = {
      en: "Scope digest",
      "es-AR": "Digest del alcance",
      "pt-BR": "Digest do escopo",
    }[locale];
    const deploymentLabel = {
      en: "Deployment",
      "es-AR": "Despliegue",
      "pt-BR": "Implantação",
    }[locale];
    const deploymentCopy = {
      en: ["Current", "Historical"],
      "es-AR": ["Actual", "Histórico"],
      "pt-BR": ["Atual", "Histórico"],
    }[locale];
    const versionText = (v: unknown) =>
      typeof v === "string" && /^\d{1,3}(?:\.\d{1,6}){0,3}$/.test(v) ? v : "—";
    const iso = (v: unknown) =>
      typeof v === "string" &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v) &&
      Number.isFinite(Date.parse(v))
        ? v
        : "—";
    table(
      t.history,
      [
        t.digest,
        scopeLabel,
        t.engine,
        t.version,
        t.kind,
        t.from,
        t.to,
        deploymentLabel,
        t.severity,
        t.count,
        t.result,
      ],
      list(r.health),
      (v) => [
        hash(v.projectSha256),
        hash(v.scopeSha256),
        allowed(v.engine, engines),
        versionText(v.version),
        allowed(v.environment, ["development", "staging", "production"]),
        iso(v.epochStartedAt),
        iso(v.capturedAt),
        v.currentVersion === true
          ? deploymentCopy[0]!
          : v.currentVersion === false
            ? deploymentCopy[1]!
            : "—",
        bounded(v.critical),
        bounded(v.drift),
        allowed(v.verdict, outcomes),
      ],
    );
    const observationLabel = {
      en: "Policy observations",
      "es-AR": "Observaciones de política",
      "pt-BR": "Observações de política",
    }[locale];
    const criticalLabel = {
      en: "Critical",
      "es-AR": "Críticos",
      "pt-BR": "Críticos",
    }[locale];
    const highLabel = { en: "High", "es-AR": "Altos", "pt-BR": "Altos" }[
      locale
    ];
    table(
      observationLabel,
      [
        t.digest,
        scopeLabel,
        t.engine,
        t.version,
        t.kind,
        t.to,
        criticalLabel,
        highLabel,
        t.count,
        t.dependencies,
        t.result,
      ],
      list(r.health).flatMap((h) =>
        list(record(h).observations).map((o) => ({
          ...record(o),
          projectSha256: record(h).projectSha256,
          scopeSha256: record(h).scopeSha256,
          engine: record(h).engine,
          version: record(h).version,
          environment: record(h).environment,
        })),
      ),
      (v) => [
        hash(v.projectSha256),
        hash(v.scopeSha256),
        allowed(v.engine, engines),
        versionText(v.version),
        allowed(v.environment, ["development", "staging", "production"]),
        iso(v.capturedAt),
        bounded(v.critical),
        bounded(v.high),
        bounded(v.drift),
        Array.isArray(v.unresolvedDependencies)
          ? list(v.unresolvedDependencies).length
          : "—",
        allowed(v.verdict, outcomes),
      ],
    );
    table(
      t.drift,
      [
        t.digest,
        scopeLabel,
        t.engine,
        t.version,
        t.from,
        t.to,
        t.count,
        t.result,
      ],
      list(r.comparisons),
      (v) => [
        hash(v.projectSha256),
        hash(v.scopeSha256),
        allowed(v.engine, engines),
        versionText(v.version),
        allowed(v.from, ["development", "staging", "production"]) +
          " / " +
          iso(v.fromCapturedAt),
        allowed(v.to, ["development", "staging", "production"]) +
          " / " +
          iso(v.toCapturedAt),
        list(v.changes).length,
        allowed(v.verdict, outcomes),
      ],
    );
    table(
      t.drift,
      [t.digest, scopeLabel, t.engine, t.from, t.to, t.version, t.status],
      list(r.incompatible),
      (v) => [
        hash(v.projectSha256),
        hash(v.scopeSha256),
        allowed(v.engine, [...engines, "sqlserver", "mongodb"]),
        allowed(v.from, ["development", "staging", "production"]) +
          " / " +
          iso(v.fromCapturedAt),
        allowed(v.to, ["development", "staging", "production"]) +
          " / " +
          iso(v.toCapturedAt),
        [v.fromVersion, v.toVersion]
          .map((x) =>
            typeof x === "string" && /^\d{1,3}(?:\.\d{1,6}){0,3}$/.test(x)
              ? x
              : "—",
          )
          .join(" → "),
        allowed(v.reason, ["version-mismatch"]),
      ],
    );
    const transitionLabel = {
      en: "Version transitions",
      "es-AR": "Transiciones de versión",
      "pt-BR": "Transições de versão",
    }[locale];
    table(
      transitionLabel,
      [
        t.digest,
        scopeLabel,
        t.engine,
        t.kind,
        t.from,
        t.to,
        t.from,
        t.to,
        t.status,
      ],
      list(r.versionTransitions),
      (v) => [
        hash(v.projectSha256),
        hash(v.scopeSha256),
        allowed(v.engine, [...engines, "sqlserver", "mongodb"]),
        allowed(v.environment, ["development", "staging", "production"]),
        typeof v.fromVersion === "string" &&
        /^\d{1,3}(?:\.\d{1,6}){0,3}$/.test(v.fromVersion)
          ? v.fromVersion
          : "—",
        typeof v.toVersion === "string" &&
        /^\d{1,3}(?:\.\d{1,6}){0,3}$/.test(v.toVersion)
          ? v.toVersion
          : "—",
        iso(v.fromCapturedAt),
        iso(v.toCapturedAt),
        allowed(v.reason, ["version-mismatch"]),
      ],
    );
    const findingRules = [
      "VALIDATION_NOT_ENFORCED",
      "VALIDATION_PARTIAL",
      "TTL_DELETION_POLICY",
      "UNSUPPORTED_METADATA",
      "CONSTRAINT_UNVALIDATED",
      "INDEX_NOT_READY",
      "SQLSERVER_CONSTRAINT_DISABLED",
      "SQLSERVER_CONSTRAINT_UNTRUSTED",
      "SQLSERVER_INDEX_DISABLED",
      "DEPENDENCY_OUTSIDE_SCOPE",
      "DEPENDENCY_CYCLE",
    ];
    const findingActions = [
      "review-validation",
      "review-retention",
      "collect-metadata",
      "review-constraint",
      "review-index",
      "review-dependencies",
      "review-finding",
    ];
    table(
      t.findings,
      [t.digest, t.object, t.severity, t.rule, t.status],
      list(r.health).flatMap((h) =>
        list(record(h).findingActions).map((f) => ({
          ...record(f),
          projectSha256: record(h).projectSha256,
        })),
      ),
      (v) => [
        hash(v.projectSha256),
        hash(v.objectSha256 ?? v.identitySha256),
        allowed(v.severity, riskLevels),
        allowed(v.rule, findingRules),
        allowed(v.action, findingActions),
      ],
    );
    const histories = list(r.health).flatMap((h) =>
      list(record(h).history).map((entry) => ({
        ...record(entry),
        projectSha256: record(h).projectSha256,
        scopeSha256: record(h).scopeSha256,
        engine: record(h).engine,
        version: record(h).version,
        from: record(h).environment,
        to: record(h).environment,
      })),
    );
    const reviews = [...histories, ...list(r.comparisons).map(record)];
    const componentCoverageLabel = {
      en: "Unknown component coverage",
      "es-AR": "Cobertura de componentes desconocida",
      "pt-BR": "Cobertura de componentes desconhecida",
    }[locale];
    table(
      componentCoverageLabel,
      [t.digest, scopeLabel, t.engine, t.from, t.to, t.object],
      reviews.flatMap((c) =>
        list(record(c).unknownComponentCoverage).map((id) => ({
          ...record(c),
          id,
        })),
      ),
      (v) => [
        hash(v.projectSha256),
        hash(v.scopeSha256),
        allowed(v.engine, engines),
        iso(v.fromCapturedAt),
        iso(v.toCapturedAt),
        hash(v.id),
      ],
    );
    table(
      t.findings,
      [t.digest, t.object, t.severity],
      reviews.flatMap((c) =>
        list(record(c).regressions).map((f) => ({
          ...record(f),
          projectSha256: record(c).projectSha256,
        })),
      ),
      (v) => [
        hash(v.projectSha256),
        hash(v.identitySha256),
        allowed(v.severity, riskLevels),
      ],
    );
    table(
      t.findings,
      [t.digest, t.object, t.from, t.to, t.status],
      reviews.flatMap((c) =>
        list(record(c).findingChanges).map((f) => ({
          ...record(f),
          projectSha256: record(c).projectSha256,
        })),
      ),
      (v) => [
        hash(v.projectSha256),
        hash(v.identitySha256),
        allowed(v.before, riskLevels),
        allowed(v.after, riskLevels),
        allowed(v.change, [
          "introduced",
          "resolved",
          "escalated",
          "reduced",
          "unchanged",
          "unknown",
        ]),
      ],
    );
    const unresolvedLabel = {
      en: "Unresolved dependencies by observation",
      "es-AR": "Dependencias no resueltas por observación",
      "pt-BR": "Dependências não resolvidas por observação",
    }[locale];
    table(
      unresolvedLabel,
      [
        t.digest,
        scopeLabel,
        t.engine,
        t.version,
        t.kind,
        t.to,
        t.object,
        t.dependencies,
      ],
      list(r.health).flatMap((h) =>
        list(record(h).observations).flatMap((o) =>
          list(record(o).unresolvedDependencyEdges).map((edge) => ({
            ...record(edge),
            projectSha256: record(h).projectSha256,
            scopeSha256: record(h).scopeSha256,
            engine: record(h).engine,
            version: record(h).version,
            environment: record(h).environment,
            capturedAt: record(o).capturedAt,
          })),
        ),
      ),
      (v) => [
        hash(v.projectSha256),
        hash(v.scopeSha256),
        allowed(v.engine, engines),
        versionText(v.version),
        allowed(v.environment, ["development", "staging", "production"]),
        iso(v.capturedAt),
        hash(v.objectSha256),
        hash(v.dependencySha256),
      ],
    );
    table(
      t.dependencies,
      [t.digest, scopeLabel, t.engine, t.version, t.from, t.to, t.object],
      reviews.flatMap((c) =>
        list(record(c).impacted).map((id) => ({
          projectSha256: record(c).projectSha256,
          scopeSha256: record(c).scopeSha256,
          engine: record(c).engine,
          version: record(c).version,
          from: record(c).from,
          to: record(c).to,
          fromCapturedAt: record(c).fromCapturedAt,
          toCapturedAt: record(c).toCapturedAt,
          id,
        })),
      ),
      (v) => [
        hash(v.projectSha256),
        hash(v.scopeSha256),
        allowed(v.engine, engines),
        versionText(v.version),
        allowed(v.from, ["development", "staging", "production"]) +
          " / " +
          iso(v.fromCapturedAt),
        allowed(v.to, ["development", "staging", "production"]) +
          " / " +
          iso(v.toCapturedAt),
        hash(v.id),
      ],
    );
    table(
      t.components,
      [t.digest, t.object, t.severity, t.rule, t.status],
      reviews.flatMap((c) =>
        list(record(c).findingActions).map((f) => ({
          ...record(f),
          projectSha256: record(c).projectSha256,
        })),
      ),
      (v) => [
        hash(v.projectSha256),
        hash(v.objectSha256 ?? v.identitySha256),
        allowed(v.severity, riskLevels),
        allowed(v.rule, findingRules),
        allowed(v.action, findingActions),
      ],
    );
    table(
      t.components,
      [t.digest, t.object, t.rule],
      reviews.flatMap((c) =>
        list(record(c).remediation).map((remedy) => ({
          ...record(remedy),
          projectSha256: record(c).projectSha256,
        })),
      ),
      (v) => [
        hash(v.projectSha256),
        hash(v.identitySha256),
        allowed(v.action, [
          "collect-metadata",
          "review-removal",
          "review-change",
        ]),
      ],
    );
    table(
      t.findings,
      [t.digest, t.rule],
      [...list(r.health), ...list(r.comparisons)].flatMap((c) =>
        list(record(c).violations).map((code) => ({
          projectSha256: record(c).projectSha256,
          code,
        })),
      ),
      (v) => [hash(v.projectSha256), allowed(v.code, policyCodes)],
    );
    return { locale, action, metrics, tables };
  }
  if (r.kind === "m9-history-review") {
    metrics.push(
      [t.engine, allowed(r.family, engines)],
      [t.release, "INCONCLUSIVE"],
    );
    metric(t.count, r.totalRuns);
    metric(t.unknown, r.invalidEntries);
    table(
      t.history,
      [t.id, t.status, t.result, t.cleanup, t.records, t.failed],
      list(r.runs),
      (v) => [
        typeof v.runId === "string" && /^[a-f0-9]{32}$/.test(v.runId)
          ? v.runId
          : "—",
        allowed(v.status, ["terminal", "incomplete", "unreadable"]),
        allowed(v.claimedResult, outcomes),
        allowed(v.cleanup, outcomes),
        bounded(v.records),
        bounded(v.failed),
      ],
    );
    return { locale, action, metrics, tables };
  }
  if (r.kind === "m9-restore-pair-review") {
    metrics.push(
      [t.engine, allowed(r.family, engines)],
      [t.release, "INCONCLUSIVE"],
      [t.result, "INCONCLUSIVE"],
      [t.digest, hash(r.archiveSha256)],
    );
    table(t.checks, [t.id, t.result], list(r.checks), (v) => [
      allowed(v.id, [
        "distinct-targets",
        "plan-binding",
        "profile-binding",
        "archive-binding",
        "origin-terminal",
        "destination-terminal",
        "temporal-order",
      ]),
      v.passed === true ? "OK" : "UNKNOWN",
    ]);
    return { locale, action, metrics, tables };
  }
  if (r.kind === "m9-journal-review" || r.kind === "m9-owned-cleanup") {
    metrics.push(
      [t.engine, allowed(r.family, ["mongodb", "sqlserver"])],
      [t.release, "INCONCLUSIVE"],
    );
    if (r.kind === "m9-journal-review") {
      metrics.push(
        [t.result, allowed(r.claimedResult, outcomes)],
        [t.cleanup, allowed(r.cleanup, outcomes)],
        [t.digest, hash(r.chainSha256)],
      );
      metric(t.records, r.records);
      metric(t.observed, r.observed);
      metric(t.failed, r.failed);
      const recoveryCopy = {
        en: { review: "Cleanup evidence", observation: "Recovery observation" },
        "es-AR": {
          review: "Evidencia de limpieza",
          observation: "Observación de recuperación",
        },
        "pt-BR": {
          review: "Evidência de limpeza",
          observation: "Observação de recuperação",
        },
      }[locale];
      metrics.push(
        [
          recoveryCopy.review,
          allowed(r.cleanupReviewStatus, [
            "NONE",
            "BOUND",
            "UNBOUND",
            "CORRUPT",
          ]),
        ],
        [
          recoveryCopy.observation,
          allowed(r.recoveryObservation, ["DECLARED_ABSENT", "UNKNOWN"]),
        ],
      );
      table(
        recoveryCopy.review,
        [t.id, t.digest, t.count, t.status],
        list(r.cleanupAttempts),
        (a) => [
          typeof a.attemptId === "string" && /^[a-f0-9]{32}$/.test(a.attemptId)
            ? a.attemptId
            : "—",
          hash(a.chainSha256),
          bounded(a.removed),
          a.completed === true &&
          a.uncertain === false &&
          bounded(a.removed) !== 0
            ? "CLEANED"
            : "UNKNOWN",
        ],
      );
      table(
        recoveryCopy.observation,
        [t.object, t.kind, t.result],
        list(r.cleanupAttempts).flatMap((a) => list(record(a).observations)),
        (o) => [
          hash(o.targetSha256),
          allowed(o.action, ["container", "file", "directory"]),
          allowed(o.outcome, ["ABSENT", "UNKNOWN"]),
        ],
      );

      table(
        t.stages,
        [t.ordinal, t.stage, t.kind, t.digest, t.result],
        list(r.trace),
        (v) => [
          bounded(v.seq),
          allowed(v.stage, ["setup", "up", "down", "forward", "restore"]),
          allowed(v.phase, [
            "review",
            "provision-approved",
            "create-intent",
            "created",
            "execute-approved",
            "bootstrap-intent",
            "bootstrap-observed",
            "restore-intent",
            "restore-observed",
            "backup-intent",
            "backup-observed",
            "statement-intent",
            "statement-observed",
            "check-observed",
            "terminal",
          ]),
          hash(v.statementSha256),
          allowed(v.result, outcomes),
        ],
      );
      table(
        t.checks,
        [
          t.stage,
          t.id,
          m5Copy[locale].expected,
          m5Copy[locale].actual,
          t.result,
        ],
        list(r.trace).filter((v) => record(v).phase === "check-observed"),
        (v) => [
          allowed(v.stage, ["setup", "up", "down", "forward", "restore"]),
          allowed(v.checkId, [
            "row-count",
            "amount-sum",
            "missing-currency",
            "currency-column",
            "nullable-currency",
            "currency-index",
            "currency-validator",
            "invalid-amount",
            "invalid-currency",
            "key-value-mismatch",
          ]),
          bounded(v.expected),
          bounded(v.actual),
          allowed(v.result, outcomes),
        ],
      );
      if (runtimeFailureCodes.includes(r.reason as RelationalFailure))
        metrics.push([
          t.status,
          relationalFailureMessage(locale, r.reason as RelationalFailure),
        ]);
    } else {
      metrics.push([t.digest, hash(r.cleanupChainSha256)]);
      metric(t.unknown, r.residualUnknown);
    }
    return { locale, action, metrics, tables };
  }
  if (
    r.kind === "mongodb-owned-rehearsal" ||
    r.kind === "sqlserver-owned-rehearsal"
  ) {
    metrics.push(
      [
        t.engine,
        r.kind === "mongodb-owned-rehearsal" ? "MongoDB" : "SQL Server",
      ],
      [t.release, "INCONCLUSIVE"],
      [t.result, allowed(r.result, outcomes)],
      [t.cleanup, allowed(r.cleanup, outcomes)],
      [t.digest, hash(r.planSha256)],
    );
    if (runtimeFailureCodes.includes(r.reason as RelationalFailure))
      metrics.push([
        t.status,
        relationalFailureMessage(locale, r.reason as RelationalFailure),
      ]);
    if (r.kind === "mongodb-owned-rehearsal" && r.topology !== undefined) {
      const copy = mongoTopologyCopy[locale];
      metrics.push([
        copy.topology,
        allowed(r.topology, ["standalone", "single-node-replica"]),
      ]);
      if (r.topology === "single-node-replica")
        metrics.push([
          copy.probe,
          r.transactionProbeObserved === true ? "PASS" : "NOT RUN",
        ]);
    }
    const stages = [...list(r.stages), ...list(record(r.restore).stages)];
    if (r.archiveSha256) metrics.push([t.digest, hash(r.archiveSha256)]);
    metric(t.stages, stages.length);
    table(
      t.checks,
      [t.stage, t.id, t.observed, t.result],
      stages.flatMap((stage) => {
        const row = record(stage);
        return list(row.checks).map((check) => ({
          ...record(check),
          stage: row.name,
        }));
      }),
      (v) => [
        allowed(v.stage, ["setup", "up", "down", "forward", "restore"]),
        allowed(v.id, [
          "row-count",
          "missing-currency",
          "amount-sum",
          "currency-column",
          "nullable-currency",
          "currency-index",
          "currency-validator",
          "invalid-amount",
          "invalid-currency",
          "key-value-mismatch",
        ]),
        bounded(v.actual),
        allowed(v.result, outcomes),
      ],
    );
    return { locale, action, metrics, tables };
  }
  if (
    r.kind === "mongodb-fixture-plan-review" ||
    r.kind === "sqlserver-fixture-plan-review"
  ) {
    metrics.push(
      [
        t.engine,
        r.kind === "mongodb-fixture-plan-review" ? "MongoDB" : "SQL Server",
      ],
      [t.release, "INCONCLUSIVE"],
      [t.digest, hash(r.planSha256)],
    );
    metric(t.records, r.rows);
    if (r.kind === "mongodb-fixture-plan-review" && r.topology !== undefined) {
      const copy = mongoTopologyCopy[locale];
      metrics.push([
        copy.topology,
        allowed(r.topology, ["standalone", "single-node-replica"]),
      ]);
      if (r.topology === "single-node-replica")
        metrics.push([copy.probe, "NOT RUN"]);
    }
    table(t.stages, [t.stage, t.count], list(r.phases), (v) => [
      allowed(v.name, ["setup", "up", "down", "forward"]),
      bounded(v.commands),
    ]);
    table(t.checks, [t.id, t.count], list(r.checks), (v) => [
      allowed(v.id, [
        "row-count",
        "missing-currency",
        "amount-sum",
        "currency-column",
        "nullable-currency",
        "currency-index",
        "currency-validator",
        "invalid-amount",
        "invalid-currency",
        "key-value-mismatch",
      ]),
      bounded(v.expected),
    ]);
    return { locale, action, metrics, tables };
  }
  if (r.kind === "sqlserver-framework-review") {
    metrics.push(
      [t.engine, "SQL Server"],
      [
        t.kind,
        allowed(r.framework, [
          "flyway",
          "liquibase",
          "prisma",
          "typeorm",
          "alembic",
          "goose",
          "go-migrate",
        ]),
      ],
      [t.release, "INCONCLUSIVE"],
    );
    metric(t.statements, r.statements);
    metric(t.bytes, r.totalBytes);
    table(
      t.migrations,
      [t.ordinal, t.digest, t.count, t.statements],
      list(r.files),
      (v) => [
        bounded(v.ordinal),
        hash(v.sha256),
        bounded(v.batches),
        bounded(v.statements),
      ],
    );
    const ledger = record(r.ledger);
    table(t.findings, [t.ordinal, t.rule], list(ledger.findings), (v) => [
      bounded(v.ordinal),
      allowed(v.code, [
        "DUPLICATE",
        "MISSING_LOCAL",
        "NOT_APPLIED",
        "NOT_LISTED",
        "CHECKSUM_CHANGED",
        "CHECKSUM_UNCOMPARABLE",
        "FAILED",
        "UNKNOWN_STATE",
        "REORDERED",
      ]),
    ]);
    if (ledger.kind === "native-state-review") {
      const states = {
        en: {
          dirty: "Dirty version",
          current: "Matched current version",
          heads: "Unknown heads",
          versions: "Unknown versions",
          baseline: "Baseline observed",
          reverted: "Reverted revisions",
        },
        "es-AR": {
          dirty: "Versión inconsistente",
          current: "Versión actual encontrada",
          heads: "Heads desconocidos",
          versions: "Versiones desconocidas",
          baseline: "Baseline observado",
          reverted: "Revisiones revertidas",
        },
        "pt-BR": {
          dirty: "Versão inconsistente",
          current: "Versão atual encontrada",
          heads: "Heads desconhecidos",
          versions: "Versões desconhecidas",
          baseline: "Baseline observado",
          reverted: "Revisões revertidas",
        },
      }[locale];
      metric(states.dirty, ledger.dirty);
      metric(states.current, ledger.matchedCurrent);
      metric(states.heads, ledger.unknownHeads);
      metric(states.versions, ledger.unknownVersions);
      metric(states.baseline, ledger.baselineObserved);
      if (Array.isArray(ledger.revertedOrdinals))
        metric(states.reverted, ledger.revertedOrdinals.length);
    }
    const deps = record(r.staticDependencies);
    table(
      t.dependencies,
      [t.from, t.to, t.kind, t.digest],
      list(deps.edges),
      (e) => [
        bounded(record(e.from).file),
        bounded(record(e.to).file),
        allowed(e.operation, [
          "alter",
          "drop",
          "write",
          "read",
          "foreign-key",
          "index",
        ]),
        hash(e.identitySha256),
      ],
    );
    table(
      t.dependencies,
      [t.ordinal, t.line, t.kind, t.digest],
      list(deps.unresolved),
      (e) => [
        bounded(e.file),
        bounded(e.statement),
        allowed(e.operation, [
          "create",
          "alter",
          "drop",
          "write",
          "read",
          "foreign-key",
          "index",
        ]),
        hash(e.identitySha256),
      ],
    );
    table(
      t.dependencies,
      [t.from, t.to, t.status, t.digest],
      list(deps.candidates),
      (e) => [
        bounded(record(e.from).file),
        bounded(record(e.to).file),
        allowed(e.status, ["forward"]),
        hash(e.identitySha256),
      ],
    );
    table(
      t.findings,
      [t.ordinal, t.line, t.rule, t.digest],
      list(deps.uncertain),
      (e) => [
        bounded(record(e.at).file),
        bounded(record(e.at).statement),
        allowed(e.reason, ["duplicate-definition", "ambiguous-definition"]),
        hash(e.identitySha256),
      ],
    );
    table(
      t.stages,
      [t.ordinal, t.from, t.to, t.count, t.result],
      list(r.files).flatMap((f) =>
        list(record(record(f).transactions).groups).map((g) => ({
          ...record(g),
          ordinal: record(f).ordinal,
        })),
      ),
      (v) => [
        bounded(v.ordinal),
        bounded(record(v.begin).batch),
        bounded(record(v.end).batch),
        bounded(v.statements),
        allowed(v.outcome, ["declared-commit", "declared-rollback", "unknown"]),
      ],
    );
    table(
      t.stages,
      [t.ordinal, t.line, t.kind, t.digest, t.status],
      list(r.files).flatMap((f) =>
        list(record(record(f).transactions).savepoints).map((v) => ({
          ...record(v),
          ordinal: record(f).ordinal,
        })),
      ),
      (v) => [
        bounded(v.ordinal),
        bounded(record(v.at).statement),
        allowed(v.operation, ["savepoint", "rollback-savepoint"]),
        hash(v.digest),
        allowed(v.status, ["declared", "unknown"]),
      ],
    );
    return { locale, action, metrics, tables };
  }
  if (r.kind === "mongodb-document-comparison") {
    metrics.push(
      [t.engine, "MongoDB"],
      [t.release, "INCONCLUSIVE"],
      [t.digest, hash(r.scopeSha256)],
    );
    table(
      t.findings,
      [t.digest, t.object, t.rule, t.severity],
      list(r.findings),
      (f) => [
        hash(f.collectionSha256),
        hash(f.identitySha256),
        allowed(f.code, [
          "COLLECTION_SCOPE_UNKNOWN",
          "VALIDATOR_SCOPE_UNKNOWN",
          "VALIDATOR_REMOVAL_REVIEW",
          "VALIDATOR_ENABLE_PRECHECK",
          "VALIDATION_STRENGTHENED_PRECHECK",
          "UNIQUENESS_RELAXED_REVIEW",
          "TTL_RETENTION_REVIEW",
          "VALIDATION_WEAKENED",
          "FIELD_SCOPE_UNKNOWN",
          "REQUIRED_FIELD_REVIEW",
          "REQUIRED_FIELD_RELAXED",
          "BSON_TYPE_CHANGE_REVIEW",
          "VALIDATOR_CONSTRAINT_CHANGE_REVIEW",
          "VALIDATOR_DEFINITION_CHANGE_REVIEW",
          "INDEX_SCOPE_UNKNOWN",
          "TTL_DELETION_REVIEW",
          "UNIQUENESS_PRECHECK_REQUIRED",
          "INDEX_DEFINITION_CHANGE_REVIEW",
          "INDEX_HIDDEN_REVIEW",
          "INDEX_VISIBLE_REVIEW",
          "INDEX_VISIBILITY_UNKNOWN",
          "INDEX_METADATA_UNKNOWN",
        ]),
        allowed(f.severity, ["high", "medium", "unknown"]),
      ],
    );
    table(
      t.dependencies,
      [t.object, t.from, t.to, t.status],
      list(r.dependencies),
      (d) => [
        hash(d.collectionSha256),
        hash(d.indexSha256),
        hash(d.fieldSha256),
        allowed(d.status, ["declared-field", "unknown-field"]),
      ],
    );
    table(
      t.dependencies,
      [t.object, t.digest, t.from, t.to, t.status],
      list(r.dependencyChanges),
      (d) => [
        hash(d.collectionSha256),
        hash(d.indexSha256),
        hash(d.fieldSha256),
        [d.before, d.after]
          .map((v) => allowed(v, ["declared-field", "unknown-field"]))
          .join(" → "),
        allowed(d.change, ["declared-status-change", "unknown"]),
      ],
    );
    table(
      t.drift,
      [t.object, t.digest, t.kind],
      list(record(r.catalogComparison).indexChanges),
      (v) => [
        hash(v.collectionSha256),
        hash(v.identitySha256),
        allowed(v.kind, [
          "UNKNOWN",
          "DECLARED_CHANGED",
          "DECLARED_ADDED",
          "DECLARED_REMOVED",
        ]),
      ],
    );
    table(
      t.drift,
      [t.digest, t.kind, t.component],
      list(record(r.catalogComparison).changes),
      (v) => [
        hash(v.identitySha256),
        allowed(v.kind, [
          "UNKNOWN",
          "DECLARED_CHANGED",
          "DECLARED_ADDED",
          "DECLARED_REMOVED",
        ]),
        list(v.components)
          .map((c) => allowed(c, ["VALIDATOR", "OPTIONS", "INDEX_METADATA"]))
          .join(", "),
      ],
    );
    return { locale, action, metrics, tables };
  }
  if (
    r.kind === "sqlserver-batch-review" ||
    r.kind === "mongodb-metadata-comparison" ||
    r.kind === "sqlserver-metadata-comparison"
  ) {
    const sqlServer = r.kind === "sqlserver-batch-review";
    metrics.push(
      [
        t.engine,
        sqlServer || r.kind === "sqlserver-metadata-comparison"
          ? "SQL Server"
          : "MongoDB",
      ],
      [t.release, "INCONCLUSIVE"],
    );
    if (sqlServer) {
      metrics.push([t.digest, hash(r.sourceSha256)]);
      metric(t.count, list(r.batches).length);
      const transactions = record(r.transactions);
      const dependencies = record(r.dependencies);
      table(
        t.dependencies,
        [t.from, t.to, t.kind, t.digest],
        list(dependencies.edges),
        (e) => [
          bounded(record(e.from).statement),
          bounded(record(e.to).statement),
          allowed(e.operation, [
            "alter",
            "drop",
            "write",
            "read",
            "foreign-key",
            "index",
          ]),
          hash(e.identitySha256),
        ],
      );
      table(
        t.dependencies,
        [t.ordinal, t.line, t.kind, t.digest],
        list(dependencies.unresolved),
        (e) => [
          bounded(e.batch),
          bounded(e.statement),
          allowed(e.operation, [
            "create",
            "alter",
            "drop",
            "write",
            "read",
            "foreign-key",
            "index",
          ]),
          hash(e.identitySha256),
        ],
      );
      table(
        t.dependencies,
        [t.from, t.to, t.status, t.digest],
        list(dependencies.candidates),
        (e) => [
          bounded(record(e.from).batch),
          bounded(record(e.to).batch),
          allowed(e.status, ["forward"]),
          hash(e.identitySha256),
        ],
      );
      table(
        t.findings,
        [t.ordinal, t.line, t.rule, t.digest],
        list(dependencies.uncertain),
        (e) => [
          bounded(record(e.at).batch),
          bounded(record(e.at).statement),
          allowed(e.reason, ["duplicate-definition", "ambiguous-definition"]),
          hash(e.identitySha256),
        ],
      );
      table(
        t.stages,
        [t.from, t.to, t.statements, t.result],
        list(transactions.groups),
        (g) => [
          bounded(record(g.begin).batch),
          bounded(record(g.end).batch),
          bounded(g.statements),
          allowed(g.outcome, [
            "declared-commit",
            "declared-rollback",
            "unknown",
          ]),
        ],
      );
      table(
        t.stages,
        [t.ordinal, t.line, t.kind, t.digest, t.status],
        list(transactions.savepoints),
        (v) => [
          bounded(record(v.at).batch),
          bounded(record(v.at).statement),
          allowed(v.operation, ["savepoint", "rollback-savepoint"]),
          hash(v.digest),
          allowed(v.status, ["declared", "unknown"]),
        ],
      );
      table(
        t.findings,
        [t.ordinal, t.line, t.rule],
        list(transactions.findings),
        (g) => [
          bounded(record(g.at).batch),
          bounded(record(g.at).statement),
          allowed(g.code, [
            "NESTED_TRANSACTION_UNSUPPORTED",
            "UNMATCHED_TRANSACTION_END",
            "TRANSACTION_SEMANTICS_UNKNOWN",
            "UNCLOSED_TRANSACTION",
            "SAVEPOINT_SEMANTICS_UNKNOWN",
          ]),
        ],
      );
      table(
        t.migrations,
        [t.ordinal, t.line, t.digest],
        list(r.batches),
        (b) => [bounded(b.ordinal), bounded(b.firstLine), hash(b.sha256)],
      );
      const statementRows: Record<string, unknown>[] = list(r.batches).flatMap(
        (b) =>
          list(record(b).statements).map((s) => ({
            ...record(s),
            ordinal: record(b).ordinal,
          })),
      );
      table(
        t.findings,
        [t.ordinal, t.line, t.kind, t.severity, t.component],
        statementRows,
        (v) => [
          bounded(v.ordinal),
          bounded(v.line),
          allowed(v.kind, [
            "create-table",
            "create-index",
            "alter-table",
            "drop-table",
            "drop-index",
            "truncate-table",
            "insert",
            "update",
            "delete",
            "select",
            "transaction-control",
            "unknown",
            "unsupported",
          ]),
          allowed(v.risk, [
            "unknown",
            "potentially-destructive",
            "schema-change",
            "data-change",
            "read-only-review",
          ]),
          list(v.features)
            .slice(0, 10)
            .map((f) =>
              allowed(f, [
                "PRIMARY",
                "FOREIGN",
                "UNIQUE",
                "CHECK",
                "DEFAULT",
                "IDENTITY",
                "REFERENCES",
                "NULL",
                "ONLINE",
                "TRANSACTION",
              ]),
            )
            .join(", "),
        ],
      );
      if (statementRows.length) {
        const findingsTable = tables.at(-1)!;
        findingsTable.sourceLinked = true;
        findingsTable.sourceIndexes = statementRows
          .slice(0, 200)
          .map((v) =>
            typeof v.sourceIndex === "number" &&
            Number.isInteger(v.sourceIndex) &&
            v.sourceIndex >= 0 &&
            v.sourceIndex < maxReviewSources
              ? v.sourceIndex
              : null,
          );
      }
      table(
        t.components,
        [t.ordinal, t.kind, t.count, t.status],
        list(r.batches).flatMap((b) =>
          list(record(b).statements).flatMap((s) =>
            list(record(s).columns).map((c) => ({
              ...record(c),
              ordinal: record(b).ordinal,
            })),
          ),
        ),
        (v) => [
          bounded(v.ordinal),
          allowed(v.type, [
            "BIGINT",
            "INT",
            "SMALLINT",
            "TINYINT",
            "BIT",
            "DECIMAL",
            "NUMERIC",
            "MONEY",
            "SMALLMONEY",
            "FLOAT",
            "REAL",
            "DATE",
            "DATETIME",
            "DATETIME2",
            "DATETIMEOFFSET",
            "TIME",
            "CHAR",
            "VARCHAR",
            "NCHAR",
            "NVARCHAR",
            "BINARY",
            "VARBINARY",
            "UNIQUEIDENTIFIER",
            "XML",
            "ROWVERSION",
          ]),
          v.max === true ? "MAX" : list(v.parameters).map(bounded).join(", "),
          allowed(v.nullable, ["yes", "no", "unspecified"]),
        ],
      );
      table(
        {
          en: "Typed data operations",
          "es-AR": "Operaciones de datos tipadas",
          "pt-BR": "Operações de dados tipadas",
        }[locale],
        [
          t.ordinal,
          t.kind,
          { en: "Columns", "es-AR": "Columnas", "pt-BR": "Colunas" }[locale],
          { en: "Rows", "es-AR": "Filas", "pt-BR": "Linhas" }[locale],
          { en: "Predicate", "es-AR": "Predicado", "pt-BR": "Predicado" }[
            locale
          ],
          t.component,
        ],
        statementRows.filter((s) => s.dml !== null && s.dml !== undefined),
        (v) => {
          const d = record(v.dml);
          return [
            bounded(v.ordinal),
            allowed(d.operation, ["insert", "update", "delete", "select"]),
            bounded(d.columns),
            bounded(d.rows),
            allowed(d.predicate, [
              "none",
              "equality",
              "is-null",
              "is-not-null",
            ]),
            list(d.valueKinds)
              .map((k) => allowed(k, ["integer", "decimal", "string", "null"]))
              .join(", "),
          ];
        },
      );
      table(
        t.components,
        [t.ordinal, t.kind, t.count, t.status],
        statementRows.filter((s) => s.index !== null && s.index !== undefined),
        (v) => {
          const i = record(v.index);
          return [
            bounded(v.ordinal),
            allowed(i.clustering, ["clustered", "nonclustered", "unspecified"]),
            list(i.keys).length,
            allowed(i.online, ["on", "off", "unspecified"]),
          ];
        },
      );
      table(
        t.components,
        [t.ordinal, t.kind, t.count, t.from, t.to],
        statementRows.flatMap((s) =>
          list(s.tableConstraints).map((c) => ({
            ...record(c),
            ordinal: s.ordinal,
          })),
        ),
        (v) => [
          bounded(v.ordinal),
          allowed(v.kind, ["primary-key", "foreign-key", "unique", "check"]),
          bounded(v.columns),
          allowed(v.onDelete, [
            "NO ACTION",
            "CASCADE",
            "SET NULL",
            "SET DEFAULT",
            "unspecified",
          ]),
          allowed(v.onUpdate, [
            "NO ACTION",
            "CASCADE",
            "SET NULL",
            "SET DEFAULT",
            "unspecified",
          ]),
        ],
      );
    } else {
      metrics.push(
        [t.digest, hash(r.beforeSha256)],
        [t.digest, hash(r.afterSha256)],
      );
      metric(t.count, list(r.changes).length);
      table(t.drift, [t.digest, t.kind, t.component], list(r.changes), (b) => [
        hash(b.identitySha256),
        allowed(b.kind, [
          "UNKNOWN",
          "DECLARED_ADDED",
          "DECLARED_REMOVED",
          "DECLARED_CHANGED",
        ]),
        list(b.components)
          .slice(0, 7)
          .map((v) =>
            allowed(v, [
              "VALIDATOR",
              "OPTIONS",
              "INDEX_METADATA",
              "DEFINITION",
              "DEPENDENCIES",
              "RISK_METADATA",
              "COMPONENT_METADATA",
            ]),
          )
          .join(", "),
      ]);
      if (r.kind === "mongodb-metadata-comparison")
        table(
          t.drift,
          [t.object, t.digest, t.kind],
          list(r.indexChanges),
          (v) => [
            hash(v.collectionSha256),
            hash(v.identitySha256),
            allowed(v.kind, [
              "UNKNOWN",
              "DECLARED_CHANGED",
              "DECLARED_ADDED",
              "DECLARED_REMOVED",
            ]),
          ],
        );
      if (r.kind === "sqlserver-metadata-comparison") {
        table(
          t.components,
          [t.object, t.digest, t.component, t.kind],
          list(r.componentChanges),
          (v) => [
            hash(v.objectSha256),
            hash(v.identitySha256),
            allowed(v.component, [
              "table",
              "column",
              "index",
              "check",
              "foreign-key",
            ]),
            allowed(v.kind, [
              "UNKNOWN",
              "DECLARED_CHANGED",
              "DECLARED_ADDED",
              "DECLARED_REMOVED",
            ]),
          ],
        );
        table(
          t.findings,
          [t.digest, t.rule, t.status],
          list(r.riskChanges),
          (v) => [
            hash(v.identitySha256),
            allowed(v.code, [
              "SQLSERVER_CONSTRAINT_DISABLED",
              "SQLSERVER_CONSTRAINT_UNTRUSTED",
              "SQLSERVER_INDEX_DISABLED",
            ]),
            allowed(v.change, [
              "introduced",
              "resolved",
              "unchanged",
              "unknown",
            ]),
          ],
        );
        table(
          t.dependencies,
          [t.object, t.status],
          list(r.unknownDependencies).map((id) => ({ id })),
          (v) => [hash(v.id), "UNKNOWN"],
        );
        table(
          {
            en: "Potentially impacted objects",
            "es-AR": "Objetos potencialmente afectados",
            "pt-BR": "Objetos potencialmente afetados",
          }[locale],
          [t.object],
          list(r.impacted).map((id) => ({ id })),
          (v) => [hash(v.id)],
        );
      }
    }
    return { locale, action, metrics, tables };
  }
  const m5 = m5Copy[locale];
  const m5Outcomes = [...outcomes, "NOT_RUN", "SKIP", "CANCELLED"];
  const changes = [
    "introduced",
    "existing",
    "resolved",
    "stable",
    "new-finding",
    "changed-expectation",
    "unknown",
  ];
  if (
    r.kind === "persistivo-run-evidence" ||
    ["m5-comparison", "m5-history", "m5-run-history", "m5-gate"].includes(
      String(outer.kind),
    )
  ) {
    metrics.push([t.release, "INCONCLUSIVE"]);
    if (r.kind === "persistivo-run-evidence") {
      metrics.push(
        [t.engine, allowed(r.engine, engines)],
        [m5.claimed, allowed(r.outcome, m5Outcomes)],
        [t.cleanup, allowed(r.cleanup, m5Outcomes)],
        [t.digest, hash(outer.sha256)],
      );
      const summary = record(r.summary);
      metric(t.checks, summary.assertions);
      metric(t.findings, summary.findings);
      metric(t.observed, summary.observations);
      table(
        t.checks,
        [t.digest, m5.expected, m5.actual, t.result],
        list(r.assertions),
        (a) => [
          hash(a.identitySha256),
          signed(a.expected),
          signed(a.actual),
          allowed(a.verdict, m5Outcomes),
        ],
      );
      const staticFindings = list(r.findings);
      table(
        t.findings,
        [t.rule, t.severity, t.source, t.line, t.column],
        staticFindings,
        (f) => [
          riskDescriptor(f)?.id ?? "—",
          riskDescriptor(f)?.severity ?? "—",
          hash(f.sourceSha256),
          bounded(f.line),
          bounded(f.column),
        ],
      );
      if (staticFindings.length) {
        const ft = tables[tables.length - 1]!;
        ft.sourceLinked = action === "engineAnalyze" || action === "m5Review";
        ft.sourceIndexes = staticFindings
          .slice(0, 200)
          .map((_, i) => (i < maxReviewSources ? i : null));
        ft.rowFilters = staticFindings
          .slice(0, 200)
          .map((f) => allowed(record(f).severity, riskLevels));
        const guidance = riskGuidanceCopy[locale];
        table(
          guidance.heading,
          [t.rule, guidance.preconditions, guidance.alternatives],
          staticFindings,
          (f) => [
            riskDescriptor(f)?.id ?? "—",
            riskGuidance(riskDescriptor(f)?.id)
              .map((check) => guidance[check])
              .join("; "),
            riskAlternatives(riskDescriptor(f)?.id)
              .map((check) => guidance[check])
              .join("; "),
          ],
        );
      }
      table(t.observed, [m5.metric, t.result], list(r.observations), (o) => [
        allowed(o.metric, [
          "elapsed-ms",
          "schema-digest",
          "data-digest",
          "check-outcome",
        ]),
        typeof o.value === "number"
          ? bounded(o.value)
          : o.metric === "check-outcome"
            ? allowed(o.value, m5Outcomes)
            : hash(o.value),
      ]);
    } else if (outer.kind === "m5-comparison") {
      metrics.push(
        [m5.baseline, hash(outer.baselineSha256)],
        [t.digest, hash(outer.currentSha256)],
        [riskGuidanceCopy[locale].comparable, bounded(outer.comparable)],
      );
      table(
        m5.change,
        [t.digest, t.from, t.to, t.status],
        list(outer.rows),
        (a) => [
          hash(a.identitySha256),
          allowed(a.before, m5Outcomes),
          allowed(a.after, m5Outcomes),
          allowed(a.change, changes),
        ],
      );
      if (tables.length)
        tables[tables.length - 1]!.rowFilters = list(outer.rows)
          .slice(0, 200)
          .map((v) => {
            const change = record(v).change;
            return change === "introduced" || change === "new-finding"
              ? "added"
              : change === "resolved"
                ? "removed"
                : change === "changed-expectation"
                  ? "changed"
                  : change === "unknown"
                    ? "unknown"
                    : "stable";
          });
      table(
        t.observed,
        [t.digest, m5.metric, t.from, t.to, t.status],
        list(outer.observationChanges),
        (o) => [
          hash(o.identitySha256),
          allowed(o.metric, ["schema-digest", "data-digest"]),
          hash(o.before),
          hash(o.after),
          allowed(o.change, [
            "stable",
            "changed",
            "added",
            "removed",
            "unknown",
          ]),
        ],
      );
      table(
        t.findings,
        [t.digest, t.source, t.rule, t.status],
        list(outer.findingChanges),
        (f) => [
          hash(f.identitySha256),
          hash(f.sourceSha256),
          allowed(f.rule, [
            "DDL-001",
            "DDL-002",
            "DDL-003",
            "DDL-004",
            "DDL-005",
            "DML-001",
            "DML-002",
            "SQL-UNKNOWN",
          ]),
          allowed(f.change, changes),
        ],
      );
      if (list(outer.findingChanges).length && action === "m5Review") {
        tables[tables.length - 1]!.sourceLinked = true;
        tables[tables.length - 1]!.sourceIndexes = list(outer.findingChanges)
          .slice(0, 200)
          .map((_, i) => (i < maxReviewSources ? i : null));
        tables[tables.length - 1]!.rowFilters = list(outer.findingChanges)
          .slice(0, 200)
          .map((v) =>
            record(v).change === "new-finding"
              ? "added"
              : record(v).change === "resolved"
                ? "removed"
                : record(v).change === "existing"
                  ? "stable"
                  : "unknown",
          );
      }
    } else if (outer.kind === "m5-gate") {
      metrics.push(
        [m5.claimed, allowed(outer.claimedVerdict, m5Outcomes)],
        [t.result, allowed(outer.verdict, m5Outcomes)],
        [
          riskGuidanceCopy[locale].mode,
          allowed(outer.mode, ["strict", "regression-only"]),
        ],
      );
      if (outer.scope !== undefined)
        metrics.push([
          riskGuidanceCopy[locale].scope,
          allowed(outer.scope, ["static-review", "owned-rehearsal"]),
        ]);
      const dossier = record(outer.dossier);
      table(t.release, [t.id, t.status], list(dossier.checks), (v) => [
        allowed(v.id, [
          "source",
          "static-risk",
          "waiver-policy",
          "runtime-draft",
          "docker-suite",
          "statement-runtime",
          "installed-vsix",
          "extension-host",
          "ux-accessibility",
          "coverage",
          "performance",
          "engine-parity",
          "signed-provenance",
          "owner-release-approval",
        ]),
        allowed(v.state, [
          "MATCHED",
          "BLOCKED",
          "INCONSISTENT",
          "NOT_RUN",
          "UNVERIFIED",
        ]),
      ]);
    } else {
      metrics.push(
        [m5.partial, bounded(outer.partial)],
        [t.bytes, bounded(outer.totalBytes)],
      );
      table(
        t.history,
        [t.id, t.engine, t.digest, t.status, t.result],
        list(outer.rows),
        (a) => [
          typeof a.runId === "string" && /^[a-f0-9]{32}$/.test(a.runId)
            ? a.runId
            : "—",
          allowed(a.engine ?? a.family, [
            ...engines,
            "relational",
            "runtime",
            "independent",
            "workspace",
          ]),
          hash(a.digest),
          allowed(a.status, [
            "VALID",
            "CORRUPT",
            "REVIEWED",
            "SELECTION_REQUIRED",
          ]),
          allowed(a.outcome, m5Outcomes),
        ],
      );
    }
    const reasonCodes = [
      "CONFIG_UNKNOWN",
      "FIXTURE_UNKNOWN",
      "SCOPE_UNKNOWN",
      "POLICY_UNKNOWN",
      "TIME_UNKNOWN",
      "SOURCE_UNKNOWN",
      "PLAN_UNKNOWN",
      "PARTIAL_RUN",
      "JOURNAL_UNBOUND",
      "LEGACY_VERSION",
      "STATIC_FINDINGS_OMITTED",
      "OBSERVATIONS_OMITTED",
      "REQUIRED_EVIDENCE_MISSING",
      "BASELINE_REQUIRED",
      "BASELINE_NOT_COMPARABLE",
      "BASELINE_UNAUTHENTICATED",
      "RUN_NOT_CONCLUSIVE",
      "UNAUTHENTICATED_EVIDENCE",
      "STATIC_RISK_REVIEW_REQUIRED",
      "MISSING_BINDING",
      "CLEANUP_UNVERIFIED",
      "STATIC_SCOPE_INCOMPLETE",
      "TERMINAL_EVIDENCE_MISSING",
      "VERSION_UNKNOWN",
      "projectSha256",
      "engine",
      "version",
      "fixtureSha256",
      "scopeSha256",
      "policySha256",
      "adapterVersion",
      "targetKind",
    ];
    table(
      m5.reason,
      [t.status],
      list(r.omissions ?? outer.reasons).map((reason) => ({ reason })),
      (a) => [allowed(a.reason, reasonCodes)],
    );
    return { locale, action, tables, metrics };
  }
  const family =
    record(r.engine).family ??
    r.engine ??
    r.family ??
    p.family ??
    snapshot.family ??
    (r.kind === "live-postgresql-metadata" ? "postgresql" : undefined);
  if (family !== undefined) metrics.push([t.engine, allowed(family, engines)]);
  const version =
    r.version ?? record(r.engine).version ?? p.version ?? snapshot.version;
  if (version !== undefined)
    metrics.push([
      t.version,
      typeof version === "string" && /^\d{1,2}(\.\d{1,3}){0,2}$/.test(version)
        ? version
        : "—",
    ]);
  if (r.result !== undefined || r.verdict !== undefined)
    metrics.push([t.result, allowed(r.result ?? r.verdict, outcomes)]);
  if (r.cleanup !== undefined)
    metrics.push([t.cleanup, allowed(r.cleanup, outcomes)]);
  for (const [label, key] of [
    [t.bytes, "totalBytes"],
    [t.statements, "totalStatements"],
    [t.records, "records"],
    [t.observed, "observed"],
    [t.failed, "failed"],
    [t.unknown, "unknown"],
    [t.pending, "pending"],
    [t.terminal, "terminal"],
    [t.backup, "backupVerified"],
    [t.catalog, "tables"],
    [t.statements, "statements"],
    [t.migrations, "files"],
    [t.count, "objects"],
  ] as const)
    metric(label, r[key]);
  for (const key of [
    "planSha256",
    "normalizedSha256",
    "chainSha256",
    "configSha256",
    "sourceSha256",
    "beforeSha256",
    "afterSha256",
  ] as const) {
    if ((r[key] ?? outer[key]) !== undefined)
      metrics.push([t.digest + " (" + key + ")", hash(r[key] ?? outer[key])]);
  }
  metrics.push([t.release, "INCONCLUSIVE"]);
  const migrations = list(r.migrations ?? r.files);
  table(
    t.migrations,
    [t.ordinal, t.source, t.digest, t.status],
    migrations,
    (m) => [
      bounded(m.ordinal),
      path(m.name),
      hash(m.sha256),
      allowed(record(m.inspection).status ?? m.status, [
        "partial",
        "unsupported",
        "malformed",
      ]),
    ],
  );
  const findings: Record<string, unknown>[] = [];
  let truncated = false;
  for (const m of migrations.slice(0, 500)) {
    for (const f of list(record(m).findings)) {
      if (findings.length >= 201) {
        truncated = true;
        break;
      }
      findings.push({ ...record(f), sourceName: record(m).name });
    }
    if (truncated) break;
  }
  table(
    t.findings,
    [
      t.source,
      t.rule,
      t.severity,
      t.line,
      t.column,
      riskGuidanceCopy[locale].scope,
    ],
    findings,
    (f) => [
      path(f.sourceName),
      typeof f.id === "string" && /^[A-Z0-9-]{1,40}$/.test(f.id) ? f.id : "—",
      allowed(f.severity, riskLevels),
      bounded(f.line),
      bounded(f.column),
      allowed(f.scope, [
        "schema-object",
        "rows-unfiltered",
        "rows-filtered",
        "transaction-boundary",
        "unknown",
      ]),
    ],
  );
  if (findings.length) {
    const findingsTable = tables[tables.length - 1]!;
    findingsTable.sourceLinked = true;
    findingsTable.rowFilters = findings
      .slice(0, 200)
      .map((f) => allowed(f.severity, riskLevels));
  }
  const guidance = riskGuidanceCopy[locale];
  const descriptors = [
    ...new Map(
      findings
        .map(riskDescriptor)
        .filter((descriptor) => descriptor !== null)
        .map((descriptor) => [JSON.stringify(descriptor), descriptor] as const),
    ).values(),
  ];
  table(
    guidance.ruleDetails,
    [t.rule, guidance.ruleVersion, guidance.rationale, guidance.confidence],
    descriptors,
    (x) => [
      safeId(x.id),
      allowed(
        x.ruleVersion,
        descriptors.map((d) => d.ruleVersion),
      ),
      allowed(
        x.rationale,
        descriptors.map((d) => d.rationale),
      ),
      allowed(x.confidence, [
        "explicit-syntax",
        "context-dependent",
        "unknown-grammar",
      ]),
    ],
  );
  const rules = [...new Set(findings.map((f) => f.id))].filter(
    (id) => riskGuidance(id).length > 0,
  );
  table(
    guidance.heading,
    [t.rule, guidance.preconditions, guidance.alternatives],
    rules.map((id) => ({ id })),
    (x) => [
      safeId(x.id),
      riskGuidance(x.id)
        .map((check) => guidance[check])
        .join("; "),
      riskAlternatives(x.id)
        .map((check) => guidance[check])
        .join("; "),
    ],
  );
  const gate = record(outer.staticGate);
  if (gate.kind === "static-policy-gate") {
    metrics.push([
      guidance.gate,
      allowed(gate.policyVerdict ?? gate.verdict, [
        "PASS",
        "FAIL",
        "INCONCLUSIVE",
      ]),
    ]);
    metrics.push([
      guidance.mode,
      allowed(gate.mode, ["strict", "regression-only"]),
    ]);
    metric(guidance.blocking, gate.blocking);
    metric(guidance.existing, gate.existing);
    metric(guidance.introduced, gate.introduced);
    metric(guidance.waived, gate.waived);
    metric(guidance.revoked, gate.revokedWaivers);
    metric(guidance.comparable, gate.comparable);
    if (gate.sourceSetSha256 !== undefined)
      metrics.push([guidance.sourceSet, hash(gate.sourceSetSha256)]);
    if (gate.policySha256 !== undefined)
      metrics.push([guidance.policyDigest, hash(gate.policySha256)]);
    if (
      typeof gate.evaluatedAt === "string" &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(gate.evaluatedAt)
    )
      metrics.push([guidance.evaluatedAt, gate.evaluatedAt]);
    table(
      guidance.reasons,
      [t.rule],
      list(gate.reasons).map((reason) => ({ reason })),
      (x) => [
        allowed(x.reason, [
          "INCOMPLETE_ANALYSIS",
          "AMBIGUOUS_FINDINGS",
          "BASELINE_NOT_COMPARABLE",
          "BLOCKING_FINDINGS",
          "WAIVER_NO_LONGER_ACTIVE",
        ]),
      ],
    );
  }
  const integrated = record(gate.integrated);
  if (integrated.kind === "integrated-static-review") {
    metrics.push([
      guidance.integratedReview,
      allowed(gate.verdict, ["FAIL", "INCONCLUSIVE"]),
    ]);
    metrics.push([
      guidance.policyVerdict,
      allowed(gate.policyVerdict, ["PASS", "FAIL", "INCONCLUSIVE"]),
    ]);
    metric(guidance.ledgerIssues, integrated.ledgerIssues);
    metric(guidance.driftChanges, integrated.changes);
    metric(guidance.unknownChanges, integrated.unknownChanges);
    metric(guidance.fingerprintBound, integrated.fingerprintBound);
    metric(guidance.catalogUnresolved, integrated.catalogUnresolved);
    metric(guidance.catalogCycles, integrated.catalogCycles);
    const ledgerCounts = record(integrated.ledgerCounts);
    const ledgerCodes = [
      "DUPLICATE_LOCAL",
      "DUPLICATE_LEDGER",
      "CHECKSUM_CHANGED",
      "MISSING_LOCAL",
      "NOT_LISTED_AS_APPLIED",
      "REORDERED",
      "DUPLICATE",
      "NOT_APPLIED",
      "NOT_LISTED",
      "CHECKSUM_UNCOMPARABLE",
      "FAILED",
      "UNKNOWN_STATE",
      "RANK_GAPS",
      "LOCAL_GAPS",
      "LEDGER_GAPS",
      "DIRTY",
      "UNINITIALIZED",
      "UNKNOWN_CURRENT",
      "UNKNOWN_HEADS",
      "MULTIPLE_HEADS",
      "NO_HEADS",
      "UNKNOWN_VERSIONS",
      "REVERTED",
      "BASELINE_NOT_OBSERVED",
    ];
    table(
      guidance.ledgerIssues,
      [t.rule, t.count],
      ledgerCodes
        .filter((code) => Object.hasOwn(ledgerCounts, code))
        .map((code) => ({ code, count: ledgerCounts[code] })),
      (x) => [allowed(x.code, ledgerCodes), bounded(x.count)],
    );
    const ledgerDetails = record(integrated.ledgerDetails);
    table(
      guidance.ledgerIssues,
      [t.rule, t.ordinal],
      list(ledgerDetails.findings),
      (x) => [allowed(x.code, ledgerCodes), bounded(x.ordinal)],
    );
    for (const [code, values] of [
      ["RANK_GAPS", ledgerDetails.rankGaps],
      ["LOCAL_GAPS", ledgerDetails.localGaps],
      ["LEDGER_GAPS", ledgerDetails.ledgerGaps],
    ] as const)
      table(
        guidance.ledgerIssues,
        [t.rule, t.from, t.to],
        list(values),
        (x) => [code, bounded(x.after), bounded(x.before)],
      );
    const nativeRows = [
      ...list(ledgerDetails.matchedHeads).map((ordinal) => ({
        code: "HEAD",
        ordinal,
      })),
      ...list(ledgerDetails.appliedOrdinals).map((ordinal) => ({
        code: "APPLIED",
        ordinal,
      })),
      ...list(ledgerDetails.revertedOrdinals).map((ordinal) => ({
        code: "REVERTED",
        ordinal,
      })),
      ...list(ledgerDetails.unlistedOrdinals).map((ordinal) => ({
        code: "NOT_LISTED",
        ordinal,
      })),
      ...(typeof ledgerDetails.currentOrdinal === "number"
        ? [
            {
              code: ledgerDetails.dirty === true ? "DIRTY" : "CURRENT",
              ordinal: ledgerDetails.currentOrdinal,
            },
          ]
        : []),
    ];
    table(guidance.ledgerIssues, [t.status, t.ordinal], nativeRows, (x) => [
      allowed(x.code, [
        "HEAD",
        "APPLIED",
        "REVERTED",
        "NOT_LISTED",
        "DIRTY",
        "CURRENT",
      ]),
      bounded(x.ordinal),
    ]);
    for (const key of ["ledgerSha256", "beforeSha256", "afterSha256"])
      metrics.push([t.digest + " (" + key + ")", hash(integrated[key])]);
    table(
      guidance.integratedReasons,
      [t.rule],
      list(integrated.reasons).map((reason) => ({ reason })),
      (x) => [
        allowed(x.reason, [
          "LEDGER_REVIEW_REQUIRED",
          "CATALOG_NOT_COMPARABLE",
          "DRIFT_REVIEW_REQUIRED",
          "CATALOG_DEPENDENCIES_UNRESOLVED",
          "DECLARED_METADATA_ONLY",
        ]),
      ],
    );
  }
  const waiverReview = record(
    outer.policy ?? (r.kind === "risk-waiver-review" ? r : null),
  );
  if (waiverReview.kind === "risk-waiver-review") {
    table(
      guidance.waiverDecisions,
      [t.ordinal, t.status],
      list(waiverReview.decisions),
      (w) => [
        bounded(w.ordinal),
        allowed(w.status, [
          "active",
          "expired",
          "not-matched",
          "forbidden",
          "invalid",
          "ambiguous",
        ]),
      ],
    );
  }
  const dependencyReview = record(r.dependencyAssessment ?? r.dependencies);
  const dependencyRows = list(dependencyReview.edges);
  table(
    t.dependencies,
    [t.from, t.to, t.kind, t.source],
    dependencyRows,
    (d) => [
      bounded(d.from),
      bounded(d.to),
      allowed(d.kind ?? d.status, [
        "resolved",
        "forward",
        "out-of-order",
        "missing",
        "ambiguous",
      ]),
      allowed(d.origin ?? (d.statement !== undefined ? "sql" : "declared"), [
        "sql",
        "declared",
      ]),
    ],
  );
  if (dependencyRows.length && migrations.length) {
    const target = tables[tables.length - 1]!;
    target.sourceLinked = true;
    target.sourceIndexes = dependencyRows
      .slice(0, 200)
      .map((_, i) => dependencySourceIndex(Math.min(findings.length, 200), i));
  }
  const runs = list(r.runs);
  const hc = historyCopy[locale];
  table(
    t.history,
    [t.id, t.engine, hc.state, hc.outcome, t.evidence, t.residual],
    runs,
    (x) => [
      typeof (x.id ?? x.runId) === "string" &&
      /^[a-f0-9]{32}$/.test(String(x.id ?? x.runId))
        ? String(x.id ?? x.runId)
        : "—",
      allowed(
        x.engine ?? (action === "runtimeHistory" ? "postgresql" : undefined),
        engines,
      ),
      x.lifecycle === "COMPLETED"
        ? hc.completed
        : x.lifecycle === "INTERRUPTED"
          ? hc.interrupted
          : x.lifecycle === "CLEANUP_PENDING"
            ? hc.cleanupPending
            : x.lifecycle === "UNKNOWN"
              ? hc.unknown
              : allowed(
                  x.status ??
                    (x.terminal === true
                      ? "TERMINAL"
                      : x.pending === true
                        ? "INTERRUPTED"
                        : "UNKNOWN"),
                  ["TERMINAL", "INTERRUPTED", "CORRUPT", "UNKNOWN"],
                ),
      allowed(x.result ?? x.claimedResult, outcomes),
      bounded(x.evidence),
      bounded(x.residual),
    ],
  );
  if (
    runs.length &&
    (action === "relationalHistory" || action === "runtimeHistory")
  )
    tables[tables.length - 1]!.historyLinked = true;
  table(
    t.stages,
    [t.stage, t.result, t.elapsed, t.rollback],
    list(r.stages),
    (x) => [
      allowed(x.stage, stages),
      allowed(x.result, outcomes),
      bounded(x.elapsedMs),
      bounded(x.rollbackVerified),
    ],
  );
  const checks = list(r.stages)
    .slice(0, 8)
    .flatMap((stage) =>
      list(record(stage).checks)
        .slice(0, 200)
        .map((check) => ({ stage: record(stage).stage, ...record(check) })),
    );
  table(t.checks, [t.stage, t.id, t.result, t.count], checks, (x) => [
    allowed(x.stage, stages),
    typeof x.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(x.id) ? x.id : "—",
    allowed(x.result, outcomes),
    signed(x.actual),
  ]);
  table(
    t.catalog,
    [t.object, t.digest, t.dependencies, t.count],
    list(snapshot.objects),
    (x) => [
      hash(x.key),
      hash(x.digest),
      list(x.dependencies).length,
      list(x.components).length,
    ],
  );
  if (typeof r.comparable === "boolean")
    metric(messages(locale).comparable, r.comparable);
  const driftKind = (x: Record<string, unknown>) =>
    x.kind === "unknown" || x.certainty === "unknown"
      ? x.difference === "only-before" || x.kind === "removed"
        ? messages(locale).onlyBefore
        : x.difference === "only-after" || x.kind === "added"
          ? messages(locale).onlyAfter
          : t.unknown
      : allowed(x.kind, ["added", "removed", "changed"]);
  const integratedSources = list(integrated.driftSources);
  const driftSources = (
    integratedSources.length ? integratedSources : list(r.driftSources)
  ).slice(0, 2);
  table(t.driftSources, [t.kind, t.digest, t.bytes], driftSources, (x) => [
    x.role === "before"
      ? t.previousSnapshot
      : x.role === "after"
        ? t.currentSnapshot
        : "—",
    hash(x.sha256),
    bounded(x.bytes),
  ]);
  if (driftSources.length) {
    const target = tables[tables.length - 1]!;
    target.sourceLinked = true;
    if (integratedSources.length)
      target.sourceIndexes = driftSources.map((source) => {
        const index = record(source).sourceIndex;
        return typeof index === "number" &&
          Number.isSafeInteger(index) &&
          index >= 0 &&
          index < maxReviewSources
          ? index
          : null;
      });
  }
  const integratedDrift = record(integrated.drift);
  const driftRows = list(integratedDrift.changes ?? r.changes),
    componentRows = list(
      integratedDrift.componentChanges ?? r.componentChanges,
    );
  const driftFilter = (x: unknown) => {
    const item = record(x);
    return item.certainty === "unknown" || item.kind === "unknown"
      ? "unknown"
      : allowed(item.kind, ["added", "removed", "changed"]);
  };
  const priority = (x: unknown) =>
    allowed(record(x).priority, ["high", "medium", "low"]);
  const bindDriftFilters = (rows: unknown[]) => {
    if (!rows.length) return;
    const target = tables[tables.length - 1]!;
    target.rowFilters = rows.slice(0, 200).map(driftFilter);
    target.rowPriorities = rows.slice(0, 200).map(priority);
  };
  table(t.drift, [t.object, t.kind, t.reviewPriority], driftRows, (x) => [
    hash(x.key),
    driftKind(x),
    priority(x),
  ]);
  bindDriftFilters(driftRows);
  table(
    t.components,
    [
      t.object,
      t.id,
      t.component,
      t.kind,
      guidance.typeTransition,
      guidance.changedFields,
      t.reviewPriority,
    ],
    componentRows,
    (x) => [
      hash(x.object),
      hash(x.key),
      allowed(x.component, [
        "table",
        "column",
        "constraint",
        "index",
        "foreign-key",
        "rule",
        "definition",
      ]),
      driftKind(x),
      allowed(x.typeTransition, [
        "narrowing",
        "widening",
        "mixed",
        "equivalent",
        "conversion-unknown",
      ]),
      list(x.fields)
        .slice(0, 32)
        .map((field) =>
          allowed(field, [
            "ordinal",
            "type",
            "nullable",
            "defaultPresent",
            "defaultSha256",
            "collation",
            "identity",
            "generated",
            "kind",
            "columns",
            "validated",
            "references",
            "deferrable",
            "initiallyDeferred",
            "unique",
            "valid",
            "method",
            "order",
            "ready",
            "live",
            "nullsNotDistinct",
            "nullOrder",
            "digest",
            "flags",
            "typeShape",
          ]),
        )
        .filter((field) => field !== "—")
        .join(", ") || "—",
      priority(x),
    ],
  );
  bindDriftFilters(componentRows);
  const caps = record(p.capabilities ?? r.capabilities);
  const known = [
    "metadataOnly",
    "catalog",
    "execution",
    "journal",
    "backupRestore",
    "cancellation",
    "recovery",
    "sqlInspection",
    "ledger",
    "drift",
    "typedSyntheticCompiler",
    "transactionalDdl",
    "implicitCommitDdl",
    "transactionalDml",
    "truncate",
    "concurrentIndex",
    "sqlModes",
    "charsetCollation",
    "foreignKeys",
    "wal",
    "tableRebuild",
    "attach",
    "alterType",
    "alterNullability",
    "returning",
    "sequences",
    "systemVersioning",
  ];
  table(
    t.capabilities,
    [t.kind, t.support],
    known
      .filter((k) => Object.hasOwn(caps, k))
      .map((k) => ({ key: k, support: record(caps[k]).support })),
    (x) => [
      allowed(x.key, known),
      allowed(x.support, ["supported", "partial", "unknown", "unsupported"]),
    ],
  );
  const extra = extraCopy[locale];
  const detail = detailCopy[locale];
  const riskCounts = Object.fromEntries(
    riskLevels.map((level) => [level, 0]),
  ) as Record<(typeof riskLevels)[number], number>;
  let unknownRisk = 0;
  for (const migration of migrations.slice(0, 500))
    for (const raw of list(record(migration).findings).slice(0, 20000)) {
      const severity = riskLevels.find((x) => x === record(raw).severity);
      if (severity) riskCounts[severity]++;
      else unknownRisk++;
    }
  if (migrations.length) {
    for (const level of riskLevels)
      metrics.push([extra[level], riskCounts[level]]);
    if (unknownRisk) metric(t.unknown, unknownRisk);
  }
  table(
    extra.catalogIssues,
    [t.from, t.to, t.status],
    list(snapshot.dependencyIssues ?? r.dependencyIssues),
    (x) => [
      hash(x.from),
      hash(x.to),
      allowed(x.status, [
        "missing-table",
        "missing-column",
        "unvalidated-target",
      ]),
    ],
  );
  table(
    extra.catalogComponents,
    [t.object, t.component, t.digest],
    list(snapshot.objects)
      .slice(0, 200)
      .flatMap((o) =>
        list(record(o).components)
          .slice(0, 200)
          .map((c) => ({ object: record(o).key, ...record(c) })),
      ),
    (x) => [
      hash(x.object),
      allowed(x.kind, [
        "table",
        "column",
        "constraint",
        "index",
        "foreign-key",
        "rule",
        "definition",
      ]),
      hash(x.digest),
    ],
  );
  metric(extra.cycleGroups, r.cycleGroups);
  metric(t.unknown, r.unresolved);
  for (const [label, items] of [
    [extra.dependencyUnknown, dependencyReview.unknownOrdinals],
    [extra.dependencyDuplicate, dependencyReview.duplicateOrdinals],
  ] as const) {
    table(
      label,
      [t.ordinal],
      list(items).map((ordinal) => ({ ordinal })),
      (x) => [bounded(x.ordinal)],
    );
  }
  if (Object.hasOwn(dependencyReview, "order")) {
    metric(
      extra.dependencyOrderAvailable,
      Array.isArray(dependencyReview.order),
    );
    table(
      extra.dependencyOrder,
      [t.ordinal, t.id],
      list(dependencyReview.order).map((ordinal, index) => ({
        ordinal,
        index: index + 1,
      })),
      (x) => [bounded(x.index), bounded(x.ordinal)],
    );
  }

  const planRows = ["setup", "up", "down", "forward"].flatMap((stage) =>
    list(r[stage])
      .slice(0, 200)
      .map((step, index) => ({
        stage,
        index: index + 1,
        durability: record(step).durability,
      })),
  );
  table(extra.plan, [t.stage, t.ordinal, extra.durability], planRows, (x) => [
    allowed(x.stage, stages),
    bounded(x.index),
    allowed(x.durability, ["transactional", "implicit-commit"]),
  ]);
  const plannedChecks = ["beforeChecks", "afterChecks"].flatMap((phase) =>
    list(r[phase])
      .slice(0, 200)
      .map((check) => ({ phase, ...record(check) })),
  );
  table(
    extra.checks,
    [extra.phase, t.ordinal, extra.expected],
    plannedChecks.map((check, index) => ({ ...check, index: index + 1 })),
    (x) => [
      allowed(x.phase, ["beforeChecks", "afterChecks"]),
      bounded(x.index),
      signed(x.expected),
    ],
  );
  const comparison = list(r.stages).filter((x) =>
    Object.hasOwn(record(x), "comparable"),
  );
  table(
    extra.comparison,
    [
      t.stage,
      extra.comparable,
      extra.schemaEqual,
      extra.dataEqual,
      extra.left,
      extra.right,
    ],
    comparison,
    (x) => [
      allowed(x.stage, stages),
      bounded(x.comparable),
      bounded(x.schemaEqual),
      bounded(x.dataEqual),
      allowed(x.leftResult, outcomes),
      allowed(x.rightResult, outcomes),
    ],
  );
  table(
    extra.ledger,
    [t.rule, t.digest],
    list(r.findings).filter((x) => Object.hasOwn(record(x), "migrationSha256")),
    (x) => [
      allowed(x.code, [
        "DUPLICATE_LOCAL",
        "DUPLICATE_LEDGER",
        "CHECKSUM_CHANGED",
        "MISSING_LOCAL",
        "NOT_LISTED_AS_APPLIED",
        "REORDERED",
      ]),
      hash(x.migrationSha256),
    ],
  );
  const workspace = record(r.workspaceResult);
  for (const [label, key] of [
    [extra.partial, "partialEffects"],
    [extra.comparable, "comparable"],
    [extra.complete, "complete"],
  ] as const)
    metric(label, r[key]);
  if (Object.keys(workspace).length) {
    metric(t.rollback, workspace.rollbackVerified);
    metrics.push([extra.workspace, allowed(workspace.result, outcomes)]);
  }
  const standaloneChecks = list(r.checks);
  table(
    detail.assertions,
    [t.id, t.kind, extra.expected, detail.observed, t.result],
    standaloneChecks.filter((x) => Object.hasOwn(record(x), "result")),
    (x) => [
      safeId(x.id),
      allowed(x.kind, [
        "row-count-unchanged",
        "null-count",
        "empty-count",
        "backfill-complete",
        "duplicate-count",
        "foreign-key-violations",
        "range-violations",
        "aggregate-unchanged",
        "identity-preserved",
        "selected-values-unchanged",
        "status-transition",
      ]),
      signed(x.expected),
      signed(x.observed),
      allowed(x.result, outcomes),
    ],
  );
  table(
    extra.comparison,
    [t.id, extra.left, extra.right, t.status],
    standaloneChecks.filter((x) => Object.hasOwn(record(x), "change")),
    (x) => [
      safeId(x.id),
      allowed(x.before, [...outcomes, "NOT_RUN"]),
      allowed(x.after, [...outcomes, "NOT_RUN"]),
      allowed(x.change, ["UNKNOWN", "UNCHANGED", "REGRESSION", "RESOLVED"]),
    ],
  );
  table(
    detail.baseline,
    [t.ordinal, t.status, detail.beforeFindings, detail.afterFindings],
    list(r.sources),
    (x) => [
      bounded(x.ordinal),
      allowed(x.status, [
        "unchanged",
        "added",
        "removed",
        "modified",
        "ambiguous",
        "conflicting",
      ]),
      bounded(x.beforeFindings),
      bounded(x.afterFindings),
    ],
  );
  const counts = record(r.counts),
    ledgerCodes = [
      "DUPLICATE_LOCAL",
      "DUPLICATE_LEDGER",
      "CHECKSUM_CHANGED",
      "MISSING_LOCAL",
      "NOT_LISTED_AS_APPLIED",
      "REORDERED",
    ];
  table(
    extra.ledger,
    [t.rule, t.count],
    ledgerCodes
      .filter((code) => Object.hasOwn(counts, code))
      .map((code) => ({ code, count: counts[code] })),
    (x) => [allowed(x.code, ledgerCodes), bounded(x.count)],
  );
  const frameworkLedger = record(
    r.ledger ??
      (r.kind === "native-state-review" || r.kind === "framework-ledger-review"
        ? r
        : undefined),
  );
  if (frameworkLedger.kind === "framework-ledger-review") {
    metric(detail.ledgerMatched, frameworkLedger.matched);
    metric(detail.completeHistory, frameworkLedger.completeHistory);
    if (frameworkLedger.coverage !== undefined)
      metrics.push([
        detail.ledgerCoverage,
        allowed(frameworkLedger.coverage, [
          "legacy-unverified",
          "partial",
          "declared-complete",
        ]),
      ]);
    table(
      detail.rankGaps,
      [t.from, t.to],
      list(frameworkLedger.rankGaps),
      (x) => [bounded(x.after), bounded(x.before)],
    );
    metric(t.failed, record(frameworkLedger.counts).FAILED);
    metric(t.unknown, record(frameworkLedger.counts).UNKNOWN_STATE);
  }
  if (frameworkLedger.kind === "native-state-review") {
    metric(detail.completeHistory, frameworkLedger.completeHistory);
    metric(detail.uninitialized, frameworkLedger.uninitialized);
    metric(detail.baselineObserved, frameworkLedger.baselineObserved);
    metric(t.observed, frameworkLedger.observedRows);
    table(
      detail.rankGaps,
      [t.from, t.to],
      list(frameworkLedger.rankGaps),
      (x) => [bounded(x.after), bounded(x.before)],
    );
    metric(t.unknown, frameworkLedger.unknownVersions);
    for (const [label, ordinals] of [
      [detail.appliedOrdinals, frameworkLedger.appliedOrdinals],
      [detail.revertedOrdinals, frameworkLedger.revertedOrdinals],
      [detail.unlistedOrdinals, frameworkLedger.unlistedOrdinals],
    ] as const)
      table(
        label,
        [t.ordinal],
        list(ordinals).map((ordinal) => ({ ordinal })),
        (x) => [bounded(x.ordinal)],
      );
    metric(detail.dirty, frameworkLedger.dirty);
    metric(detail.matchedCurrent, frameworkLedger.matchedCurrent);
    metric(detail.currentOrdinal, frameworkLedger.currentOrdinal);
    metric(detail.unknownHeads, frameworkLedger.unknownHeads);
    const headCopy = {
      en: [
        "Declared heads",
        "Unobserved expected heads",
        "Redundant observed heads",
        "Declared ancestors",
        "Head alignment",
      ],
      "es-AR": [
        "Cabezas declaradas",
        "Cabezas esperadas no observadas",
        "Cabezas observadas redundantes",
        "Ancestros declarados",
        "Correspondencia de cabezas",
      ],
      "pt-BR": [
        "Pontas declaradas",
        "Pontas esperadas não observadas",
        "Pontas observadas redundantes",
        "Ancestrais declarados",
        "Correspondência de pontas",
      ],
    }[locale];
    if (frameworkLedger.headAlignment !== undefined)
      metrics.push([
        headCopy[4]!,
        allowed(frameworkLedger.headAlignment, [
          "unknown",
          "inconsistent",
          "aligned",
          "different",
        ]),
      ]);
    for (const [index, ordinals] of [
      [0, frameworkLedger.expectedHeads],
      [1, frameworkLedger.unobservedExpectedHeads],
      [2, frameworkLedger.redundantHeads],
      [3, frameworkLedger.declaredAncestors],
    ] as const)
      table(
        headCopy[index]!,
        [t.ordinal],
        list(ordinals).map((ordinal) => ({ ordinal })),
        (x) => [bounded(x.ordinal)],
      );
    table(
      detail.matchedHeads,
      [t.ordinal],
      list(frameworkLedger.matchedHeads).map((ordinal) => ({ ordinal })),
      (x) => [bounded(x.ordinal)],
    );
  }
  table(
    extra.ledger,
    [t.ordinal, t.rule],
    list(frameworkLedger.findings),
    (x) => [
      bounded(x.ordinal),
      allowed(x.code, [
        "DUPLICATE",
        "MISSING_LOCAL",
        "NOT_APPLIED",
        "NOT_LISTED",
        "CHECKSUM_CHANGED",
        "CHECKSUM_UNCOMPARABLE",
        "FAILED",
        "UNKNOWN_STATE",
        "REORDERED",
      ]),
    ],
  );
  if (r.simulationResult !== undefined)
    metrics.push([detail.simulation, allowed(r.simulationResult, outcomes)]);
  if (r.executionStatus !== undefined)
    metrics.push([
      detail.execution,
      allowed(r.executionStatus, [...outcomes, "NOT_RUN"]),
    ]);
  if (r.recoveryStatus !== undefined)
    metrics.push([
      detail.recovery,
      allowed(r.recoveryStatus, ["NOT_RUN", "COMPLETED", "FAILED", "BLOCKED"]),
    ]);
  const snapshots = record(r.snapshots),
    measures = [
      "customers",
      "orders",
      "duplicateOrders",
      "duplicateCustomers",
      "orphans",
      "remainingReferences",
      "invalidAmounts",
      "amountCents",
    ] as const;
  table(
    detail.snapshots,
    [t.stage, ...measures],
    ["before", "afterMigration", "afterRecovery"]
      .filter((phase) => Object.hasOwn(snapshots, phase))
      .map((phase) => ({ phase, ...record(snapshots[phase]) })),
    (x) => [
      allowed(x.phase, ["before", "afterMigration", "afterRecovery"]),
      ...measures.map((k) => signed(x[k])),
    ],
  );
  const runtime = runtimeProductDetails(locale, value);
  const catalogGraphs = (["before", "after"] as const).flatMap((role) => {
    const graph = dependencyView(record(integrated.catalogs)[role]);
    return graph?.kind === "catalog" ? [{ role, graph }] : [];
  });
  return {
    locale,
    action,
    tables: [...tables, ...runtime.tables],
    metrics: [...metrics, ...runtime.metrics],
    graph: dependencyView(value),
    ...(catalogGraphs.length ? { catalogGraphs } : {}),
  };
}

const extraCopy = {
  en: {
    critical: "Critical risks",
    high: "High risks",
    medium: "Medium risks",
    low: "Low risks",
    info: "Informational findings",
    catalogIssues: "Unresolved catalog references",
    catalogComponents: "Catalog components",
    cycleGroups: "Dependency cycle groups",
    dependencyUnknown: "Migrations with unknown dependencies",
    dependencyDuplicate: "Ambiguous migration ordinals",
    dependencyOrderAvailable: "Static dependency order available",
    dependencyOrder: "Static dependency order (not execution permission)",
    plan: "Planned operations",
    durability: "Durability",
    checks: "Planned invariant checks",
    phase: "Phase",
    expected: "Expected",
    comparison: "Run comparison",
    comparable: "Comparable",
    schemaEqual: "Schema equal",
    dataEqual: "Data equal",
    left: "Previous",
    right: "Current",
    ledger: "Ledger findings",
    partial: "Partial effects",
    complete: "Complete",
    workspace: "Workspace result",
  },
  "es-AR": {
    critical: "Riesgos críticos",
    high: "Riesgos altos",
    medium: "Riesgos medios",
    low: "Riesgos bajos",
    info: "Hallazgos informativos",
    catalogIssues: "Referencias de catálogo no resueltas",
    catalogComponents: "Componentes del catálogo",
    cycleGroups: "Grupos de ciclos de dependencias",
    dependencyUnknown: "Migraciones con dependencias desconocidas",
    dependencyDuplicate: "Ordinales de migración ambiguos",
    dependencyOrderAvailable: "Orden estático de dependencias disponible",
    dependencyOrder: "Orden estático (no autoriza ejecución)",
    plan: "Operaciones planificadas",
    durability: "Durabilidad",
    checks: "Invariantes planificadas",
    phase: "Fase",
    expected: "Esperado",
    comparison: "Comparación de ejecuciones",
    comparable: "Comparable",
    schemaEqual: "Esquema igual",
    dataEqual: "Datos iguales",
    left: "Anterior",
    right: "Actual",
    ledger: "Hallazgos del registro",
    partial: "Efectos parciales",
    complete: "Completo",
    workspace: "Resultado del proyecto",
  },
  "pt-BR": {
    critical: "Riscos críticos",
    high: "Riscos altos",
    medium: "Riscos médios",
    low: "Riscos baixos",
    info: "Achados informativos",
    catalogIssues: "Referências de catálogo não resolvidas",
    catalogComponents: "Componentes do catálogo",
    cycleGroups: "Grupos de ciclos de dependências",
    dependencyUnknown: "Migrações com dependências desconhecidas",
    dependencyDuplicate: "Ordinais de migração ambíguos",
    dependencyOrderAvailable: "Ordem estática de dependências disponível",
    dependencyOrder: "Ordem estática (não autoriza execução)",
    plan: "Operações planejadas",
    durability: "Durabilidade",
    checks: "Invariantes planejadas",
    phase: "Fase",
    expected: "Esperado",
    comparison: "Comparação de execuções",
    comparable: "Comparável",
    schemaEqual: "Esquema igual",
    dataEqual: "Dados iguais",
    left: "Anterior",
    right: "Atual",
    ledger: "Achados do registro",
    partial: "Efeitos parciais",
    complete: "Completo",
    workspace: "Resultado do projeto",
  },
} as const;
const detailCopy = {
  en: {
    assertions: "Invariant checks",
    observed: "Observed",
    baseline: "Migration baseline differences",
    beforeFindings: "Previous findings",
    afterFindings: "Current findings",
    simulation: "Synthetic simulation result",
    execution: "Database execution status",
    recovery: "Recovery status",
    snapshots: "Synthetic recovery snapshots",
    ledgerMatched: "Checksum matches in declared ledger",
    completeHistory: "Complete ledger history",
    ledgerCoverage: "Declared ledger coverage",
    rankGaps: "Observed rank discontinuities",
    uninitialized: "No current migration version",
    baselineObserved: "Initial ledger row observed",
    appliedOrdinals: "Listed as applied",
    revertedOrdinals: "Listed as reverted",
    unlistedOrdinals: "Not listed (unknown state)",
    dirty: "Dirty migration state",
    matchedCurrent: "Current version matched",
    currentOrdinal: "Current migration ordinal",
    unknownHeads: "Unknown migration heads",
    matchedHeads: "Matched migration heads",
  },
  "es-AR": {
    assertions: "Verificaciones de invariantes",
    observed: "Observado",
    baseline: "Diferencias de línea base de migraciones",
    beforeFindings: "Hallazgos anteriores",
    afterFindings: "Hallazgos actuales",
    simulation: "Resultado de simulación sintética",
    execution: "Estado de ejecución de base de datos",
    recovery: "Estado de recuperación",
    snapshots: "Snapshots sintéticos de recuperación",
    ledgerMatched: "Checksums coincidentes en el registro declarado",
    completeHistory: "Historial completo del registro",
    ledgerCoverage: "Cobertura declarada del registro",
    rankGaps: "Discontinuidades de rango observadas",
    uninitialized: "Sin versión de migración actual",
    baselineObserved: "Fila inicial del registro observada",
    appliedOrdinals: "Registradas como aplicadas",
    revertedOrdinals: "Registradas como revertidas",
    unlistedOrdinals: "No registradas (estado desconocido)",
    dirty: "Estado de migración inconsistente",
    matchedCurrent: "Versión actual identificada",
    currentOrdinal: "Ordinal de migración actual",
    unknownHeads: "Revisiones cabeza desconocidas",
    matchedHeads: "Revisiones cabeza identificadas",
  },
  "pt-BR": {
    assertions: "Verificações de invariantes",
    observed: "Observado",
    baseline: "Diferenças da linha de base de migrações",
    beforeFindings: "Achados anteriores",
    afterFindings: "Achados atuais",
    simulation: "Resultado da simulação sintética",
    execution: "Estado da execução do banco",
    recovery: "Estado da recuperação",
    snapshots: "Snapshots sintéticos de recuperação",
    ledgerMatched: "Checksums correspondentes no registro declarado",
    completeHistory: "Histórico completo do registro",
    ledgerCoverage: "Cobertura declarada do registro",
    rankGaps: "Descontinuidades de posição observadas",
    uninitialized: "Sem versão de migração atual",
    baselineObserved: "Linha inicial do registro observada",
    appliedOrdinals: "Registradas como aplicadas",
    revertedOrdinals: "Registradas como revertidas",
    unlistedOrdinals: "Não registradas (estado desconhecido)",
    dirty: "Estado de migração inconsistente",
    matchedCurrent: "Versão atual identificada",
    currentOrdinal: "Ordinal da migração atual",
    unknownHeads: "Revisões de ponta desconhecidas",
    matchedHeads: "Revisões de ponta identificadas",
  },
} as const;
export function localizeProductResult(
  result: ProductResult,
  locale: Locale,
): ProductResult {
  if (!result.locale || result.locale === locale) return result;
  if (result.action === "configureSource") {
    const from = sourceProfileCopy[result.locale],
      to = sourceProfileCopy[locale];
    return {
      ...result,
      locale,
      metrics: result.metrics.map(([label, value]) => {
        const key = (["digest", "created", "review", "notice"] as const).find(
          (k) => from[k] === label,
        );
        return [key ? to[key] : label, value];
      }),
    };
  }
  if (
    result.action === "manageCredential" ||
    result.action === "removeReviewArchive"
  ) {
    const keys =
      result.action === "manageCredential"
        ? (["existing", "stored", "removed"] as const)
        : (["removed", "preserved"] as const);
    const from =
        result.action === "manageCredential"
          ? credentialCopy[result.locale]
          : controlCopy[result.locale],
      to =
        result.action === "manageCredential"
          ? credentialCopy[locale]
          : controlCopy[locale];
    const lookup = (copy: object, key: string) =>
      (copy as Record<string, string>)[key];
    return {
      ...result,
      locale,
      metrics: result.metrics.map(([label, value]) => {
        const key = keys.find((k) => lookup(from, k) === label);
        return [key ? (lookup(to, key) ?? label) : label, value];
      }),
    };
  }
  const catalogs = [
    tableCopy,
    extraCopy,
    historyCopy,
    detailCopy,
    runtimeDetailCopy,
    riskGuidanceCopy,
    m5Copy,
  ] as const;
  const pairs: readonly (readonly [
    Readonly<Record<string, string>>,
    Readonly<Record<string, string>>,
  ])[] = [
    ...catalogs.map((c) => [c[result.locale!], c[locale]] as const),
    [messages(result.locale), messages(locale)],
  ];
  const translate = (value: string) => {
    for (const [from, to] of pairs)
      for (const key of Object.keys(from)) {
        const original = from[key],
          target = to[key];
        if (!original || !target) continue;
        if (value === original) return target;
        if (value.startsWith(original + " ("))
          return target + value.slice(original.length);
      }
    return value;
  };
  const originLabel = runtimeDetailCopy[result.locale].provenance;
  return {
    ...result,
    locale,
    metrics: result.metrics.map(([label, value]) => [
      translate(label),
      label === originLabel && typeof value === "string"
        ? translate(value)
        : value,
    ]),
    tables: result.tables.map((table) => ({
      ...table,
      title: translate(table.title),
      columns: table.columns.map(translate),
      rows: table.rows.map((row) =>
        table.title === riskGuidanceCopy[result.locale!].heading
          ? [
              row[0]!,
              riskGuidance(row[0])
                .map((check) => riskGuidanceCopy[locale][check])
                .join("; "),
              riskAlternatives(row[0])
                .map((check) => riskGuidanceCopy[locale][check])
                .join("; "),
            ]
          : table.title === tableCopy[result.locale!].drift ||
              table.title === tableCopy[result.locale!].components
            ? row.map((cell) =>
                typeof cell === "string" ? translate(cell) : cell,
              )
            : row,
      ),
    })),
  };
}
