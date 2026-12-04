import { readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { hash } from "./runtime-preflight.js";
import { parseOrganizationPolicy,reviewEnterprisePortfolio } from "../../core/src/enterprise-intelligence.js";

export async function enterpriseReview(root:string,portfolio:string,policy:string){
  const guard=await rootGuard(root);
  const a=await readLocalJson(guard.selected,portfolio,1024*1024);
  const b=await readLocalJson(guard.selected,policy,16384);
  const parsed=parseOrganizationPolicy(b.value);
  const {policySha256,...body}=parsed;
  if(hash(JSON.stringify(body))!==policySha256)throw Error("ENTERPRISE_POLICY_DIGEST");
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
    ...report.comparisons.map(c=>"- "+c.engine+" "+c.from+" → "+c.to+": "+c.changes.length+" changes, "+c.impacted.length+" potentially affected objects."),
    "", "Remediation requires human review. No SQL or document mutation is generated."];
  return lines.join("\n")+"\n";
}
