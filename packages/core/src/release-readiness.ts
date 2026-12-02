import { exactRecord, sha256 } from "./rehearsal-contract.js";
import { runtimeRunId } from "./runtime-journal.js";
const fail = (): never => {
  throw Error("INVALID_RELEASE_DOSSIER");
};
const file = (v: unknown) =>
  typeof v === "string" && /^[A-Za-z0-9_-]{1,80}\.json$/.test(v) ? v : fail();
function artifact(v: unknown) {
  if (v === null) return null;
  const r = exactRecord(v, ["file", "sha256"]);
  return { file: file(r.file), sha256: sha256(r.sha256) };
}
export function parseReleaseDossier(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "project",
    "offlineReportSha256",
    "policy",
    "draft",
    "suite",
    "statement",
  ]);
  if (r.schemaVersion !== 1 || r.kind !== "release-dossier") return fail();
  const project = artifact(r.project);
  if (!project) return fail();
  const policy = artifact(r.policy),
    draft = artifact(r.draft),
    suite = artifact(r.suite);
  if ((suite || r.statement !== null) && !draft) return fail();
  let statement: null | {
    runId: string;
    chainSha256: string;
    bindingSha256: string;
  } = null;
  if (r.statement !== null) {
    const s = exactRecord(r.statement, [
      "runId",
      "chainSha256",
      "bindingSha256",
    ]);
    statement = {
      runId: runtimeRunId(s.runId),
      chainSha256: sha256(s.chainSha256),
      bindingSha256: sha256(s.bindingSha256),
    };
  }
  const paths = [project, policy, draft, suite]
    .filter((x) => x !== null)
    .map((x) => x.file.toLowerCase());
  if (new Set(paths).size !== paths.length) return fail();
  return {
    schemaVersion: 1 as const,
    kind: "release-dossier" as const,
    project,
    offlineReportSha256: sha256(r.offlineReportSha256),
    policy,
    draft,
    suite,
    statement,
  };
}
export const readinessIds = [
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
] as const;
export type ReadinessId = (typeof readinessIds)[number];
export type GateState =
  | "MATCHED"
  | "BLOCKED"
  | "INCONSISTENT"
  | "NOT_RUN"
  | "UNVERIFIED";
export type ReadinessCheck = { id: ReadinessId; state: GateState };
export function summarizeReadiness(rows: readonly ReadinessCheck[]) {
  if (
    rows.length !== readinessIds.length ||
    rows.some(
      (r, i) =>
        r.id !== readinessIds[i] ||
        ![
          "MATCHED",
          "BLOCKED",
          "INCONSISTENT",
          "NOT_RUN",
          "UNVERIFIED",
        ].includes(r.state),
    )
  )
    return fail();
  // "MATCHED" is a deterministic local consistency check, not proof of origin.
  const counts = {
    matched: 0,
    blocked: 0,
    inconsistent: 0,
    notRun: 0,
    unverified: 0,
  };
  for (const r of rows) {
    if (r.state === "MATCHED") counts.matched++;
    else if (r.state === "BLOCKED") counts.blocked++;
    else if (r.state === "INCONSISTENT") counts.inconsistent++;
    else if (r.state === "NOT_RUN") counts.notRun++;
    else counts.unverified++;
  }
  return {
    checks: rows.map((r) => ({ ...r })),
    counts,
    verdict:
      counts.blocked || counts.inconsistent
        ? ("BLOCKED" as const)
        : ("INCONCLUSIVE" as const),
    release: "INCONCLUSIVE" as const,
    publicationAuthorized: false as const,
    executable: false as const,
    provenance: "local-unverified" as const,
  };
}
export type Readiness = ReturnType<typeof summarizeReadiness>;
export function readinessMarkdown(r: Readiness) {
  return [
    "# Persistivo release dossier (unverified)",
    "",
    "Release: INCONCLUSIVE. No publication or execution authority.",
    "",
    "| Gate | Local evidence status |",
    "| --- | --- |",
    ...r.checks.map((c) => "| " + c.id + " | " + c.state + " |"),
    "",
    "MATCHED means local consistency, not authenticated evidence.",
    "",
  ].join("\n");
}
export function readinessJUnit(r: Readiness) {
  const cases = r.checks.map(
    (c) =>
      '<testcase classname="persistivo.release.review" name="' +
      c.id +
      '">' +
      (c.state === "MATCHED"
        ? ""
        : c.state === "INCONSISTENT"
          ? '<failure message="inconsistent local evidence"/>'
          : c.state === "BLOCKED"
            ? '<failure message="blocked gate"/>'
            : '<skipped message="' + c.state + '"/>') +
      "</testcase>",
  );
  cases.push(
    '<testcase classname="persistivo.release.gate" name="publication"><error message="release not authorized"/></testcase>',
  );
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="persistivo.release.unverified" tests="' +
    cases.length +
    '" failures="' +
    (r.counts.blocked + r.counts.inconsistent) +
    '" skipped="' +
    (r.counts.notRun + r.counts.unverified) +
    '" errors="1">' +
    cases.join("") +
    "</testsuite>\n"
  );
}

export function parseReleaseSelection(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "project",
    "policy",
    "draft",
    "suite",
    "statementRunId",
  ]);
  if (r.schemaVersion !== 1 || r.kind !== "release-selection") return fail();
  const project = file(r.project),
    policy = r.policy === null ? null : file(r.policy),
    draft = r.draft === null ? null : file(r.draft),
    suite = r.suite === null ? null : file(r.suite),
    statementRunId =
      r.statementRunId === null ? null : runtimeRunId(r.statementRunId);
  if ((suite || statementRunId) && !draft) return fail();
  const names = [project, policy, draft, suite]
    .filter((x) => x !== null)
    .map((x) => x.toLowerCase());
  if (new Set(names).size !== names.length) return fail();
  return { project, policy, draft, suite, statementRunId };
}
