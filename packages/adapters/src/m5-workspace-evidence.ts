import { classifyM5Execution } from "../../core/src/m5-execution.js";
import {
  postgresObjectObservations,
  boundM5Observations,
} from "../../core/src/m5-catalog.js";
import { reviewWorkspaceRehearsalSnapshots } from "./workspace-rehearsal-snapshot.js";
import { sha256 } from "../../core/src/rehearsal-contract.js";
import {
  buildWorkspacePlan,
  buildWorkspaceRecovery,
} from "./workspace-plan.js";
import {
  reviewBoundWorkspace,
  reviewIndependentWorkspace,
  reviewRecoveryWorkspace,
} from "./workspace-runtime-store.js";
import { readRuntimeJournal, rootGuard } from "./runtime-journal-store.js";
import { readIndependentJournal } from "./independent-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash, loadRuntimeConfig } from "./runtime-preflight.js";
import { exactRecord } from "../../core/src/rehearsal-contract.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import { evidenceDigest, sealM5Report } from "../../core/src/m5-evidence.js";

export async function reviewM5Workspace(
  root: string,
  project: string,
  draft: string,
  runInput: string,
  independent: boolean,
  selection?: string,
) {
  const runId = runtimeRunId(runInput),
    guard = await rootGuard(root);
  if (independent && selection) throw Error("M5_WORKSPACE_SELECTION");
  const { config, configSha256 } = await loadRuntimeConfig(
    guard.selected,
    draft,
  );
  const filename =
    (independent ? "workspace-independent-binding-" : "workspace-binding-") +
    runId +
    ".json";
  const raw = await readLocalJson(guard.selected, filename, 8192);
  const binding = exactRecord(raw.value, [
    "schemaVersion",
    "kind",
    "runId",
    "parentRunId",
    "planSha256",
    "targetSha256",
    "executionSha256",
    "configSha256",
  ]);
  const parentId = runtimeRunId(binding.parentRunId);
  const recoveryPlan = selection
    ? await buildWorkspaceRecovery(guard.selected, project, selection)
    : null;
  const plan = recoveryPlan
    ? [recoveryPlan.up, recoveryPlan.down, recoveryPlan.forward].find(
        (p) => p.planSha256 === binding.planSha256,
      )
    : await buildWorkspacePlan(guard.selected, project);
  if (!plan) throw Error("M5_WORKSPACE_SELECTION");
  if (
    binding.schemaVersion !== 1 ||
    binding.kind !==
      (independent
        ? "workspace-independent-binding"
        : "workspace-runtime-binding") ||
    binding.runId !== runId ||
    binding.planSha256 !== plan.planSha256 ||
    binding.configSha256 !== configSha256 ||
    config.engine.version !== plan.manifest.version
  )
    throw Error("M5_WORKSPACE_BINDING");
  const review = () =>
    independent
      ? reviewIndependentWorkspace(guard.selected, project, runId)
      : selection
        ? reviewRecoveryWorkspace(guard.selected, project, selection, runId)
        : reviewBoundWorkspace(guard.selected, plan, runId);
  const run = await review();
  const parent = independent
    ? await readIndependentJournal(guard.selected, parentId)
    : await readRuntimeJournal(guard.selected, parentId);
  if (
    !run.parentMatched ||
    run.parentChainSha256 !== parent.chainSha256 ||
    parent.configSha256 !== configSha256
  )
    throw Error("M5_WORKSPACE_PARENT");
  const sourceSha256 = evidenceDigest(
    plan.manifest.sources.map((s) => [s.ordinal, s.sha256]),
  );
  const specs = [
    ...(plan.m4?.checkpoints ?? []).flatMap((point) => [
      ...point.checks.map((check) => ({
        id: check.id,
        expected: check.expected,
        semanticSha256: evidenceDigest([
          point.id,
          point.after,
          check.sql,
          check.projection ?? null,
          check.bound ?? null,
          check.lockProbe ?? null,
        ]),
      })),
      ...(point.comparison
        ? [
            {
              id: point.comparison.id,
              expected: 0,
              semanticSha256: evidenceDigest([point.id, point.comparison]),
            },
          ]
        : []),
    ]),
    ...(plan.invariants ?? []).map((check) => ({
      id: check.id,
      expected: check.expected,
      semanticSha256: evidenceDigest([
        "final",
        check.sql,
        check.projection ?? null,
        check.bound ?? null,
        check.lockProbe ?? null,
      ]),
    })),
  ];
  const assertions = specs.map((spec) => {
    const found = run.m4Checks?.find((c) => c.id === spec.id);
    if (found && found.expected !== spec.expected)
      throw Error("M5_WORKSPACE_ASSERTION");
    return {
      identitySha256: evidenceDigest([plan.manifest.stage, spec.id]),
      semanticSha256: spec.semanticSha256,
      sourceSha256,
      expected: spec.expected,
      actual: found?.actual ?? null,
      verdict: found?.result ?? "NOT_RUN",
    };
  });
  const snapshots = run.rehearsalSnapshots;
  const aggregateObservations = snapshots
    ? [
        {
          kind: "OBSERVED",
          identitySha256: evidenceDigest("before-schema"),
          metric: "schema-digest",
          value: snapshots.beforeSchemaSha256,
        },
        {
          kind: "OBSERVED",
          identitySha256: evidenceDigest("after-schema"),
          metric: "schema-digest",
          value: snapshots.afterSchemaSha256,
        },
        {
          kind: "OBSERVED",
          identitySha256: evidenceDigest("before-data"),
          metric: "data-digest",
          value: snapshots.beforeDataSha256,
        },
        {
          kind: "OBSERVED",
          identitySha256: evidenceDigest("after-data"),
          metric: "data-digest",
          value: snapshots.afterDataSha256,
        },
      ].filter((o) => o.value !== null)
    : [];
  const rawSnapshots = snapshots
    ? await reviewWorkspaceRehearsalSnapshots(
        guard.selected,
        {
          runId,
          planSha256: plan.planSha256,
          targetSha256: sha256(binding.targetSha256),
        },
        run.chainSha256,
      )
    : null;
  const observationSet = boundM5Observations([
    ...aggregateObservations,
    ...(rawSnapshots?.before.snapshot
      ? postgresObjectObservations(
          rawSnapshots.before.snapshot,
          plan.manifest.stage,
          "before",
        )
      : []),
    ...(rawSnapshots?.after.snapshot
      ? postgresObjectObservations(
          rawSnapshots.after.snapshot,
          plan.manifest.stage,
          "after",
        )
      : []),
  ]);
  const completed =
    !parent.interrupted &&
    !run.pending &&
    !run.unknown &&
    assertions.length > 0 &&
    assertions.every((a) => a.verdict === "PASS" || a.verdict === "FAIL");
  const result =
    assertions.some((a) => a.verdict === "FAIL") || run.claimedResult === "FAIL"
      ? "FAIL"
      : run.parentClaimedResult === "PASS" &&
          (!completed ||
            !run.parentClean ||
            !snapshots ||
            assertions.some((a) => a.verdict !== "PASS"))
        ? "INCONCLUSIVE"
        : run.parentClaimedResult;
  const execution = classifyM5Execution({
    outcome: result,
    terminal: !parent.interrupted,
    assertionsComplete: completed,
    cancelled: parent.cancelled === true,
    cleaned: run.parentClean,
  });
  const recovery =
    independent &&
    "snapshotsMatch" in run &&
    run.snapshotsMatch &&
    run.parentClean &&
    "backupTransfer" in run &&
    run.backupTransfer?.result === "PASS"
      ? "VERIFIED"
      : "UNVERIFIED";
  const timed =
    typeof parent.startedAt === "string" && typeof parent.lastAt === "string";
  const envelope = sealM5Report({
    schemaVersion: 2,
    kind: "persistivo-run-evidence",
    runId,
    projectSha256: hash(guard.selected),
    engine: "postgresql",
    version: plan.manifest.version,
    configSha256: evidenceDigest([plan.manifest.projectSha256, configSha256]),
    sourceSha256,
    fixtureSha256: evidenceDigest([
      config.fixture,
      config.commerceFixture ?? null,
    ]),
    planSha256: plan.planSha256,
    scopeSha256: evidenceDigest([config, plan.manifest.stage, independent]),
    policySha256: evidenceDigest([
      plan.manifest.policy,
      plan.manifest.invariantsSha256 ?? null,
      plan.manifest.m4Sha256 ?? null,
    ]),
    adapterVersion: "m5-v1",
    targetKind: "owned-disposable",
    startedAt: timed ? parent.startedAt : null,
    finishedAt: timed && !parent.interrupted ? parent.lastAt : null,
    journalSha256: evidenceDigest([
      run.chainSha256,
      parent.chainSha256,
      hash(raw.bytes),
    ]),
    executionStatus: execution.executionStatus,
    outcome: execution.outcome,
    cleanup: run.parentClean ? "CLEANED" : "UNKNOWN",
    recovery,
    assertions,
    findings: [],
    observations: observationSet.rows,
    omissions: [
      "STATIC_FINDINGS_OMITTED",
      ...(timed && !parent.interrupted ? [] : ["TIME_UNKNOWN"]),
      ...(execution.executionStatus === "COMPLETED" ? [] : ["PARTIAL_RUN"]),
      ...(rawSnapshots?.completeness === "SUPPORTED_SUBSET" &&
      !observationSet.omitted
        ? []
        : ["OBSERVATIONS_OMITTED"]),
    ],
  });
  if (
    (!selection &&
      (await buildWorkspacePlan(guard.selected, project)).planSha256 !==
        plan.planSha256) ||
    (selection &&
      evidenceDigest(
        await buildWorkspaceRecovery(guard.selected, project, selection),
      ) !== evidenceDigest(recoveryPlan)) ||
    (await loadRuntimeConfig(guard.selected, draft)).configSha256 !==
      configSha256 ||
    hash((await readLocalJson(guard.selected, filename, 8192)).bytes) !==
      hash(raw.bytes)
  )
    throw Error("M5_WORKSPACE_CHANGED");
  const latest = await review();
  if (evidenceDigest(latest) !== evidenceDigest(run))
    throw Error("M5_WORKSPACE_CHANGED");
  await guard.verify();
  return envelope;
}
