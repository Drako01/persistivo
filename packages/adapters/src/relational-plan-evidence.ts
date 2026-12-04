import { reviewIndependentRestore } from "./m4-restore-approval.js";
import {
  reviewRehearsalSnapshots,
  snapshotDigest,
} from "./rehearsal-snapshot.js";
import type { RelationalPlan } from "../../core/src/relational-plan.js";
import { plannedStageChecks } from "../../core/src/m4-policy.js";
import {
  exactRecord,
  sha256,
  boundedInteger,
} from "../../core/src/rehearsal-contract.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import { hash } from "./runtime-preflight.js";
import { readLocalJson } from "./local-file.js";
import { publishRuntimeArtifact, rootGuard } from "./runtime-journal-store.js";
import {
  relationalSourceRef,
  type reviewRelationalJournal,
} from "./relational-journal.js";

const stages = ["setup", "up", "down", "forward"] as const;
type Stage = (typeof stages)[number];
type Journal = Awaited<ReturnType<typeof reviewRelationalJournal>>;
type Binding = { runId: string; planSha256: string; sourceSha256: string };
const file = (id: string) => "relational-plan-" + runtimeRunId(id) + ".json";
const makeStage = (plan: RelationalPlan, binding: Binding, stage: Stage) => ({
  stage,
  statements: plan[stage].map((s, index) => ({
    statementSha256: hash(s.sql),
    sourceRef: relationalSourceRef(
      binding.sourceSha256,
      stage,
      index,
      stage === "setup" && plan.fixture ? plan.fixture.materializedRows + 3 : 0,
    ),
    durability: s.durability,
  })),
  checks: plannedStageChecks(
    plan.m4,
    stage,
    stage === "setup" || stage === "down"
      ? plan.beforeChecks
      : plan.afterChecks,
    plan[stage].length,
  ).map((c) => ({
    id: c.id,
    expected: c.expected,
    statementSha256: hash(
      "checkpoint" in c ||
        ("projection" in c && c.projection) ||
        ("bound" in c && c.bound) ||
        ("sqliteCheckConstraint" in c && c.sqliteCheckConstraint)
        ? JSON.stringify(c)
        : c.sql,
    ),
    ...("checkpoint" in c ? { after: c.checkpoint.after } : {}),
  })),
});
export async function recordRelationalPlan(
  root: string,
  binding: Binding,
  plan: RelationalPlan,
  image: string | null,
) {
  const guard = await rootGuard(root);
  const manifest = {
    schemaVersion: 1,
    kind: "relational-plan-evidence",
    ...binding,
    projectSha256: hash(guard.selected),
    engine: plan.engine,
    version: plan.version,
    image,
    fixtureSha256: plan.fixture ? hash(JSON.stringify(plan.fixture)) : null,
    ...(plan.rejectionProbes
      ? {
          rejectionProbes: plan.rejectionProbes.map((x) => ({
            id: x.id,
            statementSha256: hash(x.sql),
            expectedCode: x.expectedCode,
            ...(x.engineCode ? { engineCode: x.engineCode } : {}),
          })),
        }
      : {}),
    ...(plan.m4 ? { m4PolicySha256: hash(JSON.stringify(plan.m4)) } : {}),
    ...(plan.m4?.compensation ? { compensation: plan.m4.compensation } : {}),
    stages: stages
      .filter((s) => plan[s].length)
      .map((s) => makeStage(plan, binding, s)),
  };
  await guard.verify();
  return publishRuntimeArtifact(
    guard.selected,
    file(binding.runId),
    JSON.stringify(manifest) + "\n",
  );
}

type StageEvidence = {
  stage: Stage;
  result: string;
  checks: readonly {
    id: string;
    expected: number;
    actual: number | null;
    result: string;
  }[];
};
type Evidence = {
  runId: string;
  engine: string;
  version: string;
  image: string | null;
  planSha256: string;
  sourceSha256: string;
  result: string;
  targetSha256: string | null;
  executionSha256: string | null;
  stages: readonly StageEvidence[];
};
export async function reconcileRelationalPlan(
  root: string,
  journal: Journal,
  evidence: Evidence,
) {
  // Historical v1/v2 journals remain reviewable, but do not establish plan binding.
  if (!journal.planArtifactSha256) {
    if (journal.sourceTrace.length)
      throw Error("RELATIONAL_PLAN_EVIDENCE_MISSING");
    return { bound: false, statements: 0 };
  }
  const raw = await readLocalJson(root, file(evidence.runId), 262144);
  if (hash(raw.bytes) !== journal.planArtifactSha256)
    throw Error("RELATIONAL_PLAN_EVIDENCE_UNBOUND");
  const hasProbes =
    !!raw.value &&
    typeof raw.value === "object" &&
    Object.hasOwn(raw.value, "rejectionProbes");
  const hasM4 =
    !!raw.value &&
    typeof raw.value === "object" &&
    Object.hasOwn(raw.value, "m4PolicySha256");
  const hasCompensation =
    !!raw.value &&
    typeof raw.value === "object" &&
    Object.hasOwn(raw.value, "compensation");
  const r = exactRecord(raw.value, [
    "schemaVersion",
    "kind",
    "runId",
    "planSha256",
    "sourceSha256",
    "projectSha256",
    "engine",
    "version",
    "image",
    "fixtureSha256",
    "stages",
    ...(hasProbes ? ["rejectionProbes"] : []),
    ...(hasM4 ? ["m4PolicySha256"] : []),
    ...(hasCompensation ? ["compensation"] : []),
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "relational-plan-evidence" ||
    r.runId !== evidence.runId ||
    r.planSha256 !== evidence.planSha256 ||
    r.sourceSha256 !== evidence.sourceSha256 ||
    r.engine !== evidence.engine ||
    r.version !== evidence.version ||
    r.image !== evidence.image ||
    !Array.isArray(r.stages) ||
    ![2, 4].includes(r.stages.length)
  )
    throw Error("RELATIONAL_PLAN_EVIDENCE_UNBOUND");
  const guard = await rootGuard(root);
  if (sha256(r.projectSha256) !== hash(guard.selected))
    throw Error("RELATIONAL_PLAN_PROJECT_MISMATCH");
  if (r.fixtureSha256 !== null) sha256(r.fixtureSha256);
  if (hasM4) {
    sha256(r.m4PolicySha256);
    if (evidence.result === "PASS" && !journal.recoveryApprovalSha256)
      throw Error("M4_RESTORE_RECEIPT_MISSING");
  }
  if (journal.recoveryApprovalSha256) {
    if (!hasM4) throw Error("M4_RESTORE_RECEIPT_UNEXPECTED");
    const binding = await reviewIndependentRestore(
      root,
      evidence.runId,
      journal.recoveryApprovalSha256,
      evidence,
    );
    const up = (await reviewRehearsalSnapshots(root, journal)).find(
      (stage) => stage.stage === "up",
    )?.after;
    if (!up || binding.baselineSha256 !== snapshotDigest(up))
      throw Error("M4_RESTORE_BASELINE_UNBOUND");
  }
  if (hasCompensation) {
    const c = exactRecord(r.compensation, [
      "runId",
      "sourceSha256",
      "planSha256",
      "evidenceSha256",
      "stage",
      "schemaSha256",
      "dataSha256",
    ]);
    if (
      !hasM4 ||
      runtimeRunId(c.runId) === evidence.runId ||
      sha256(c.sourceSha256) === evidence.sourceSha256 ||
      !["up", "down", "forward"].includes(String(c.stage))
    )
      throw Error("M4_COMPENSATION_BINDING");
    for (const key of [
      "planSha256",
      "evidenceSha256",
      "schemaSha256",
      "dataSha256",
    ])
      sha256(c[key]);
  }
  const probes = hasProbes ? r.rejectionProbes : [];
  if (
    !Array.isArray(probes) ||
    probes.length > 3 ||
    (hasProbes && probes.length !== 3) ||
    journal.rejectionProbes.length > probes.length
  )
    throw Error("RELATIONAL_REJECTION_BINDING");
  for (const [i, v] of probes.entries()) {
    const native = evidence.engine !== "sqlite";
    const probe = exactRecord(v, [
      "id",
      "statementSha256",
      "expectedCode",
      ...(native ? ["engineCode"] : []),
    ]);
    if (native && probe.engineCode !== ["1062", "1452", "1048"][i])
      throw Error("RELATIONAL_REJECTION_BINDING");
    if (
      probe.id !== ["duplicate-primary", "foreign-key", "not-null"][i] ||
      !["1555", "787", "1299", "23000"].includes(String(probe.expectedCode))
    )
      throw Error("RELATIONAL_REJECTION_BINDING");
    sha256(probe.statementSha256);
    const observed = journal.rejectionProbes[i];
    if (
      observed &&
      (observed.statementSha256 !== probe.statementSha256 ||
        observed.expectedCode !== probe.expectedCode ||
        observed.expectedEngineCode !== probe.engineCode)
    )
      throw Error("RELATIONAL_REJECTION_BINDING");
    if (
      evidence.stages[0]?.result === "PASS" &&
      (!observed ||
        observed.result !== "OK" ||
        observed.observedCode !== probe.expectedCode ||
        observed.observedEngineCode !== probe.engineCode)
    )
      throw Error("RELATIONAL_REJECTION_BINDING");
  }
  let statements = 0;
  const planned = r.stages.map((value, i) => {
    const s = exactRecord(value, ["stage", "statements", "checks"]);
    if (
      s.stage !== stages[i] ||
      !Array.isArray(s.statements) ||
      s.statements.length < 1 ||
      s.statements.length > 64 ||
      !Array.isArray(s.checks) ||
      !s.checks.length ||
      s.checks.length > 32
    )
      throw Error("RELATIONAL_PLAN_EVIDENCE_SHAPE");
    const statementCount = s.statements.length;
    statements += statementCount;
    const pointers = new Set<string>();
    const steps = s.statements.map((value) => {
      const step = exactRecord(value, [
        "statementSha256",
        "sourceRef",
        "durability",
      ]);
      const ref = exactRecord(step.sourceRef, ["sourceSha256", "pointer"]);
      if (
        ref.sourceSha256 !== evidence.sourceSha256 ||
        typeof ref.pointer !== "string" ||
        pointers.has(ref.pointer) ||
        (step.durability !== "transactional" &&
          step.durability !== "implicit-commit")
      )
        throw Error("RELATIONAL_PLAN_EVIDENCE_SHAPE");
      pointers.add(ref.pointer);
      return {
        statementSha256: sha256(step.statementSha256),
        sourceRef: {
          sourceSha256: evidence.sourceSha256,
          pointer: ref.pointer,
        },
      };
    });
    const checks = s.checks.map((value) => {
      const hasAfter =
        !!value && typeof value === "object" && Object.hasOwn(value, "after");
      const c = exactRecord(value, [
        "id",
        "expected",
        "statementSha256",
        ...(hasAfter ? ["after"] : []),
      ]);
      if (
        typeof c.id !== "string" ||
        !/^[a-zA-Z0-9_-]{1,64}$/.test(c.id) ||
        typeof c.expected !== "number" ||
        !Number.isSafeInteger(c.expected)
      )
        throw Error("RELATIONAL_PLAN_EVIDENCE_SHAPE");
      const statementSha256 = sha256(c.statementSha256);
      const after = hasAfter
        ? boundedInteger(c.after, 0, statementCount)
        : null;
      return { id: c.id, expected: c.expected, statementSha256, after };
    });
    if (new Set(checks.map((c) => c.id)).size !== checks.length)
      throw Error("RELATIONAL_PLAN_EVIDENCE_SHAPE");
    return { stage: stages[i]!, steps, checks };
  });
  boundedInteger(statements, 2, 128);
  const ordered = planned.flatMap((p) =>
    p.steps.map((s) => ({ stage: p.stage, ...s })),
  );
  for (const [i, trace] of journal.sourceTrace.entries()) {
    const expected = ordered[i];
    if (
      !expected ||
      trace.stage !== expected.stage ||
      trace.statementSha256 !== expected.statementSha256 ||
      trace.sourceRef.sourceSha256 !== expected.sourceRef.sourceSha256 ||
      trace.sourceRef.pointer !== expected.sourceRef.pointer
    )
      throw Error("RELATIONAL_PLAN_TRACE_MISMATCH");
  }
  if (evidence.stages.length > planned.length)
    throw Error("RELATIONAL_PLAN_TRACE_MISMATCH");
  for (const [i, observed] of evidence.stages.entries()) {
    const p = planned[i]!;
    const traces = journal.sourceTrace.filter((t) => t.stage === p.stage);
    const checks = journal.checkTrace.filter((t) => t.stage === p.stage);
    const plannedChecks = p.checks.filter((c) => c.after !== null);
    if (
      checks.length > plannedChecks.length ||
      checks.some((c, j) => {
        const expected = plannedChecks[j]!;
        const actual = observed.checks.find((x) => x.id === c.id);
        return (
          c.id !== expected.id ||
          c.after !== expected.after ||
          c.expected !== expected.expected ||
          c.statementSha256 !== expected.statementSha256 ||
          !actual ||
          actual.actual !== c.actual
        );
      }) ||
      (observed.result === "PASS" && checks.length !== plannedChecks.length)
    )
      throw Error("RELATIONAL_CHECK_BINDING");
    if (
      observed.stage !== p.stage ||
      observed.checks.length > p.checks.length ||
      observed.checks.some(
        (c, j) =>
          c.id !== p.checks[j]!.id || c.expected !== p.checks[j]!.expected,
      ) ||
      (observed.result === "PASS" &&
        (observed.checks.length !== p.checks.length ||
          traces.length !== p.steps.length ||
          traces.some((t) => t.result !== "OK")))
    )
      throw Error("RELATIONAL_PLAN_TRACE_MISMATCH");
  }
  if (
    evidence.result === "PASS" &&
    (evidence.stages.length !== planned.length ||
      journal.sourceTrace.length !== ordered.length)
  )
    throw Error("RELATIONAL_PLAN_TRACE_MISMATCH");
  await guard.verify();
  return { bound: true, statements: journal.sourceTrace.length };
}
