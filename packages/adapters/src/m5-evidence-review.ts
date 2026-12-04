import { readRelationalEvidence } from "./relational-evidence.js";
import { reviewRelationalJournal } from "./relational-journal.js";
import { rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { sha256 } from "../../core/src/rehearsal-contract.js";
import { evidenceDigest, sealM5Report, importM5Report, type M5Outcome } from "../../core/src/m5-evidence.js";

// Only project-bound, journal-reconciled data; no SQL, paths, row values or native errors.
export async function reviewM5RelationalRun(root: string, runId: string) {
  const guard = await rootGuard(root);
  const reviewed = await readRelationalEvidence(guard.selected, runId);
  const e = reviewed.evidence;
  const journal = await reviewRelationalJournal(guard.selected, runId);
  if (journal.chainSha256 !== e.chainSha256) throw Error("M5_JOURNAL_CHANGED");
  const assertions = [];
  let fixtureSha256: string | null = null, policySha256: string | null = null, scopeSha256: string | null = null;
  if (reviewed.planBinding.bound && journal.planArtifactSha256) {
    const raw = await readLocalJson(guard.selected, "relational-plan-" + runId + ".json", 262144);
    if (hash(raw.bytes) !== journal.planArtifactSha256) throw Error("M5_PLAN_CHANGED");
    const plan = raw.value as {fixtureSha256: string | null; m4PolicySha256?: string; stages: {stage: string; checks: {id: string; expected: number; statementSha256: string; after?: number}[]}[]};
    fixtureSha256 = plan.fixtureSha256 === null ? null : sha256(plan.fixtureSha256);
    policySha256 = plan.m4PolicySha256 ? sha256(plan.m4PolicySha256) : null;
    scopeSha256 = evidenceDigest([e.engine,e.version,e.image,plan.stages.map(s => s.stage)]);
    for (const stage of plan.stages) {
      const observed = e.stages.find(s => s.stage === stage.stage);
      for (const check of stage.checks) {
        const actual = observed?.checks.find(c => c.id === check.id);
        assertions.push({ identitySha256: evidenceDigest([stage.stage,check.id]), semanticSha256: sha256(check.statementSha256), sourceSha256: e.sourceSha256, expected: check.expected, actual: actual?.actual ?? null, verdict: actual?.result ?? "NOT_RUN" });
      }
    }
  }
  const executionStatus = e.result === "PASS" || e.result === "FAIL" ? (assertions.length && assertions.every(a => a.verdict !== "NOT_RUN") ? "COMPLETED" : "PARTIAL") : "PARTIAL";
  const outcome: M5Outcome = e.result === "NOT RUN" ? "NOT_RUN" : e.result;
  // A legacy successful runtime claim does not prove the M5 assertion scope.
  const result = outcome === "PASS" && executionStatus !== "COMPLETED" ? "INCONCLUSIVE" : outcome;
  const envelope = sealM5Report({schemaVersion:2,kind:"persistivo-run-evidence",runId:e.runId,projectSha256:hash(guard.selected),engine:e.engine,version:e.version,configSha256:null,sourceSha256:e.sourceSha256,fixtureSha256,planSha256:e.planSha256,scopeSha256,policySha256,adapterVersion:"m5-v1",targetKind:"owned-disposable",startedAt:null,finishedAt:null,journalSha256:e.chainSha256,executionStatus,outcome:result,cleanup:e.cleanup,recovery:e.backupVerified?"VERIFIED":"UNVERIFIED",assertions,omissions:["CONFIG_UNKNOWN","TIME_UNKNOWN","STATIC_FINDINGS_OMITTED","OBSERVATIONS_OMITTED",...(fixtureSha256?[]:["FIXTURE_UNKNOWN"]),...(policySha256?[]:["POLICY_UNKNOWN"]),...(scopeSha256?[]:["SCOPE_UNKNOWN"]),...(executionStatus==="COMPLETED"?[]:["PARTIAL_RUN"])]});
  const latest = await reviewRelationalJournal(guard.selected, runId);
  if (latest.chainSha256 !== e.chainSha256) throw Error("M5_JOURNAL_CHANGED");
  await guard.verify();
  return envelope;
}
export async function readM5Report(root: string, filename: string) {
  const guard = await rootGuard(root);
  const raw = await readLocalJson(guard.selected, filename, 262144);
  const report = importM5Report(raw.value);
  await guard.verify();
  return {report:report.report,sha256:report.sha256};
}
