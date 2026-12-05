import { verifyWorkspaceCompensation } from "./m4-workspace-compensation.js";
import { verifyContractivoReceipt } from "./m4-dependencies.js";
import type { WorkspaceCompensation } from "../../core/src/m4-workspace-compensation.js";
import { compileM4Policy } from "../../core/src/m4-policy.js";
import { compilePostgresInvariantChecks } from "../../core/src/relational-plan.js";
import type { CompiledCheck } from "../../core/src/relational-plan.js";
import { join } from "node:path";
import { realpath } from "node:fs/promises";
import { analyzeProject, loadProject } from "./metadata-analysis.js";
import { exactRecord } from "../../core/src/rehearsal-contract.js";
import { readLocalJson, readBounded } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { rootGuard } from "./runtime-journal-store.js";
import {
  parseWorkspaceStatement,
  compileWorkspaceOperation,
  validateWorkspaceState,
  workspacePolicy,
  workspaceSchema,
  workspaceLimits,
  workspaceNontransactional,
  workspaceSchedule,
  type WorkspaceOperation,
} from "../../core/src/workspace-sql.js";
import { inspectPostgres } from "../../core/src/lexical.js";
import { localPath } from "./local-path.js";
type State = ReturnType<typeof validateWorkspaceState>;
type Step = {
  ordinal: number;
  sourceOrdinal: number;
  sourceSha256: string;
  statementSha256: string;
  compiledSha256: string;
  sql: string;
};
type Source = { ordinal: number; sha256: string; bytes: number };
const empty = (): State => ({ schema: { tables: [], indexes: [] }, data: [] });
function stagePlan(
  version: string,
  projectSha256: string,
  sources: Source[],
  steps: Step[],
  state: State,
  baseline: State,
  stage: "up" | "down" | "forward",
  parentPlanSha256: string | null,
  operations: WorkspaceOperation[],
  invariants?: CompiledCheck[],
  policy?: unknown,
  compensation?: WorkspaceCompensation,
) {
  if (!steps.length || steps.length > workspaceLimits.statements - 2)
    throw Error("WORKSPACE_STATEMENT_LIMIT");
  const boundary = (sql: "BEGIN" | "COMMIT") => ({
    ordinal: 0,
    sourceOrdinal: 0,
    sourceSha256: hash(workspacePolicy),
    statementSha256: hash("transaction:" + sql),
    compiledSha256: hash(sql),
    sql,
  });
  // Each checkpoint is evaluated after a committed prefix, never by a second
  // connection reading uncommitted work. Explicit boundaries are hash-bound.
  const m4 =
    policy === undefined
      ? undefined
      : compileM4Policy(
          policy,
          {
            setup: [],
            up:
              stage === "up"
                ? steps.map((s, i) => ({
                    sql: s.sql,
                    operation: operations[i]!.kind,
                    durability: "transactional" as const,
                  }))
                : [],
            down:
              stage === "down"
                ? steps.map((s, i) => ({
                    sql: s.sql,
                    operation: operations[i]!.kind,
                    durability: "transactional" as const,
                  }))
                : [],
            forward:
              stage === "forward"
                ? steps.map((s, i) => ({
                    sql: s.sql,
                    operation: operations[i]!.kind,
                    durability: "transactional" as const,
                  }))
                : [],
          },
          (value) => compilePostgresInvariantChecks([value])[0]!,
          { before: invariants ?? [], after: invariants ?? [] },
        );
  if (m4?.compensation) throw Error("M4_PG_COMPENSATION_REQUIRES_SELECTION");
  if (compensation) {
    const point = m4?.checkpoints.find((p) => p.id === compensation.checkpoint);
    if (
      !point ||
      stage !== "up" ||
      point.after < 1 ||
      point.after >= steps.length ||
      !point.checks.some((c) => c.projection) ||
      !invariants?.some((c) => c.projection) ||
      m4!.checkpoints
        .flatMap((p) => p.checks)
        .some((c) => c.id === "m4_compensation_baseline") ||
      invariants.some((c) => c.id === "m4_compensation_baseline") ||
      m4!.checkpoints.reduce(
        (n, p) => n + p.checks.length + (p.comparison ? 1 : 0),
        invariants.length,
      ) >= 32
    )
      throw Error("M4_PG_COMPENSATION_PRECONDITIONS");
    point.checks.unshift({
      id: "m4_compensation_baseline",
      expected: 0,
      sql: "m4-compensation-baseline",
    });
  }
  const cuts = new Set(m4?.checkpoints.map((p) => p.after) ?? []);
  const ordered: Step[] = [];
  const checkpointOrdinals: { after: number; ordinal: number }[] = [];
  if (cuts.has(0)) checkpointOrdinals.push({ after: 0, ordinal: 0 });
  let sourceIndex = 0;
  let open = false;
  for (const step of steps) {
    if (workspaceNontransactional(step.sql)) {
      if (open) {
        ordered.push(boundary("COMMIT"));
        open = false;
      }
      ordered.push(step);
    } else {
      if (!open) {
        ordered.push(boundary("BEGIN"));
        open = true;
      }
      ordered.push(step);
    }
    sourceIndex++;
    if (cuts.has(sourceIndex)) {
      if (open) {
        ordered.push(boundary("COMMIT"));
        open = false;
      }
      checkpointOrdinals.push({ after: sourceIndex, ordinal: ordered.length });
    }
  }
  if (open) ordered.push(boundary("COMMIT"));
  const transactional = ordered.map((s, i) => ({ ...s, ordinal: i + 1 })),
    transaction = workspaceSchedule(transactional.map((s) => s.sql));
  const manifest = {
    schemaVersion: 1,
    transaction,
    stage,
    parentPlanSha256,
    kind: "workspace-rehearsal-plan",
    policy: workspacePolicy,
    engine: "postgresql",
    version,
    schema: workspaceSchema,
    projectSha256,
    sources,
    steps: transactional.map(({ sql, ...s }) => s),
    baselineSha256: hash(JSON.stringify(baseline)),
    modelSha256: hash(JSON.stringify(state.schema)),
    dataSha256: hash(JSON.stringify(state.data)),
    ...(invariants
      ? { invariantsSha256: hash(JSON.stringify(invariants)) }
      : {}),
    ...(m4
      ? {
          m4Sha256: hash(
            JSON.stringify({
              m4,
              checkpointOrdinals,
              ...(compensation ? { compensation } : {}),
            }),
          ),
        }
      : {}),
  };
  return {
    manifest,
    planSha256: hash(JSON.stringify(manifest)),
    steps: transactional,
    model: state.schema,
    data: state.data,
    baseline,
    operations,
    ...(invariants ? { invariants } : {}),
    ...(m4 ? { m4, checkpointOrdinals } : {}),
    ...(compensation ? { compensation } : {}),
  };
}
export async function buildWorkspacePlan(
  root: string,
  projectFile: string,
  allowCompensation = true,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("ENGINE_CONFIG_ROOT_MISMATCH");
  const { selected, verify } = guard;
  await verify();
  const { project, report } = await analyzeProject(selected, projectFile);
  if (
    report.duplicates.length ||
    report.gaps.length ||
    !report.migrations.length ||
    report.migrations.length > workspaceLimits.files
  )
    throw Error("WORKSPACE_ORDER_BLOCKED");
  const operations: WorkspaceOperation[] = [],
    steps: Step[] = [];
  const sources = report.migrations.map((m) => ({
    ordinal: m.ordinal,
    sha256: m.sha256,
    bytes: m.bytes,
  }));
  for (const m of report.migrations) {
    await verify();
    const path = join(selected, m.relativePath);
    if ((await realpath(path)) !== path) throw Error("SOURCE_CHANGED");
    const bytes = await readBounded(path, m.bytes);
    if (hash(bytes) !== m.sha256) throw Error("SOURCE_CHANGED");
    const sql = new TextDecoder("utf-8", {
        fatal: true,
        ignoreBOM: true,
      }).decode(bytes),
      lexical = inspectPostgres(sql);
    if (lexical.status !== "partial" || !lexical.spans.length)
      throw Error("WORKSPACE_SOURCE_BLOCKED");
    for (const span of lexical.spans) {
      if (steps.length >= workspaceLimits.statements - 2)
        throw Error("WORKSPACE_STATEMENT_LIMIT");
      const raw = sql.slice(span.start, span.end),
        op = parseWorkspaceStatement(raw),
        compiled = compileWorkspaceOperation(op);
      if (compiled.length > workspaceLimits.statementBytes)
        throw Error("WORKSPACE_STATEMENT_LIMIT");
      operations.push(op);
      steps.push({
        ordinal: steps.length + 1,
        sourceOrdinal: m.ordinal,
        sourceSha256: m.sha256,
        statementSha256: hash(raw),
        compiledSha256: hash(compiled),
        sql: compiled,
      });
    }
  }
  const state = validateWorkspaceState(operations);
  const current = await analyzeProject(selected, projectFile);
  if (
    current.project.configSha256 !== project.configSha256 ||
    JSON.stringify(
      current.report.migrations.map((m) => ({
        ordinal: m.ordinal,
        sha256: m.sha256,
        bytes: m.bytes,
      })),
    ) !== JSON.stringify(sources)
  )
    throw Error("WORKSPACE_PLAN_CHANGED");
  await verify();
  const compensation = project.config.integrity?.compensation;
  if (
    compensation &&
    (!allowCompensation ||
      compensation.project === projectFile ||
      compensation.sourceSha256 === project.configSha256)
  )
    throw Error("M4_PG_COMPENSATION_REPLAY");
  const plan = stagePlan(
    project.config.version,
    project.configSha256,
    sources,
    steps,
    state,
    empty(),
    "up",
    null,
    operations,
    project.config.integrity?.up,
    project.config.integrity?.policy,
    compensation,
  );
  await verifyContractivoReceipt(selected, plan.m4?.expandContract);
  if (compensation)
    await verifyWorkspaceCompensation(
      selected,
      plan,
      await buildWorkspacePlan(selected, compensation.project, false, guard),
    );
  await verify();
  return plan;
}
export async function workspacePlanSummary(
  root: string,
  projectFile: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const p = await buildWorkspacePlan(root, projectFile, true, binding);
  return {
    kind: "workspace-plan-review" as const,
    planSha256: p.planSha256,
    projectSha256: p.manifest.projectSha256,
    modelSha256: p.manifest.modelSha256,
    files: p.manifest.sources.length,
    statements: p.steps.length,
    tables: p.model.tables.length,
    indexes: p.model.indexes.length,
    ...(p.invariants
      ? {
          invariants: p.invariants.map(({ id, expected }) => ({
            id,
            expected,
          })),
        }
      : {}),
    ...(p.m4
      ? {
          checkpoints: p.m4.checkpoints.map(({ id, after, checks }) => ({
            id,
            after,
            checks: checks.map(({ id, expected }) => ({ id, expected })),
          })),
        }
      : {}),
    verdict: "BLOCKED" as const,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}

async function readRecoveryScript(
  root: string,
  name: unknown,
  ordinal: number,
) {
  if (typeof name !== "string" || !/^[a-zA-Z0-9_-]{1,80}\.sql$/.test(name))
    throw Error("WORKSPACE_RECOVERY_FILE_INVALID");
  const path = join(root, name);
  if ((await realpath(path)) !== path) throw Error("SOURCE_CHANGED");
  const bytes = await readBounded(path, 102400),
    sourceSha256 = hash(bytes),
    sql = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  const lexical = inspectPostgres(sql);
  if (
    lexical.status !== "partial" ||
    !lexical.spans.length ||
    lexical.spans.length > workspaceLimits.statements - 2
  )
    throw Error("WORKSPACE_RECOVERY_SQL_BLOCKED");
  const operations = lexical.spans.map((span) =>
    parseWorkspaceStatement(sql.slice(span.start, span.end)),
  );
  const steps = operations.map((op, i) => {
    const compiled = compileWorkspaceOperation(op),
      span = lexical.spans[i]!;
    if (compiled.length > workspaceLimits.statementBytes)
      throw Error("WORKSPACE_STATEMENT_LIMIT");
    return {
      ordinal: i + 1,
      sourceOrdinal: ordinal,
      sourceSha256,
      statementSha256: hash(sql.slice(span.start, span.end)),
      compiledSha256: hash(compiled),
      sql: compiled,
    };
  });
  return {
    source: { ordinal, sha256: sourceSha256, bytes: bytes.length },
    operations,
    steps,
  };
}
// Explicit down/forward scripts are only eligible when their complete schema AND data
// model restores the previous migration boundary, then the original final state.
export async function buildWorkspaceRecovery(
  root: string,
  projectFile: string,
  selection: string,
) {
  const { selected, verify } = await rootGuard(root),
    up = await buildWorkspacePlan(selected, projectFile);
  const config = await readLocalJson(selected, selection, 4096),
    r = exactRecord(config.value, ["schemaVersion", "kind", "down", "forward"]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "workspace-recovery-selection" ||
    r.down === r.forward
  )
    throw Error("WORKSPACE_RECOVERY_SELECTION_INVALID");
  const project = await loadProject(selected, projectFile);
  if (
    project.configSha256 !== up.manifest.projectSha256 ||
    (project.config.integrity && !project.config.integrity.down)
  )
    throw Error("WORKSPACE_RECOVERY_INVARIANTS_REQUIRED");
  const down = await readRecoveryScript(selected, r.down, 1),
    forward = await readRecoveryScript(selected, r.forward, 1);
  const last = up.manifest.sources.at(-1)!.ordinal,
    prefixCount = up.steps.filter(
      (s) => s.sourceOrdinal !== 0 && s.sourceOrdinal !== last,
    ).length;
  const prefix = prefixCount
    ? validateWorkspaceState(up.operations.slice(0, prefixCount))
    : empty();
  const downState = validateWorkspaceState([
    ...up.operations,
    ...down.operations,
  ]);
  if (hash(JSON.stringify(downState)) !== hash(JSON.stringify(prefix)))
    throw Error("WORKSPACE_DOWN_STATE_MISMATCH");
  const final = validateWorkspaceState([
      ...up.operations,
      ...down.operations,
      ...forward.operations,
    ]),
    upState = { schema: up.model, data: up.data };
  if (hash(JSON.stringify(final)) !== hash(JSON.stringify(upState)))
    throw Error("WORKSPACE_FORWARD_STATE_MISMATCH");
  const d = stagePlan(
    up.manifest.version,
    up.manifest.projectSha256,
    [down.source],
    down.steps,
    downState,
    upState,
    "down",
    up.planSha256,
    down.operations,
    project.config.integrity?.down,
    project.config.integrity?.downPolicy,
  );
  const v = stagePlan(
    up.manifest.version,
    up.manifest.projectSha256,
    [forward.source],
    forward.steps,
    final,
    downState,
    "forward",
    d.planSha256,
    forward.operations,
    project.config.integrity?.forward,
    project.config.integrity?.forwardPolicy,
  );
  await verify();
  const current = await buildWorkspacePlan(selected, projectFile);
  const selectionAgain = await readLocalJson(selected, selection, 4096);
  if (
    current.planSha256 !== up.planSha256 ||
    hash(selectionAgain.bytes) !== hash(config.bytes) ||
    (await readRecoveryScript(selected, r.down, 1)).source.sha256 !==
      down.source.sha256 ||
    (await readRecoveryScript(selected, r.forward, 1)).source.sha256 !==
      forward.source.sha256
  )
    throw Error("WORKSPACE_RECOVERY_CHANGED");
  await verify();
  return { up, down: d, forward: v, selectionSha256: hash(config.bytes) };
}
export async function workspaceRecoverySummary(
  root: string,
  project: string,
  selection: string,
) {
  const p = await buildWorkspaceRecovery(root, project, selection);
  return {
    kind: "workspace-recovery-review",
    selectionSha256: p.selectionSha256,
    stages: [p.up, p.down, p.forward].map((x) => ({
      stage: x.manifest.stage,
      planSha256: x.planSha256,
      baselineSha256: x.manifest.baselineSha256,
      modelSha256: x.manifest.modelSha256,
      dataSha256: x.manifest.dataSha256,
      statements: x.steps.length,
    })),
    executable: false,
    release: "INCONCLUSIVE",
  };
}
