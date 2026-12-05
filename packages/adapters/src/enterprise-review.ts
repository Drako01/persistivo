import { readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { hash } from "./runtime-preflight.js";
import { verifyOrganizationPolicy } from "./enterprise-policy.js";
import { reviewEnterprisePortfolio } from "../../core/src/enterprise-intelligence.js";

export async function enterpriseReview(root:string,portfolio:string,policy:string){
  const guard=await rootGuard(root);
  const a=await readLocalJson(guard.selected,portfolio,1024*1024);
  const b=await readLocalJson(guard.selected,policy,16384);
  const parsed=verifyOrganizationPolicy(b.value);
  const result=reviewEnterprisePortfolio(a.value,parsed);
  const portfolioSha256=hash(a.bytes),inputPolicySha256=hash(b.bytes);
  await guard.verify();
  if(hash((await readLocalJson(guard.selected,portfolio,1024*1024)).bytes)!==portfolioSha256||
    hash((await readLocalJson(guard.selected,policy,16384)).bytes)!==inputPolicySha256)
    throw Error("ENTERPRISE_INPUT_CHANGED");
  await guard.verify();
  return {...result,portfolioSha256,inputPolicySha256};
}
export function enterpriseMarkdown(report:Awaited<ReturnType<typeof enterpriseReview>>){
  const lines=["# Persistivo enterprise review","", "Local declared metadata; no execution or release authority.",
    "", "Policy SHA-256: "+report.policySha256,"Portfolio SHA-256: "+report.portfolioSha256,
    "", "Outcome: "+report.verdict,"Projects: "+report.projects,"Snapshots: "+report.snapshots,
    "", "| Project digest | Engine | Environment | Critical | High | Drift | Outcome |","| --- | --- | --- | ---: | ---: | ---: | --- |",
    ...report.health.map(h=>[h.projectSha256,h.engine,h.environment,h.critical,h.high,h.drift,h.verdict].join(" | ")).map(x=>"| "+x+" |"),
    "", "## Environment comparisons",
    ...report.comparisons.map(c=>"- "+c.engine+" "+c.from+" → "+c.to+": "+c.changes.length+" changes ("+c.unknownDrift+" unknown), "+c.impacted.length+" potentially affected objects; "+c.verdict+". "+c.violations.join(", ")),
    "", "## Policy violations",
    ...[...report.health,...report.comparisons].flatMap(c=>c.violations.map(v=>"- "+c.projectSha256+" / "+c.engine+": "+v)),
    "", "## Historical changes and cross-environment review",
    ...[...report.health.flatMap(h=>h.history.map(c=>({...c,projectSha256:h.projectSha256,engine:h.engine}))),...report.comparisons].flatMap(c=>[
      "- "+c.projectSha256+" / "+c.engine+": "+c.changes.length+" changes, "+c.regressions.length+" regressions, "+c.impacted.length+" impacted objects.",
      ...c.regressions.map(f=>"  - Regression: "+f.identitySha256+" ("+f.severity+")"),
      ...c.remediation.map(r=>"  - "+r.identitySha256+": "+r.action+" (review required)"),
    ]),
    "", "Remediation requires human review. No SQL or document mutation is generated."];
  return lines.join("\n")+"\n";
}

/** CI may reject observations; it never promotes imported data to release authority. */
export function enterpriseGate(report: Awaited<ReturnType<typeof enterpriseReview>>) {
  const violations = report.health.reduce((n, h) => n + h.violations.length, 0) +
    report.comparisons.reduce((n, c) => n + c.violations.length, 0);
  const changes = report.comparisons.reduce((n, c) => n + c.changes.length, 0);
  const unknownChanges = report.comparisons.reduce((n, c) => n + c.unknownDrift, 0);
  const unknownHistoryChanges = report.health.reduce((n, h) => n + h.unknownDrift, 0);
  return {
    schemaVersion: 1, kind: "persistivo-enterprise-gate",
    portfolioSha256: report.portfolioSha256, policySha256: report.policySha256,
    inputPolicySha256: report.inputPolicySha256, verdict: report.verdict,
    projects: report.projects, snapshots: report.snapshots, violations, changes, unknownChanges, unknownHistoryChanges,
    release: "INCONCLUSIVE", publicationAuthorized: false, executable: false,
    provenance: "external-unverified"
  };
}
