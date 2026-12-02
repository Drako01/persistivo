import {
  parseReleaseSelection,
  parseReleaseDossier,
  summarizeReadiness,
  type GateState,
  type ReadinessId,
} from "../../core/src/release-readiness.js";
import { buildOfflineEvidence } from "../../core/src/offline-evidence.js";
import {
  parseWaiverPolicy,
  evaluateWaiverPolicy,
} from "../../core/src/waiver-contract.js";
import { analyzeProject } from "./metadata-analysis.js";
import { readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { hash, loadRuntimeConfig } from "./runtime-preflight.js";
import { reviewQualificationSuiteFile } from "./qualification-suite.js";
import { readBoundStatementJournal } from "./statement-binding.js";
export async function reviewReleaseDossier(root: string, file: string) {
  const { selected, verify } = await rootGuard(root),
    raw = await readLocalJson(selected, file, 8192),
    d = parseReleaseDossier(raw.value);
  if (
    [d.project, d.policy, d.draft, d.suite].some(
      (a) => a?.file.toLowerCase() === file.toLowerCase(),
    )
  )
    throw Error("RECURSIVE_DOSSIER");
  const checks: { id: ReadinessId; state: GateState }[] = [];
  const add = (id: ReadinessId, state: GateState) => checks.push({ id, state });
  const { project, report } = await analyzeProject(selected, d.project.file);
  const evidence = buildOfflineEvidence(report),
    offlineReportSha256 = hash(JSON.stringify(evidence));
  const sourceMatches =
    project.configSha256 === d.project.sha256 &&
    offlineReportSha256 === d.offlineReportSha256;
  add("source", sourceMatches ? "MATCHED" : "INCONSISTENT");
  let critical = evidence.summary.severity.critical,
    high = evidence.summary.severity.high,
    policyState: GateState = d.policy ? "INCONSISTENT" : "NOT_RUN";
  if (d.policy && sourceMatches) {
    try {
      const p = await readLocalJson(selected, d.policy.file, 1024 * 1024);
      if (hash(p.bytes) === d.policy.sha256) {
        const r = evaluateWaiverPolicy(
          report.migrations.flatMap((m) => m.findings),
          parseWaiverPolicy(p.value),
        );
        critical = r.open.critical;
        high = r.open.high;
        policyState = r.decisions.every((x) => x.status === "active")
          ? "MATCHED"
          : "BLOCKED";
      }
    } catch {}
  }
  add(
    "static-risk",
    !sourceMatches
      ? "INCONSISTENT"
      : critical ||
          high ||
          evidence.summary.unknownFiles ||
          evidence.summary.duplicateOrdinals ||
          evidence.summary.orderingGaps ||
          !evidence.summary.files
        ? "BLOCKED"
        : "MATCHED",
  );
  add("waiver-policy", policyState);
  let draftSha256: string | null = null;
  if (d.draft) {
    try {
      const p = await loadRuntimeConfig(selected, d.draft.file);
      if (
        p.configSha256 === d.draft.sha256 &&
        p.config.engine.version === project.config.version
      )
        draftSha256 = p.configSha256;
    } catch {}
  }
  add(
    "runtime-draft",
    d.draft ? (draftSha256 ? "MATCHED" : "INCONSISTENT") : "NOT_RUN",
  );
  let suiteState: GateState = d.suite ? "INCONSISTENT" : "NOT_RUN";
  if (d.suite && draftSha256) {
    try {
      const r = await reviewQualificationSuiteFile(selected, d.suite.file);
      if (r.inputSha256 === d.suite.sha256 && r.configSha256 === draftSha256)
        suiteState = r.claimsConsistent ? "UNVERIFIED" : "BLOCKED";
    } catch {}
  }
  add("docker-suite", suiteState);
  let statementState: GateState = d.statement ? "INCONSISTENT" : "NOT_RUN";
  if (d.statement && draftSha256) {
    try {
      const r = await readBoundStatementJournal(selected, d.statement.runId);
      if (
        r.chainSha256 === d.statement.chainSha256 &&
        r.bindingSha256 === d.statement.bindingSha256 &&
        r.configSha256 === draftSha256
      )
        statementState = r.claimsConsistent ? "UNVERIFIED" : "BLOCKED";
    } catch {}
  }
  add("statement-runtime", statementState);
  for (const id of [
    "installed-vsix",
    "extension-host",
    "ux-accessibility",
    "coverage",
    "performance",
    "engine-parity",
    "signed-provenance",
    "owner-release-approval",
  ] as const)
    add(id, "NOT_RUN");
  // Recheck explicitly bound files after the review. No claim of hostile directory atomicity.
  for (const a of [d.project, d.policy, d.draft, d.suite])
    if (a) {
      let matches = false;
      try {
        matches =
          hash((await readLocalJson(selected, a.file, 1024 * 1024)).bytes) ===
          a.sha256;
      } catch {}
      if (!matches) {
        const id =
          a === d.project
            ? "source"
            : a === d.policy
              ? "waiver-policy"
              : a === d.draft
                ? "runtime-draft"
                : "docker-suite";
        checks.find((r) => r.id === id)!.state = "INCONSISTENT";
      }
    }
  if (
    hash((await readLocalJson(selected, file, 8192)).bytes) !== hash(raw.bytes)
  )
    throw Error("DOSSIER_CHANGED");
  await verify();
  return {
    kind: "release-dossier-review" as const,
    inputSha256: hash(raw.bytes),
    offlineReportSha256,
    configSha256: project.configSha256,
    staticOpen: { critical, high, unknownFiles: evidence.summary.unknownFiles },
    ...summarizeReadiness(checks),
  };
}

export async function prepareReleaseDossier(root: string, file: string) {
  const { selected, verify } = await rootGuard(root),
    raw = await readLocalJson(selected, file, 8192),
    selection = parseReleaseSelection(raw.value);
  if (
    [
      selection.project,
      selection.policy,
      selection.draft,
      selection.suite,
    ].some((a) => a?.toLowerCase() === file.toLowerCase())
  )
    throw Error("RECURSIVE_DOSSIER");
  const { project, report } = await analyzeProject(selected, selection.project);
  const artifact = async (name: string | null, max: number) =>
    name
      ? {
          file: name,
          sha256: hash((await readLocalJson(selected, name, max)).bytes),
        }
      : null;
  const policy = await artifact(selection.policy, 1024 * 1024),
    draft = await artifact(selection.draft, 16384),
    suite = await artifact(selection.suite, 8192);
  const r = selection.statementRunId
    ? await readBoundStatementJournal(selected, selection.statementRunId)
    : null;
  const dossier = parseReleaseDossier({
    schemaVersion: 1,
    kind: "release-dossier",
    project: { file: selection.project, sha256: project.configSha256 },
    offlineReportSha256: hash(JSON.stringify(buildOfflineEvidence(report))),
    policy,
    draft,
    suite,
    statement: r
      ? {
          runId: r.runId,
          chainSha256: r.chainSha256,
          bindingSha256: r.bindingSha256,
        }
      : null,
  });
  for (const a of [dossier.project, policy, draft, suite])
    if (
      a &&
      hash((await readLocalJson(selected, a.file, 1024 * 1024)).bytes) !==
        a.sha256
    )
      throw Error("DOSSIER_SOURCE_CHANGED");
  if (
    hash((await readLocalJson(selected, file, 8192)).bytes) !== hash(raw.bytes)
  )
    throw Error("DOSSIER_SELECTION_CHANGED");
  await verify();
  return dossier;
}
