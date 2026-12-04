import { parseBackupFault } from "./m4-backup-fault.js";
import { sha256 } from "./rehearsal-contract.js";
import { runtimeRunId } from "./runtime-journal.js";
import type { CompiledCheck, CompiledStatement } from "./relational-plan.js";

export const integrityStages = ["setup", "up", "down", "forward"] as const;
export type IntegrityStage = (typeof integrityStages)[number];
type Checkpoint = {
  id: string;
  stage: IntegrityStage;
  after: number;
  checks: CompiledCheck[];
  comparison?: { id: string; baseline: string; expected: 0 };
};
type Stages = Record<IntegrityStage, CompiledStatement[]>;
function record(value: unknown, required: string[], optional: string[] = []) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    throw Error("M4_INVALID_POLICY");
  const r = value as Record<string, unknown>;
  if (
    required.some((k) => !Object.hasOwn(r, k)) ||
    Object.keys(r).some((k) => !required.includes(k) && !optional.includes(k))
  )
    throw Error("M4_INVALID_POLICY_FIELDS");
  return r;
}
function identifier(value: unknown) {
  if (typeof value !== "string" || !/^[a-z][a-z0-9_]{0,23}$/.test(value))
    throw Error("M4_CHECKPOINT_ID");
  return value;
}
function integer(value: unknown, min: number, max: number) {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    throw Error("M4_CHECKPOINT_LIMIT");
  return value;
}
function ids(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 8)
    throw Error("M4_CONSUMER_CHECKS");
  const result = value.map(identifier);
  if (new Set(result).size !== result.length) throw Error("M4_CONSUMER_CHECKS");
  return result;
}
export function compileM4Policy(
  value: unknown,
  stages: Stages,
  compileCheck: (input: unknown) => CompiledCheck,
  final: { before: CompiledCheck[]; after: CompiledCheck[] },
) {
  const r = record(
    value,
    ["schemaVersion", "checkpoints", "independentRestore"],
    [
      "idempotence",
      "expandContract",
      "compensation",
      "backupFault",
      "executionFault",
    ],
  );
  if (
    r.schemaVersion !== 1 ||
    r.independentRestore !== true ||
    !Array.isArray(r.checkpoints) ||
    !r.checkpoints.length ||
    r.checkpoints.length > 16
  )
    throw Error("M4_INVALID_POLICY");
  const checkpoints: Checkpoint[] = r.checkpoints.map((item) => {
    const p = record(item, ["id", "stage", "after", "checks"]);
    const stage = integrityStages.find((s) => s === p.stage);
    if (
      !stage ||
      !stages[stage].length ||
      !Array.isArray(p.checks) ||
      !p.checks.length ||
      p.checks.length > 16
    )
      throw Error("M4_CHECKPOINT_SHAPE");
    return {
      id: identifier(p.id),
      stage,
      after: integer(p.after, 0, stages[stage].length),
      checks: p.checks.map(compileCheck),
    };
  });
  checkpoints.sort(
    (a, b) =>
      integrityStages.indexOf(a.stage) - integrityStages.indexOf(b.stage) ||
      a.after - b.after,
  );
  if (
    new Set(checkpoints.map((p) => p.id)).size !== checkpoints.length ||
    new Set(checkpoints.map((p) => p.stage + ":" + p.after)).size !==
      checkpoints.length
  )
    throw Error("M4_DUPLICATE_CHECKPOINT");
  const at = (value: unknown) => {
    const found = checkpoints.find((p) => p.id === identifier(value));
    if (!found) throw Error("M4_CHECKPOINT_MISSING");
    return found;
  };
  let idempotence: { first: string; second: string } | undefined;
  if (r.idempotence !== undefined) {
    const spec = record(r.idempotence, ["first", "second"]);
    const first = at(spec.first),
      second = at(spec.second);
    const count = second.after - first.after;
    const firstPass = stages.up.slice(first.after - count, first.after);
    const secondPass = stages.up.slice(first.after, second.after);
    if (
      first.stage !== "up" ||
      second.stage !== "up" ||
      count < 1 ||
      first.after < count ||
      firstPass.length !== count ||
      secondPass.length !== count ||
      firstPass.some((step) => step.operation !== "backfill-null") ||
      JSON.stringify(firstPass) !== JSON.stringify(secondPass)
    )
      throw Error("M4_IDEMPOTENCE_NOT_EXPLICIT");
    second.comparison = {
      id: "m4_idempotence_" + second.id,
      baseline: first.id,
      expected: 0,
    };
    idempotence = { first: first.id, second: second.id };
  }
  let expandContract:
    | {
        expand: string;
        coexist: string;
        backfill: string;
        contract: string;
        legacy: string[];
        modern: string[];
        windowSeconds: number;
        externalContractivoSha256: string | null;
        externalContractivoFile: string | null;
      }
    | undefined;
  if (r.expandContract !== undefined) {
    const spec = record(
      r.expandContract,
      [
        "expand",
        "coexist",
        "backfill",
        "contract",
        "legacy",
        "modern",
        "windowSeconds",
        "retireLegacy",
      ],
      ["externalContractivoSha256", "externalContractivoFile"],
    );
    const expand = at(spec.expand),
      coexist = at(spec.coexist),
      backfill = at(spec.backfill),
      contract = at(spec.contract);
    const legacy = ids(spec.legacy),
      modern = ids(spec.modern);
    const consumerCheck = (p: Checkpoint, id: string) =>
      p.checks.some((check) => check.id === id && !!check.projection);
    const destructive = (step: CompiledStatement) =>
      /^(drop-|rename-|truncate)/.test(step.operation);
    if (
      [expand, coexist, backfill, contract].some((p) => p.stage !== "up") ||
      !(
        expand.after < coexist.after &&
        coexist.after < backfill.after &&
        backfill.after < contract.after
      ) ||
      contract.after >= stages.up.length ||
      spec.retireLegacy !== true ||
      legacy.some((id) => modern.includes(id)) ||
      [...legacy, ...modern].some((id) => !consumerCheck(contract, id)) ||
      stages.up.slice(0, contract.after).some(destructive) ||
      !stages.up.slice(contract.after).some(destructive)
    )
      throw Error("M4_CONTRACT_GATE_BLOCKED");
    const external = spec.externalContractivoSha256;
    if (
      external !== undefined &&
      (typeof external !== "string" || !/^[a-f0-9]{64}$/.test(external))
    )
      throw Error("M4_CONTRACTIVO_DIGEST");
    const externalFile = spec.externalContractivoFile;
    if (
      (external === undefined) !== (externalFile === undefined) ||
      (externalFile !== undefined &&
        (typeof externalFile !== "string" ||
          !/^[a-zA-Z0-9_-]{1,80}\.json$/.test(externalFile)))
    )
      throw Error("M4_CONTRACTIVO_FILE");
    expandContract = {
      expand: expand.id,
      coexist: coexist.id,
      backfill: backfill.id,
      contract: contract.id,
      legacy,
      modern,
      windowSeconds: integer(spec.windowSeconds, 1, 31536000),
      externalContractivoSha256: external ?? null,
      externalContractivoFile: (externalFile as string | undefined) ?? null,
    };
  }
  let compensation:
    | {
        runId: string;
        sourceSha256: string;
        planSha256: string;
        evidenceSha256: string;
        stage: "up" | "down" | "forward";
        schemaSha256: string;
        dataSha256: string;
      }
    | undefined;
  if (r.compensation !== undefined) {
    const spec = record(r.compensation, [
      "runId",
      "sourceSha256",
      "planSha256",
      "evidenceSha256",
      "stage",
      "schemaSha256",
      "dataSha256",
    ]);
    if (
      spec.stage !== "up" &&
      spec.stage !== "down" &&
      spec.stage !== "forward"
    )
      throw Error("M4_COMPENSATION_STAGE");
    if (
      !checkpoints.some((p) => p.stage === "up" && p.after === 0) ||
      !final.before.some((c) => c.projection) ||
      !final.after.some((c) => c.projection)
    )
      throw Error("M4_COMPENSATION_INVARIANTS_REQUIRED");
    compensation = {
      runId: runtimeRunId(spec.runId),
      sourceSha256: sha256(spec.sourceSha256),
      planSha256: sha256(spec.planSha256),
      evidenceSha256: sha256(spec.evidenceSha256),
      stage: spec.stage,
      schemaSha256: sha256(spec.schemaSha256),
      dataSha256: sha256(spec.dataSha256),
    };
  }
  let executionFault:
    | {
        stage: "up" | "down" | "forward";
        ordinal: number;
        mode: "disconnect" | "timeout";
      }
    | undefined;
  if (r.executionFault !== undefined) {
    const f = record(r.executionFault, ["stage", "ordinal", "mode"]);
    if (
      (f.stage !== "up" && f.stage !== "down" && f.stage !== "forward") ||
      (f.mode !== "disconnect" && f.mode !== "timeout")
    )
      throw Error("M4_EXECUTION_FAULT_SHAPE");
    const ordinal = integer(f.ordinal, 1, stages[f.stage].length);
    const step = stages[f.stage][ordinal - 1]!;
    if (
      step.durability !== "transactional" ||
      !/^(insert|update|delete|backfill)/.test(step.operation)
    )
      throw Error("M4_EXECUTION_FAULT_REQUIRES_DML");
    executionFault = { stage: f.stage, ordinal, mode: f.mode };
  }
  for (const stage of integrityStages) {
    const checks = checkpoints
      .filter((p) => p.stage === stage)
      .flatMap((p) => [...p.checks, ...(p.comparison ? [p.comparison] : [])]);
    const all = [
      ...checks,
      ...(stage === "setup" || stage === "down" ? final.before : final.after),
    ];
    if (all.length > 32 || new Set(all.map((c) => c.id)).size !== all.length)
      throw Error("M4_STAGE_CHECK_LIMIT");
  }
  return {
    schemaVersion: 1 as const,
    independentRestore: true as const,
    checkpoints,
    ...(idempotence ? { idempotence } : {}),
    ...(expandContract ? { expandContract } : {}),
    ...(compensation ? { compensation } : {}),
    ...(r.backupFault !== undefined
      ? { backupFault: parseBackupFault(r.backupFault) }
      : {}),
    ...(executionFault ? { executionFault } : {}),
  };
}
export type M4Policy = ReturnType<typeof compileM4Policy>;
export function checkpointsAt(
  policy: M4Policy | undefined,
  stage: IntegrityStage,
  after: number,
) {
  return (
    policy?.checkpoints.filter((p) => p.stage === stage && p.after === after) ??
    []
  );
}
export function plannedStageChecks(
  policy: M4Policy | undefined,
  stage: IntegrityStage,
  checks: readonly CompiledCheck[],
  statementCount: number,
) {
  return [
    ...(policy?.checkpoints
      .filter((p) => p.stage === stage)
      .flatMap((p) => [
        ...p.checks.map((check) => ({
          ...check,
          checkpoint: { id: p.id, after: p.after },
        })),
        ...(p.comparison
          ? [
              {
                id: p.comparison.id,
                expected: 0,
                sql: "m4-idempotence-snapshot-comparison",
                checkpoint: {
                  id: p.id,
                  after: p.after,
                  baseline: p.comparison.baseline,
                },
              },
            ]
          : []),
      ]) ?? []),
    ...checks.map((check) =>
      policy
        ? { ...check, checkpoint: { id: "final", after: statementCount } }
        : check,
    ),
  ];
}

export type M4ExecutionFaultMode = NonNullable<
  M4Policy["executionFault"]
>["mode"];
export function executionFaultAt(
  policy: M4Policy | undefined,
  stage: IntegrityStage,
  ordinal: number,
): M4ExecutionFaultMode | undefined {
  const f = policy?.executionFault;
  return f?.stage === stage && f.ordinal === ordinal ? f.mode : undefined;
}
