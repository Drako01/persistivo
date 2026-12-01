import { analyzeProject, catalogSummary, ledgerSummary, loadProject, schemaSummary } from "../../adapters/src/metadata-analysis.js";
import { buildOfflineEvidence } from "../../core/src/offline-evidence.js";
import { evidenceJUnit, evidenceMarkdown } from "../../core/src/evidence-formats.js";
export type CliResult={code:number;stdout:string;stderr:string};
const json=(value:unknown)=>JSON.stringify(value,null,2)+"\n";
const success=(stdout:string,code=3):CliResult=>({code,stdout,stderr:""});
const invalid=():CliResult=>({code:2,stdout:"",stderr:"Usage: persistivo validate ROOT CONFIG | analyze ROOT CONFIG | report ROOT CONFIG json|markdown|junit | gate ROOT CONFIG | catalog ROOT FILE | compare ROOT BEFORE AFTER | ledger ROOT CONFIG FILE\n"});
export async function dispatch(args:readonly string[]):Promise<CliResult>{
  const [command,root,file,extra]=args;
  if(!command||!root||!file||args.length>4)return invalid();
  if(!["validate","analyze","report","gate","catalog","compare","ledger"].includes(command))return invalid();
  if(["compare","ledger","report"].includes(command)?!extra:args.length!==3)return invalid();
  if(command==="report"&&!["json","markdown","junit"].includes(extra!))return invalid();
  try{
    if(command==="validate"){
      const p=await loadProject(root,file);
      return success(json({kind:"config-validation",configSha256:p.configSha256,mode:p.config.mode,version:p.config.version,valid:true,release:"INCONCLUSIVE"}),0);
    }
    if(command==="catalog")return success(json(await catalogSummary(root,file)));
    if(command==="compare")return success(json(await schemaSummary(root,file,extra!)));
    if(command==="ledger")return success(json(await ledgerSummary(root,file,extra!)));
    const {report}=await analyzeProject(root,file);
    const evidence=buildOfflineEvidence(report);
    if(command==="report"&&extra==="markdown")return success(evidenceMarkdown(evidence));
    if(command==="report"&&extra==="junit")return success(evidenceJUnit(evidence));
    if(command==="gate")return success(json({kind:"release-gate",verdict:"INCONCLUSIVE",reason:"RUNTIME_EVIDENCE_REQUIRED",summary:evidence.summary}));
    return success(json(evidence));
  }catch{
    // Do not expose paths, user input, filesystem messages or SQL.
    return {code:4,stdout:"",stderr:"OFFLINE_OPERATION_BLOCKED\n"};
  }
}
