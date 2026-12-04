import {
  relationalObjectObservations,
  boundM5Observations,
} from "../../core/src/m5-catalog.js";
import { lstat, realpath } from "node:fs/promises";
import { join } from "node:path";
import { classifyM5Execution } from "../../core/src/m5-execution.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import { pathOk, type FindingTarget } from "./finding-targets.js";
import { readRelationalEvidence } from "./relational-evidence.js";
import { reviewRelationalJournal } from "./relational-journal.js";
import { rootGuard, readRuntimeJournal } from "./runtime-journal-store.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { readRuntimeEvidence } from "./runtime-evidence-store.js";
import { checkIds } from "../../core/src/runtime-evidence.js";
import { readEngineDirectoryReview } from "./engine-analysis.js";
import { RULE_VERSION } from "../../core/src/risk-rules.js";
import { riskDescriptor } from "../../core/src/risk-descriptors.js";
import { hash, loadRuntimeConfig } from "./runtime-preflight.js";
import { sha256 } from "../../core/src/rehearsal-contract.js";
import {
  evidenceDigest,
  sealM5Report,
  importM5Report,
  type M5Outcome,
} from "../../core/src/m5-evidence.js";

// Only project-bound, journal-reconciled data; no SQL, paths, row values or native errors.
export async function reviewM5RelationalRun(root: string, runId: string) {
  const guard = await rootGuard(root);
  runtimeRunId(runId);
  const exists = await lstat(
    join(guard.selected, "relational-evidence-" + runId + ".json"),
  ).then(
    () => true,
    (error) => {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "ENOENT"
      )
        return false;
      throw error;
    },
  );
  if (!exists) return reviewM5PartialRelationalRun(guard.selected, runId);
  const reviewed = await readRelationalEvidence(guard.selected, runId);
  const e = reviewed.evidence;
  const journal = await reviewRelationalJournal(guard.selected, runId);
  if (journal.chainSha256 !== e.chainSha256) throw Error("M5_JOURNAL_CHANGED");
  const assertions = [];
  let fixtureSha256: string | null = null,
    policySha256: string | null = null,
    scopeSha256: string | null = null;
  if (reviewed.planBinding.bound && journal.planArtifactSha256) {
    const raw = await readLocalJson(
      guard.selected,
      "relational-plan-" + runId + ".json",
      262144,
    );
    if (hash(raw.bytes) !== journal.planArtifactSha256)
      throw Error("M5_PLAN_CHANGED");
    const plan = raw.value as {
      fixtureSha256: string | null;
      m4PolicySha256?: string;
      stages: {
        stage: string;
        checks: {
          id: string;
          expected: number;
          statementSha256: string;
          after?: number;
        }[];
      }[];
    };
    fixtureSha256 =
      plan.fixtureSha256 === null
        ? evidenceDigest(["no-generated-fixture"])
        : sha256(plan.fixtureSha256);
    policySha256 = evidenceDigest([
      "relational-plan-evidence-v1",
      plan.m4PolicySha256 ?? null,
    ]);
    scopeSha256 = evidenceDigest([
      e.engine,
      e.version,
      e.image,
      plan.stages.map((s) => s.stage),
      reviewed.rehearsalSnapshots.map((s) => [
        s.stage,
        s.before?.catalog.scopeSha256 ?? null,
        s.after?.catalog.scopeSha256 ?? null,
      ]),
    ]);
    for (const stage of plan.stages) {
      const observed = e.stages.find((s) => s.stage === stage.stage);
      for (const check of stage.checks) {
        const actual = observed?.checks.find((c) => c.id === check.id);
        assertions.push({
          identitySha256: evidenceDigest([stage.stage, check.id]),
          semanticSha256: sha256(check.statementSha256),
          sourceSha256: e.sourceSha256,
          expected: check.expected,
          actual: actual?.actual ?? null,
          verdict: actual?.result ?? "NOT_RUN",
        });
      }
    }
  }
  const outcome: M5Outcome = e.result === "NOT RUN" ? "NOT_RUN" : e.result;
  const { executionStatus, outcome: result } = classifyM5Execution({
    outcome,
    terminal: journal.terminal,
    assertionsComplete:
      assertions.length > 0 &&
      assertions.every((a) => a.verdict === "PASS" || a.verdict === "FAIL"),
    cancelled: journal.cancelled === true,
    cleaned: e.cleanup === "CLEANED",
  });
  const observationSet = boundM5Observations([
    ...e.stages.flatMap((stage) => [
      ...(stage.schemaSha256
        ? [
            {
              kind: "OBSERVED",
              identitySha256: evidenceDigest([stage.stage, "schema"]),
              metric: "schema-digest",
              value: stage.schemaSha256,
            },
          ]
        : []),
      ...(stage.dataSha256
        ? [
            {
              kind: "OBSERVED",
              identitySha256: evidenceDigest([stage.stage, "data"]),
              metric: "data-digest",
              value: stage.dataSha256,
            },
          ]
        : []),
    ]),
    ...reviewed.rehearsalSnapshots.flatMap((s) => [
      ...(s.before
        ? relationalObjectObservations(s.before.catalog, s.stage, "before")
        : []),
      ...(s.after
        ? relationalObjectObservations(s.after.catalog, s.stage, "after")
        : []),
    ]),
    ...e.stages.map((s) => ({
      kind: "OBSERVED",
      identitySha256: evidenceDigest([s.stage, "elapsed"]),
      metric: "elapsed-ms",
      value: s.elapsedMs,
    })),
  ]);
  const envelope = sealM5Report({
    schemaVersion: 2,
    kind: "persistivo-run-evidence",
    runId: e.runId,
    projectSha256: hash(guard.selected),
    engine: e.engine,
    version: e.version,
    configSha256: e.sourceSha256,
    sourceSha256: e.sourceSha256,
    fixtureSha256,
    planSha256: e.planSha256,
    scopeSha256,
    policySha256,
    adapterVersion: "m5-v1",
    targetKind: e.targetSha256 ? "owned-disposable" : "none",
    startedAt: journal.startedAt ?? null,
    finishedAt: journal.terminal ? (journal.lastAt ?? null) : null,
    journalSha256: e.chainSha256,
    executionStatus,
    outcome: result,
    cleanup: e.cleanup,
    recovery: e.backupVerified ? "VERIFIED" : "UNVERIFIED",
    assertions,
    findings: [],
    observations: observationSet.rows,
    omissions: [
      ...(journal.startedAt && journal.terminal && journal.lastAt
        ? []
        : ["TIME_UNKNOWN"]),
      "STATIC_FINDINGS_OMITTED",
      ...(observationSet.omitted ||
      !reviewed.rehearsalSnapshots.length ||
      reviewed.rehearsalSnapshots.some(
        (s) => s.completeness !== "SUPPORTED_SUBSET",
      )
        ? ["OBSERVATIONS_OMITTED"]
        : []),
      ...(fixtureSha256 ? [] : ["FIXTURE_UNKNOWN"]),
      ...(policySha256 ? [] : ["POLICY_UNKNOWN"]),
      ...(scopeSha256 ? [] : ["SCOPE_UNKNOWN"]),
      ...(executionStatus === "COMPLETED" ? [] : ["PARTIAL_RUN"]),
    ],
  });
  const latest = await readRelationalEvidence(guard.selected, runId);
  if (evidenceDigest(latest) !== evidenceDigest(reviewed))
    throw Error("M5_JOURNAL_CHANGED");
  await guard.verify();
  return envelope;
}
export async function readM5Report(root: string, filename: string) {
  const guard = await rootGuard(root);
  const raw = await readLocalJson(guard.selected, filename, 262144);
  const report = importM5Report(raw.value);
  await guard.verify();
  return { report: report.report, sha256: report.sha256 };
}

export async function reviewM5RuntimeRun(
  root: string,
  runId: string,
  draft: string,
) {
  const guard = await rootGuard(root);
  const { config, configSha256 } = await loadRuntimeConfig(
    guard.selected,
    draft,
  );
  runtimeRunId(runId);
  const artifact = "runtime-evidence-" + runId + ".json";
  const exists = await lstat(join(guard.selected, artifact)).then(
    () => true,
    (error) => {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "ENOENT"
      )
        return false;
      throw error;
    },
  );
  if (!exists) {
    const journal = await readRuntimeJournal(guard.selected, runId);
    if (journal.configSha256 !== configSha256) throw Error("M5_CONFIG_CHANGED");
    const terminal = !journal.interrupted;
    const execution = classifyM5Execution({
      outcome: journal.claimedResult,
      terminal,
      assertionsComplete: false,
      cancelled: journal.cancelled === true,
      cleaned: journal.claimedCleanup === "CLEANED",
    });
    const result = sealM5Report({
      schemaVersion: 2,
      kind: "persistivo-run-evidence",
      runId,
      projectSha256: hash(guard.selected),
      engine: "postgresql",
      version: config.engine.version,
      configSha256,
      sourceSha256: null,
      fixtureSha256: evidenceDigest([
        config.fixture,
        config.commerceFixture ?? null,
      ]),
      planSha256: journal.planSha256,
      scopeSha256: evidenceDigest([
        config,
        "same-owned-container-distinct-database",
      ]),
      policySha256: evidenceDigest("postgres16-linux-probe-v2"),
      adapterVersion: "m5-v1",
      targetKind: journal.targetSha256 ? "owned-disposable" : "none",
      startedAt: journal.startedAt,
      finishedAt: terminal ? journal.lastAt : null,
      journalSha256: journal.chainSha256,
      executionStatus: execution.executionStatus,
      outcome: execution.outcome,
      cleanup: journal.claimedCleanup,
      recovery: "UNVERIFIED",
      assertions: [],
      findings: [],
      observations: [],
      omissions: [
        "SOURCE_UNKNOWN",
        "STATIC_FINDINGS_OMITTED",
        "OBSERVATIONS_OMITTED",
        "TERMINAL_EVIDENCE_MISSING",
        "PARTIAL_RUN",
        ...(terminal ? [] : ["TIME_UNKNOWN"]),
        ...(journal.planSha256 ? [] : ["PLAN_UNKNOWN"]),
      ],
    });
    if (
      (await readRuntimeJournal(guard.selected, runId)).chainSha256 !==
        journal.chainSha256 ||
      (await loadRuntimeConfig(guard.selected, draft)).configSha256 !==
        configSha256
    )
      throw Error("M5_EVIDENCE_CHANGED");
    if (
      await lstat(join(guard.selected, artifact)).then(
        () => true,
        (error) => {
          if (
            error &&
            typeof error === "object" &&
            "code" in error &&
            error.code === "ENOENT"
          )
            return false;
          throw error;
        },
      )
    )
      throw Error("M5_EVIDENCE_CHANGED");
    await guard.verify();
    return result;
  }
  const e = await readRuntimeEvidence(guard.selected, runId);
  if (e.configSha256 !== configSha256) throw Error("M5_CONFIG_CHANGED");
  const { executionStatus, outcome } = classifyM5Execution({
    outcome: e.result,
    terminal: true,
    assertionsComplete: e.checks.length === checkIds.length,
    cancelled: e.cancelled,
    cleaned: e.cleanup === "CLEANED",
  });
  const assertions = checkIds.map((id) => {
    const observed = e.checks.find((c) => c.id === id);
    return {
      identitySha256: evidenceDigest(id),
      semanticSha256: evidenceDigest([e.policyVersion, id]),
      sourceSha256: null,
      expected: 1,
      actual: observed ? (observed.result === "PASS" ? 1 : 0) : null,
      verdict: observed?.result ?? "NOT_RUN",
    };
  });
  const envelope = sealM5Report({
    schemaVersion: 2,
    kind: "persistivo-run-evidence",
    runId,
    projectSha256: hash(guard.selected),
    engine: "postgresql",
    version: config.engine.version,
    configSha256,
    sourceSha256: null,
    fixtureSha256: evidenceDigest([
      config.fixture,
      config.commerceFixture ?? null,
    ]),
    planSha256: e.planSha256,
    scopeSha256: evidenceDigest([config, e.backupScope]),
    policySha256: evidenceDigest(e.policyVersion),
    adapterVersion: "m5-v1",
    targetKind: "owned-disposable",
    startedAt: e.startedAt,
    finishedAt: e.lastAt,
    journalSha256: e.chainSha256,
    executionStatus,
    outcome,
    cleanup: e.cleanup,
    recovery: "UNVERIFIED",
    assertions,
    findings: [],
    observations: [
      {
        kind: "OBSERVED",
        identitySha256: evidenceDigest("elapsed"),
        metric: "elapsed-ms",
        value: e.elapsedMs,
      },
    ],
    omissions: [
      "SOURCE_UNKNOWN",
      "STATIC_FINDINGS_OMITTED",
      ...(e.planSha256 ? [] : ["PLAN_UNKNOWN"]),
      ...(executionStatus === "COMPLETED" ? [] : ["PARTIAL_RUN"]),
    ],
  });
  const latest = await readRuntimeEvidence(guard.selected, runId);
  if (
    latest.evidenceSha256 !== e.evidenceSha256 ||
    (await loadRuntimeConfig(guard.selected, draft)).configSha256 !==
      configSha256
  )
    throw Error("M5_EVIDENCE_CHANGED");
  await guard.verify();
  return envelope;
}

export async function reviewM5StaticProject(
  root: string,
  engine: string,
  version: string,
  directory: string,
  onTargets?: (targets: readonly (FindingTarget | null)[]) => void,
) {
  const guard = await rootGuard(root);
  const { report, verify } = await readEngineDirectoryReview(
    guard.selected,
    engine,
    version,
    directory,
  );
  const projectSha256 = hash(guard.selected),
    scopeSha256 = evidenceDigest([
      report.profile.family,
      report.profile.version,
      hash(directory),
    ]),
    sourceSha256 = evidenceDigest(
      report.migrations.map((m) => [m.ordinal, m.sha256]),
    );
  const targets = new Map<string, FindingTarget | null>();
  const all = [];
  for (const m of report.migrations) {
    if (!pathOk(m.relativePath)) throw Error("M5_SOURCE_PATH");
    const path = join(guard.selected, m.relativePath);
    if ((await realpath(path)) !== path) throw Error("M5_SOURCE_CHANGED");
    const bytes = await readBounded(path, m.bytes);
    if (hash(bytes) !== m.sha256) throw Error("M5_SOURCE_CHANGED");
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(bytes);
    for (const f of m.findings) {
      const descriptor = riskDescriptor(f);
      if (!descriptor) throw Error("M5_UNKNOWN_RULE");
      const identitySha256 = evidenceDigest([
        m.ordinal,
        m.sha256,
        f.id,
        f.rationale,
        f.line,
        f.column,
      ]);
      targets.set(
        identitySha256,
        pathOk(m.relativePath) && f.sourceHash === m.sha256
          ? {
              relativePath: m.relativePath,
              sha256: m.sha256,
              bytes: m.bytes,
              line: f.line,
              column: f.column,
            }
          : null,
      );
      if (
        f.sourceHash !== m.sha256 ||
        f.span.start < 0 ||
        f.span.end > text.length ||
        f.span.end <= f.span.start
      )
        throw Error("M5_SOURCE_SPAN");
      all.push({
        kind: "STATIC_RISK",
        identitySha256,
        sourceSha256: m.sha256,
        sourceIdentitySha256: hash(m.relativePath),
        semanticSha256: hash(text.slice(f.span.start, f.span.end)),
        id: descriptor.id,
        severity: descriptor.severity,
        rationale: descriptor.rationale,
        ruleVersion: descriptor.ruleVersion,
        line: f.line,
        column: f.column,
      });
    }
  }
  const unique = [...new Map(all.map((f) => [f.identitySha256, f])).values()];
  const envelope = sealM5Report({
    schemaVersion: 2,
    kind: "persistivo-run-evidence",
    runId: evidenceDigest([
      projectSha256,
      scopeSha256,
      sourceSha256,
      RULE_VERSION,
    ]).slice(0, 32),
    projectSha256,
    engine: report.profile.family,
    version: report.profile.version,
    configSha256: scopeSha256,
    sourceSha256,
    fixtureSha256: null,
    planSha256: null,
    scopeSha256,
    policySha256: evidenceDigest(RULE_VERSION),
    adapterVersion: "m5-v1",
    targetKind: "none",
    startedAt: null,
    finishedAt: null,
    journalSha256: null,
    executionStatus: "NOT_RUN",
    outcome: "INCONCLUSIVE",
    cleanup: "NOT_REQUIRED",
    recovery: "NOT_REQUIRED",
    assertions: [],
    findings: unique.slice(0, 256),
    observations: [],
    omissions: [
      "FIXTURE_UNKNOWN",
      "PLAN_UNKNOWN",
      "TIME_UNKNOWN",
      "JOURNAL_UNBOUND",
      "PARTIAL_RUN",
      ...(unique.length > 256 || all.length !== unique.length
        ? ["STATIC_FINDINGS_OMITTED"]
        : []),
      ...(!report.migrations.length ||
      report.profile.versionStatus !== "candidate" ||
      report.duplicates.length ||
      report.gaps.length ||
      report.migrations.some(
        (m) =>
          m.inspection.status !== "partial" ||
          m.inspection.statements.some((s) => s.kind === "unsupported"),
      )
        ? ["STATIC_SCOPE_INCOMPLETE"]
        : []),
    ],
  });
  await verify();
  await guard.verify();
  onTargets?.(
    envelope.report.findings.map((f) => targets.get(f.identitySha256) ?? null),
  );
  return envelope;
}

/** Migration of a validated legacy offline report. It has no historical project or runtime binding. */
export async function migrateM5OfflineReport(
  root: string,
  file: string,
  expectedSha256: string,
) {
  const guard = await rootGuard(root);
  const { loadOfflineEvidence } = await import("./evidence-analysis.js");
  const { evidence: e, inputSha256 } = await loadOfflineEvidence(
    guard.selected,
    file,
    sha256(expectedSha256),
  );
  const findings = e.sources.flatMap((s) =>
    s.staticFindings.map((f) => {
      const descriptor = riskDescriptor({ ...f, ruleVersion: e.ruleVersion });
      if (!descriptor) throw Error("M5_UNKNOWN_LEGACY_RULE");
      return {
        kind: "STATIC_RISK",
        identitySha256: evidenceDigest([
          s.sourceId,
          s.sha256,
          f.id,
          f.rationale,
          f.line,
          f.column,
        ]),
        sourceSha256: s.sha256,
        id: descriptor.id,
        severity: descriptor.severity,
        rationale: descriptor.rationale,
        ruleVersion: descriptor.ruleVersion,
        line: f.line,
        column: f.column,
      };
    }),
  );
  const unique = [
    ...new Map(findings.map((f) => [f.identitySha256, f])).values(),
  ];
  const result = sealM5Report({
    schemaVersion: 2,
    kind: "persistivo-run-evidence",
    runId: inputSha256.slice(0, 32),
    projectSha256: hash(guard.selected),
    engine: e.engine.family,
    version: e.engine.version,
    configSha256: null,
    sourceSha256: evidenceDigest(e.sources.map((s) => [s.ordinal, s.sha256])),
    fixtureSha256: null,
    planSha256: null,
    scopeSha256: null,
    policySha256: evidenceDigest(e.ruleVersion),
    adapterVersion: "m5-v1",
    targetKind: "none",
    startedAt: null,
    finishedAt: null,
    journalSha256: null,
    executionStatus: "NOT_RUN",
    outcome: "INCONCLUSIVE",
    cleanup: "NOT_REQUIRED",
    recovery: "NOT_REQUIRED",
    assertions: [],
    findings: unique.slice(0, 256),
    observations: [],
    omissions: [
      "LEGACY_VERSION",
      "CONFIG_UNKNOWN",
      "FIXTURE_UNKNOWN",
      "PLAN_UNKNOWN",
      "SCOPE_UNKNOWN",
      "TIME_UNKNOWN",
      "JOURNAL_UNBOUND",
      "PARTIAL_RUN",
      ...(findings.length > 256 || unique.length !== findings.length
        ? ["STATIC_FINDINGS_OMITTED"]
        : []),
    ],
  });
  await loadOfflineEvidence(guard.selected, file, expectedSha256);
  await guard.verify();
  return result;
}

// An interrupted or missing terminal artifact is never silently promoted to a completed run.
// Only observations already validated by the existing hash-chain reviewer are projected.
export async function reviewM5PartialRelationalRun(
  root: string,
  runId: string,
) {
  const guard = await rootGuard(root);
  const journal = await reviewRelationalJournal(
    guard.selected,
    runtimeRunId(runId),
  );
  if (!journal.engine || !journal.chainSha256 || !journal.planSha256)
    throw Error("M5_JOURNAL_UNBOUND");
  const sourceSha256 = journal.sourceTrace[0]?.sourceRef.sourceSha256 ?? null;
  const assertions = journal.checkTrace.map((c) => ({
    identitySha256: evidenceDigest([c.stage, c.id]),
    semanticSha256: c.statementSha256,
    sourceSha256,
    expected: c.expected,
    actual: c.actual,
    verdict:
      c.actual === null
        ? "INCONCLUSIVE"
        : c.actual === c.expected
          ? "PASS"
          : "FAIL",
  }));
  const result = journal.cancelled
    ? "CANCELLED"
    : journal.failed || journal.terminalResult === "FAIL"
      ? "FAIL"
      : journal.terminalResult === "BLOCKED"
        ? "BLOCKED"
        : "INCONCLUSIVE";
  const e = sealM5Report({
    schemaVersion: 2,
    kind: "persistivo-run-evidence",
    runId,
    projectSha256: hash(guard.selected),
    engine: journal.engine,
    version: null,
    configSha256: null,
    sourceSha256,
    fixtureSha256: null,
    planSha256: journal.planSha256,
    scopeSha256: null,
    policySha256: null,
    adapterVersion: "m5-v1",
    targetKind: journal.targetSha256 ? "owned-disposable" : "none",
    startedAt: journal.startedAt ?? null,
    finishedAt: journal.terminal ? (journal.lastAt ?? null) : null,
    journalSha256: journal.chainSha256,
    executionStatus: journal.cancelled ? "CANCELLED" : "PARTIAL",
    outcome: result,
    cleanup: journal.cleanup ?? "UNKNOWN",
    recovery: "UNVERIFIED",
    assertions: assertions.slice(0, 256),
    findings: [],
    observations: [],
    omissions: [
      "CONFIG_UNKNOWN",
      "VERSION_UNKNOWN",
      "FIXTURE_UNKNOWN",
      "SCOPE_UNKNOWN",
      "POLICY_UNKNOWN",
      "PARTIAL_RUN",
      "TERMINAL_EVIDENCE_MISSING",
      "STATIC_FINDINGS_OMITTED",
      "OBSERVATIONS_OMITTED",
      ...(sourceSha256 ? [] : ["SOURCE_UNKNOWN"]),
      ...(journal.startedAt && journal.terminal && journal.lastAt
        ? []
        : ["TIME_UNKNOWN"]),
    ],
  });
  if (
    (await reviewRelationalJournal(guard.selected, runId)).chainSha256 !==
    journal.chainSha256
  )
    throw Error("M5_JOURNAL_CHANGED");
  if (
    await lstat(
      join(guard.selected, "relational-evidence-" + runId + ".json"),
    ).then(
      () => true,
      (error) => {
        if (
          error &&
          typeof error === "object" &&
          "code" in error &&
          error.code === "ENOENT"
        )
          return false;
        throw error;
      },
    )
  )
    throw Error("M5_EVIDENCE_CHANGED");
  await guard.verify();
  return e;
}
