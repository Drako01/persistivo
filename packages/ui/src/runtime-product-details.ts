import { operationFailures } from "../../core/src/operation-failure.js";
import type { Locale } from "./i18n.js";
import type { Cell, ProductTable } from "./product-result.js";
import { runtimePhases } from "../../core/src/runtime-journal.js";
import { independentPhases } from "../../core/src/independent-recovery-contract.js";
const obj = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const num = (value: unknown): Cell =>
  typeof value === "number" && Number.isSafeInteger(value) ? value : "—";
const count = (value: unknown): Cell =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : "—";
const bool = (value: unknown): Cell =>
  typeof value === "boolean" ? value : "—";
const digest = (value: unknown): Cell =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value) ? value : "—";
const choose = (value: unknown, values: readonly string[]): Cell =>
  typeof value === "string" && values.includes(value) ? value : "—";
const outcome = (value: unknown) =>
  choose(value, [
    "PASS",
    "FAIL",
    "BLOCKED",
    "INCONCLUSIVE",
    "UNSUPPORTED",
    "NOT RUN",
    "NOT_RUN",
    "OK",
    "UNKNOWN",
  ]);
const cleanup = (value: unknown) =>
  choose(value, [
    "CLEANED",
    "NOT_REQUIRED",
    "UNKNOWN",
    "PARTIAL",
    "ALREADY_ABSENT",
  ]);
const stage = (value: unknown) =>
  choose(value, ["setup", "up", "down", "forward"]);
const phaseNames = [...runtimePhases, ...independentPhases, "cleanup"] as const;
export const runtimeDetailCopy = {
  en: {
    provenance: "Evidence origin",
    unverified: "Local claims, not independent attestation",
    synthetic: "Synthetic simulation, no database execution",
    declared: "Declared configuration",
    phase: "Checkpoint",
    ordinal: "Ordinal",
    digest: "SHA-256",
    sequence: "Persisted checkpoint sequence",
    lastPhase: "Last checkpoint",
    entries: "Journal entries",
    interrupted: "Interrupted",
    residual: "Possible residual resources",
    claimed: "Claimed runtime outcome",
    origin: "Origin",
    destination: "Destination",
    side: "Side",
    cleanup: "Cleanup status",
    snapshots: "Origin and destination snapshots match",
    archive: "Archive SHA-256",
    plan: "Stage plan and source binding",
    stage: "Stage",
    step: "Statement ordinal",
    source: "Source ordinal",
    compiled: "Compiled statement SHA-256",
    schedule: "Transaction schedule",
    result: "Outcome",
    execution: "Observed statement execution",
    attempted: "Attempted",
    completed: "Completed",
    pending: "Pending",
    failed: "Failed",
    unknown: "Unknown",
    rollback: "Rollback verified",
    partial: "Potential partial effects",
    durable: "Durable boundaries",
    commitUnknown: "Commit uncertain",
    schema: "Schema matched",
    data: "Data matched",
    checks: "Observed invariant comparisons",
    plannedChecks: "Planned invariants (not executed)",
    transfer: "Backup transfer evidence",
    expectedBytes: "Expected bytes",
    observedBytes: "Observed bytes",
    budgetBytes: "Byte limit",
    observedAt: "Observed at (UTC)",
    elapsedMs: "Elapsed (ms)",
    timing: "Measured invariant timing",
    notRun: "NOT RUN",
    expected: "Expected",
    actual: "Observed",
    check: "Check ID",
    locks: "Lock observations",
    samples: "Samples",
    maxLocks: "Maximum locks",
    maxWaiting: "Maximum waiting",
    incomplete: "Observation incomplete",
    journal: "Journal persisted",
    evidence: "Evidence persisted",
    snapshotDrift: "Observed schema drift",
    beforeSchema: "Before schema SHA-256",
    afterSchema: "After schema SHA-256",
    comparable: "Comparable",
    changes: "Changed objects",
    subset: "Supported subset",
    bound: "Evidence bound to plan",
    trace: "Observed statement trace",
    pointer: "Source pointer",
    failures: "Failure classifications",
    effect: "Observed effect",
    unchanged: "Unchanged",
    changed: "Changed",
    unknownEffect: "Unknown",
    partialCleanup: "Partial cleanup",
    snapshotArtifacts: "Snapshot evidence",
    residue: "Unverified residue",
  },
  "es-AR": {
    provenance: "Origen de la evidencia",
    unverified: "Declaraciones locales, sin acreditación independiente",
    synthetic: "Simulación sintética, sin ejecución de base de datos",
    declared: "Configuración declarada",
    phase: "Checkpoint",
    ordinal: "Ordinal",
    digest: "SHA-256",
    sequence: "Secuencia de checkpoints persistidos",
    lastPhase: "Último checkpoint",
    entries: "Entradas del journal",
    interrupted: "Interrumpido",
    residual: "Posibles recursos residuales",
    claimed: "Resultado declarado del runtime",
    origin: "Origen",
    destination: "Destino",
    side: "Lado",
    cleanup: "Estado de limpieza",
    snapshots: "Snapshots de origen y destino coinciden",
    archive: "SHA-256 del backup",
    plan: "Plan por etapa y vínculo de fuente",
    stage: "Etapa",
    step: "Ordinal de sentencia",
    source: "Ordinal de fuente",
    compiled: "SHA-256 de sentencia compilada",
    schedule: "Esquema transaccional",
    result: "Resultado",
    execution: "Ejecución observada de sentencias",
    attempted: "Intentadas",
    completed: "Completadas",
    pending: "Pendientes",
    failed: "Fallidas",
    unknown: "Desconocidas",
    rollback: "Rollback verificado",
    partial: "Posibles efectos parciales",
    durable: "Límites de durabilidad",
    commitUnknown: "Commit incierto",
    schema: "Esquema coincide",
    data: "Datos coinciden",
    checks: "Comparaciones observadas de invariantes",
    plannedChecks: "Invariantes planificadas (no ejecutadas)",
    transfer: "Evidencia de transferencia del backup",
    expectedBytes: "Bytes esperados",
    observedBytes: "Bytes observados",
    budgetBytes: "Límite de bytes",
    observedAt: "Observado (UTC)",
    elapsedMs: "Duración (ms)",
    timing: "Tiempo medido de invariantes",
    notRun: "NO EJECUTADO",
    expected: "Esperado",
    actual: "Observado",
    check: "ID de verificación",
    locks: "Observaciones de locks",
    samples: "Muestras",
    maxLocks: "Máximo de locks",
    maxWaiting: "Máximo en espera",
    incomplete: "Observación incompleta",
    journal: "Journal persistido",
    evidence: "Evidencia persistida",
    snapshotDrift: "Drift de esquema observado",
    beforeSchema: "SHA-256 de esquema anterior",
    afterSchema: "SHA-256 de esquema posterior",
    comparable: "Comparable",
    changes: "Objetos modificados",
    subset: "Subconjunto soportado",
    bound: "Evidencia vinculada al plan",
    trace: "Trazabilidad de sentencias observadas",
    pointer: "Puntero de fuente",
    failures: "Clasificación de fallos",
    effect: "Efecto observado",
    unchanged: "Sin cambios",
    changed: "Con cambios",
    unknownEffect: "Desconocido",
    partialCleanup: "Limpieza parcial",
    snapshotArtifacts: "Evidencia de snapshots",
    residue: "Residuo no verificado",
  },
  "pt-BR": {
    provenance: "Origem da evidência",
    unverified: "Declarações locais, sem atestação independente",
    synthetic: "Simulação sintética, sem execução no banco",
    declared: "Configuração declarada",
    phase: "Checkpoint",
    ordinal: "Ordinal",
    digest: "SHA-256",
    sequence: "Sequência de checkpoints persistidos",
    lastPhase: "Último checkpoint",
    entries: "Entradas do journal",
    interrupted: "Interrompido",
    residual: "Possíveis recursos residuais",
    claimed: "Resultado declarado do runtime",
    origin: "Origem",
    destination: "Destino",
    side: "Lado",
    cleanup: "Estado da limpeza",
    snapshots: "Snapshots de origem e destino coincidem",
    archive: "SHA-256 do backup",
    plan: "Plano por etapa e vínculo da fonte",
    stage: "Etapa",
    step: "Ordinal da instrução",
    source: "Ordinal da fonte",
    compiled: "SHA-256 da instrução compilada",
    schedule: "Esquema transacional",
    result: "Resultado",
    execution: "Execução observada de instruções",
    attempted: "Tentadas",
    completed: "Concluídas",
    pending: "Pendentes",
    failed: "Falhas",
    unknown: "Desconhecidas",
    rollback: "Rollback verificado",
    partial: "Possíveis efeitos parciais",
    durable: "Limites de durabilidade",
    commitUnknown: "Commit incerto",
    schema: "Esquema coincide",
    data: "Dados coincidem",
    checks: "Comparações observadas de invariantes",
    plannedChecks: "Invariantes planejadas (não executadas)",
    transfer: "Evidência de transferência do backup",
    expectedBytes: "Bytes esperados",
    observedBytes: "Bytes observados",
    budgetBytes: "Limite de bytes",
    observedAt: "Observado (UTC)",
    elapsedMs: "Duração (ms)",
    timing: "Tempo medido de invariantes",
    notRun: "NÃO EXECUTADO",
    expected: "Esperado",
    actual: "Observado",
    check: "ID da verificação",
    locks: "Observações de locks",
    samples: "Amostras",
    maxLocks: "Máximo de locks",
    maxWaiting: "Máximo em espera",
    incomplete: "Observação incompleta",
    journal: "Journal persistido",
    evidence: "Evidência persistida",
    snapshotDrift: "Drift de esquema observado",
    beforeSchema: "SHA-256 do esquema anterior",
    afterSchema: "SHA-256 do esquema posterior",
    comparable: "Comparável",
    changes: "Objetos alterados",
    subset: "Subconjunto suportado",
    bound: "Evidência vinculada ao plano",
    trace: "Rastreabilidade das instruções observadas",
    pointer: "Ponteiro da fonte",
    failures: "Classificação de falhas",
    effect: "Efeito observado",
    unchanged: "Sem alterações",
    changed: "Alterado",
    unknownEffect: "Desconhecido",
    partialCleanup: "Limpeza parcial",
    snapshotArtifacts: "Evidência de snapshots",
    residue: "Resíduo não verificado",
  },
} as const;
export function runtimeProductDetails(locale: Locale, input: unknown) {
  const t = runtimeDetailCopy[locale],
    outer = obj(input),
    r = obj(outer.report ?? outer.evidence ?? input);
  const tables: ProductTable[] = [],
    metrics: [string, Cell][] = [];
  const metric = (
    label: string,
    value: unknown,
    format: (v: unknown) => Cell,
  ) => {
    if (value !== undefined && value !== null)
      metrics.push([label, format(value)]);
  };
  const table = (title: string, columns: string[], rows: Cell[][]) => {
    if (rows.length)
      tables.push({
        title,
        columns,
        rows: rows.slice(0, 200),
        truncated: rows.length > 200,
      });
  };
  if (
    r.provenance === "local-unverified" ||
    r.kind === "postgres-runtime-qualification" ||
    r.kind === "independent-recovery-qualification" ||
    r.journalPersisted !== undefined
  )
    metrics.push([t.provenance, t.unverified]);
  else if (r.provenance === "synthetic-in-memory")
    metrics.push([t.provenance, t.synthetic]);
  else if (
    r.provenance === "declared" ||
    r.provenance === "declared-unverified"
  )
    metrics.push([t.provenance, t.declared]);
  metric(t.claimed, r.claimedResult ?? r.terminalResult, outcome);
  metric(t.entries, r.entries ?? r.records, count);
  metric(t.interrupted, r.interrupted, bool);
  metric(t.residual, r.residual, bool);
  metric(t.lastPhase, r.lastPhase, (v) => choose(v, phaseNames));
  metric(t.journal, r.journalPersisted, bool);
  metric(t.evidence, outer.evidencePersisted ?? r.evidencePersisted, bool);
  metric(t.bound, outer.evidenceBound ?? obj(outer.planBinding).bound, bool);
  metric(t.residue, r.residualUnknown, bool);
  if (
    r.kind === "relational-ownership-cleanup" ||
    r.kind === "workspace-ownership-cleanup"
  )
    metric(t.cleanup, r.outcome, (v) =>
      v === "PARTIAL" ? t.partialCleanup : cleanup(v),
    );
  const effects = (v: unknown): Cell =>
    v === "UNCHANGED"
      ? t.unchanged
      : v === "CHANGED"
        ? t.changed
        : t.unknownEffect;
  const failures = obj(r.failures);
  table(
    t.failures,
    [t.result, t.entries],
    operationFailures
      .filter((k) => Object.hasOwn(failures, k))
      .map((k) => [k, count(failures[k])]),
  );
  table(
    t.trace,
    [t.stage, t.pointer, t.source, t.compiled, t.result],
    arr(outer.sourceTrace ?? r.sourceTrace)
      .slice(0, 128)
      .map((raw) => {
        const step = obj(raw),
          ref = obj(step.sourceRef),
          pointer = ref.pointer;
        return [
          stage(step.stage),
          typeof pointer === "string" &&
          /^\/(?:setup|up|down|forward|fixture\/generated)\/[0-9]{1,3}$/.test(
            pointer,
          )
            ? pointer
            : "—",
          digest(ref.sourceSha256),
          digest(step.statementSha256),
          outcome(step.result),
        ];
      }),
  );
  const links = arr(outer.traceSourceLinks);
  const traceTable = tables.at(-1);
  if (
    traceTable?.title === t.trace &&
    links.length === traceTable.rows.length &&
    links.some((x) => x === true)
  ) {
    traceTable.sourceLinked = true;
    traceTable.sourceIndexes = links.map((linked, i) =>
      linked === true ? i : null,
    );
  }
  const code = (v: unknown): Cell =>
    choose(v, [
      "23000",
      "23505",
      "23503",
      "23502",
      "1555",
      "787",
      "1299",
      "1062",
      "1452",
      "1048",
    ]);
  table(
    t.checks,
    [t.compiled, t.expected, t.actual, t.result],
    arr(outer.rejectionProbes ?? r.rejectionProbes).map((raw) => {
      const probe = obj(raw);
      return [
        digest(probe.statementSha256),
        code(probe.expectedEngineCode ?? probe.expectedCode),
        code(probe.observedEngineCode ?? probe.observedCode),
        outcome(probe.result),
      ];
    }),
  );
  table(
    t.cleanup,
    [t.digest, t.completed, t.pending, t.unknown],
    arr(outer.cleanupAttempts ?? r.cleanupAttempts).map((raw) => {
      const attempt = obj(raw);
      return [
        digest(attempt.chainSha256),
        bool(attempt.completed),
        bool(attempt.pending),
        bool(attempt.uncertain),
      ];
    }),
  );
  metric(t.cleanup, outer.cleanupReviewStatus ?? r.cleanupReviewStatus, (v) =>
    choose(v, ["NONE", "BOUND", "UNBOUND", "CORRUPT"]),
  );
  table(
    t.cleanup,
    [t.digest, t.entries, t.unknown],
    arr(r.runs)
      .filter((x) => obj(x).cleanupReviewStatus !== undefined)
      .map((raw) => {
        const row = obj(raw),
          id = row.runId ?? row.id;
        return [
          typeof id === "string" && /^[a-f0-9]{32}$/.test(id) ? id : "—",
          Array.isArray(row.cleanupAttempts) ? row.cleanupAttempts.length : "—",
          choose(row.cleanupReviewStatus, [
            "NONE",
            "BOUND",
            "UNBOUND",
            "CORRUPT",
          ]),
        ];
      }),
  );
  metric(t.archive, r.archiveSha256 ?? obj(r.archive).sha256, digest);
  const origin = obj(r.originSnapshot),
    destination = obj(r.destinationSnapshot);
  if (r.snapshotsMatch !== undefined)
    metric(t.snapshots, r.snapshotsMatch, bool);
  else if (
    typeof origin.sha256 === "string" &&
    typeof destination.sha256 === "string"
  )
    metric(t.snapshots, origin.sha256 === destination.sha256, bool);
  const persisted = arr(r.phases).slice(0, 200);
  table(
    t.sequence,
    [t.ordinal, t.phase],
    persisted.map((p, i) => [i + 1, choose(p, phaseNames)]),
  );
  const cleanupRecord = obj(r.cleanup);
  if (
    Object.keys(cleanupRecord).length ||
    r.originResidual !== undefined ||
    r.destinationResidual !== undefined
  ) {
    table(
      t.cleanup,
      [t.side, t.cleanup, t.residual],
      [
        [t.origin, cleanup(cleanupRecord.origin), bool(r.originResidual)],
        [
          t.destination,
          cleanup(cleanupRecord.destination),
          bool(r.destinationResidual),
        ],
      ],
    );
  }
  const planStages = arr(outer.planStages);
  table(
    t.plan,
    [t.stage, t.step, t.source, t.compiled, t.schedule],
    planStages.flatMap((raw) => {
      const p = obj(raw);
      return arr(p.steps)
        .slice(0, 100)
        .map((rawStep) => {
          const s = obj(rawStep);
          return [
            stage(p.stage),
            count(s.ordinal),
            count(s.sourceOrdinal),
            digest(s.compiledSha256),
            choose(p.transaction, ["atomic", "segmented"]),
          ];
        });
    }),
  );
  const workspace = obj(r.workspaceResult),
    executionStages = [
      ...(Object.keys(workspace).length
        ? [workspace, ...arr(workspace.recovery)]
        : []),
      ...(r.workspaceExecution
        ? [
            {
              stage: "up",
              execution: r.workspaceExecution,
              checks: r.workspaceChecks,
              ownedBefore: r.ownedBefore,
              ownedAfter: r.ownedAfter,
            },
          ]
        : []),
    ];
  table(
    t.execution,
    [
      t.stage,
      t.result,
      t.attempted,
      t.completed,
      t.rollback,
      t.partial,
      t.durable,
      t.commitUnknown,
      t.schema,
      t.data,
    ],
    executionStages.map((raw) => {
      const s = obj(raw),
        e = obj(s.execution);
      return [
        stage(s.stage),
        outcome(s.result ?? e.result),
        count(e.attempted),
        count(e.completed),
        bool(s.rollbackVerified),
        bool(e.potentialPartialEffect),
        count(e.durableBoundaries),
        bool(e.commitUncertain),
        bool(obj(s.after).matched),
        bool(obj(s.data).matched),
      ];
    }),
  );
  table(
    t.snapshotDrift,
    [t.stage, t.beforeSchema, t.afterSchema, t.comparable, t.changes, t.result],
    arr(outer.rehearsalSnapshots)
      .slice(0, 4)
      .map((raw) => {
        const snapshot = obj(raw),
          drift = obj(snapshot.drift);
        return [
          stage(snapshot.stage),
          digest(obj(snapshot.before).schemaSha256),
          digest(obj(snapshot.after).schemaSha256),
          bool(drift.comparable),
          drift.comparable === true ? arr(drift.changes).length : "—",
          snapshot.completeness === "SUPPORTED_SUBSET"
            ? t.subset
            : t.incomplete,
        ];
      }),
  );
  const pgReview = obj(
    r.rehearsalSnapshots ?? obj(outer.review ?? outer.child).rehearsalSnapshots,
  );
  const pgRows: Cell[][] = executionStages
    .filter((raw) => obj(raw).ownedBefore || obj(raw).ownedAfter)
    .map((raw) => {
      const s = obj(raw),
        before = obj(s.ownedBefore),
        after = obj(s.ownedAfter);
      return [
        stage(s.stage),
        digest(before.artifactSha256),
        digest(after.artifactSha256),
        effects(
          s.observedEffect ??
            (before.schemaSha256 && after.schemaSha256
              ? before.schemaSha256 === after.schemaSha256 &&
                before.dataSha256 === after.dataSha256
                ? "UNCHANGED"
                : "CHANGED"
              : "UNKNOWN"),
        ),
        before.complete === true && after.complete === true
          ? t.subset
          : t.incomplete,
      ];
    });
  if (Object.keys(pgReview).length && !pgRows.length)
    pgRows.push([
      "—",
      digest(pgReview.beforeSha256),
      digest(pgReview.afterSha256),
      effects(pgReview.effect),
      pgReview.completeness === "SUPPORTED_SUBSET" ? t.subset : t.incomplete,
    ]);
  table(
    t.snapshotArtifacts,
    [t.stage, t.beforeSchema, t.afterSchema, t.effect, t.result],
    pgRows,
  );
  const observedStages = arr(r.stages).slice(0, 8);
  const checkId = (value: unknown, fallback: number) =>
    typeof value === "string" && /^[a-z][a-z0-9_]{0,63}$/.test(value)
      ? value
      : fallback;
  const preview = obj(outer.plan ?? r.plan);
  const plannedRows: Cell[][] = [];
  const planned = (stageName: unknown, values: unknown) => {
    for (const [i, value] of arr(values).slice(0, 32).entries()) {
      const c = obj(value);
      plannedRows.push([
        stage(stageName),
        checkId(c.id, i + 1),
        num(c.expected),
        t.notRun,
      ]);
    }
  };
  if (outer.executable === false || r.kind === "workspace-plan-review") {
    planned("setup", preview.beforeChecks);
    planned("up", preview.afterChecks);
    planned("up", r.invariants);
    for (const point of arr(obj(preview.m4).checkpoints ?? r.checkpoints).slice(
      0,
      16,
    )) {
      const q = obj(point);
      planned(q.stage ?? "up", q.checks);
    }
  }
  table(t.plannedChecks, [t.stage, t.check, t.expected, t.result], plannedRows);
  const transfer = obj(
    outer.backupTransfer ??
      r.backupTransfer ??
      obj(outer.parentReview).backupTransfer,
  );
  if (Object.keys(transfer).length)
    table(
      t.transfer,
      [
        t.expected,
        t.actual,
        t.expectedBytes,
        t.observedBytes,
        t.budgetBytes,
        t.result,
      ],
      [
        [
          digest(transfer.expectedSha256),
          digest(transfer.observedSha256),
          count(transfer.expectedBytes),
          count(transfer.observedBytes),
          count(transfer.limitBytes),
          outcome(transfer.result),
        ],
      ],
    );
  const trace = arr(outer.checkTrace ?? r.checkTrace ?? r.workspaceChecks);
  const timed = trace.length
    ? trace
    : executionStages.flatMap((raw) =>
        arr(obj(raw).checks ?? obj(obj(raw).invariants).observations).map(
          (check) => ({ ...obj(check), stage: obj(raw).stage }),
        ),
      );
  table(
    t.timing,
    [t.stage, t.check, t.observedAt, t.elapsedMs],
    timed
      .filter(
        (raw) =>
          typeof obj(raw).observedAt === "string" &&
          typeof obj(raw).elapsedMs === "number",
      )
      .map((raw, i) => {
        const c = obj(raw);
        return [
          stage(c.stage),
          checkId(c.id, i + 1),
          typeof c.observedAt === "string" &&
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(c.observedAt)
            ? c.observedAt
            : "—",
          count(c.elapsedMs),
        ];
      }),
  );
  table(
    t.checks,
    [t.stage, t.check, t.expected, t.actual, t.result],
    [
      ...observedStages,
      ...executionStages.filter(
        (raw) =>
          Array.isArray(obj(raw).checks) ||
          Array.isArray(obj(obj(raw).invariants).observations),
      ),
    ].flatMap((raw) => {
      const s = obj(raw);
      return arr(s.checks ?? obj(s.invariants).observations)
        .slice(0, 32)
        .map((rawCheck, i) => {
          const check = obj(rawCheck);
          return [
            stage(s.stage),
            checkId(check.id, i + 1),
            num(check.expected),
            num(check.actual),
            outcome(check.result),
          ];
        });
    }),
  );
  table(
    t.locks,
    [t.stage, t.samples, t.maxLocks, t.maxWaiting, t.incomplete],
    executionStages
      .filter((raw) => Array.isArray(obj(raw).locks))
      .map((raw) => {
        const s = obj(raw),
          locks = arr(s.locks).slice(0, 200).map(obj),
          max = (key: string) =>
            locks.length &&
            locks.every(
              (x) =>
                typeof x[key] === "number" &&
                Number.isSafeInteger(x[key]) &&
                Number(x[key]) >= 0,
            )
              ? Math.max(...locks.map((x) => Number(x[key])))
              : "—";
        return [
          stage(s.stage),
          locks.length,
          max("total"),
          max("waiting"),
          bool(s.lockObservationIncomplete),
        ];
      }),
  );
  for (const [key, label] of [
    ["planned", t.step],
    ["completed", t.completed],
    ["durableBoundaries", t.durable],
  ] as const)
    metric(label, r[key], count);
  for (const [key, label] of [
    ["commitAcknowledged", t.completed],
    ["commitUncertain", t.commitUnknown],
    ["potentialPartialEffect", t.partial],
    ["parentMatched", t.schema],
    ["parentClean", t.cleanup],
  ] as const)
    metric(label, r[key], bool);
  return { metrics, tables };
}
