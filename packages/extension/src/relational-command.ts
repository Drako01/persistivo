import type * as VSCode from "vscode";
import type {Locale} from "../../ui/src/i18n.js";
import type {RelationalAction} from "../../ui/src/actions.js";
import {resolveEngine,engineFamilies} from "../../core/src/engine-registry.js";
import {analyzeEngineDirectory} from "../../adapters/src/engine-analysis.js";
import {inspectRelationalPlan,rehearseRelational} from "../../adapters/src/relational-service.js";
import {reviewRelationalJournal} from "../../adapters/src/relational-journal.js";
const copy={
en:{engine:"Database engine",version:"Exact engine version",dir:"Project-relative SQL directory",file:"Project-relative JSON rehearsal plan",database:"SQLite filename at project root",run:"Journal run ID",digest:"Exact locally installed official image digest (sha256:...)",approve:"Type the review SHA-256 to authorize this phase",title:"Persistivo — owned relational rehearsal",blocked:"Operation blocked, cancelled or not supported on this host."},
"es-AR":{engine:"Motor de base de datos",version:"Versión exacta del motor",dir:"Directorio SQL relativo al proyecto",file:"Plan JSON de ensayo relativo al proyecto",database:"Archivo SQLite en la raíz del proyecto",run:"ID de ejecución del journal",digest:"Digest exacto de imagen oficial instalada localmente (sha256:...)",approve:"Escribí el SHA-256 de la revisión para autorizar esta fase",title:"Persistivo — ensayo relacional propio",blocked:"Operación bloqueada, cancelada o no soportada en este host."},
"pt-BR":{engine:"Motor de banco de dados",version:"Versão exata do motor",dir:"Diretório SQL relativo ao projeto",file:"Plano JSON de ensaio relativo ao projeto",database:"Arquivo SQLite na raiz do projeto",run:"ID da execução do journal",digest:"Digest exato da imagem oficial instalada localmente (sha256:...)",approve:"Digite o SHA-256 da revisão para autorizar esta fase",title:"Persistivo — ensaio relacional próprio",blocked:"Operação bloqueada, cancelada ou não suportada neste host."}
} as const;
export async function relationalCommand(vscode:typeof VSCode,locale:Locale,action:RelationalAction,root:string,valid:()=>boolean){
  const t=copy[locale],current=()=>valid()&&vscode.workspace.isTrusted;
  const ask=(prompt:string,value="")=>current()?vscode.window.showInputBox({prompt,value,ignoreFocusOut:true}):undefined;
  const show=async(value:unknown)=>{if(!current())return;const doc=await vscode.workspace.openTextDocument({language:"json",content:JSON.stringify(value,null,2)+"\n"});if(current())await vscode.window.showTextDocument(doc,{viewColumn:vscode.ViewColumn.Beside,preview:true});};
  try{
    if(action==="engineCapabilities"||action==="engineAnalyze"){
      const engine=await vscode.window.showQuickPick(engineFamilies(),{placeHolder:t.engine});if(!engine||!current())return;
      const version=await ask(t.version);if(!version||!current())return;
      if(action==="engineCapabilities"){await show(resolveEngine(engine).describe(version));return;}
      const dir=await ask(t.dir,"migrations");if(dir&&current())await show(await analyzeEngineDirectory(root,engine,version,dir));return;
    }
    if(action==="sqliteCatalog"){
      const file=await ask(t.database);if(!file||!current())return;
      const {inspectSqliteSource,summarizeSqliteCatalog}=await import("../../adapters/src/sqlite-catalog.js");
      await show(summarizeSqliteCatalog(inspectSqliteSource(root,file)));return;
    }
    if(action==="relationalJournal"){const id=await ask(t.run);if(id&&current())await show(await reviewRelationalJournal(root,id));return;}
    const file=await ask(t.file,"relational.json");if(!file||!current())return;
    const review=await inspectRelationalPlan(root,file);
    if(action==="relationalPlan"){await show(review);return;}
    const digest=review.plan.engine==="sqlite"?undefined:await ask(t.digest);
    if((review.plan.engine!=="sqlite"&&!digest)||!current())return;
    const report=await vscode.window.withProgress({location:vscode.ProgressLocation.Notification,title:t.title,cancellable:true},async(_progress,token)=>{
      const controller=new AbortController(),sub=token.onCancellationRequested(()=>controller.abort());
      const timer=setInterval(()=>{if(!current()||token.isCancellationRequested)controller.abort();},100);
      try{return await rehearseRelational(root,file,digest,async phase=>{
        if(!current()||controller.signal.aborted||Date.now()>=phase.expiresAt)return false;
        await show(phase);const response=await ask(t.approve);
        return current()&&!controller.signal.aborted&&Date.now()<phase.expiresAt&&response===phase.digest;
      },controller.signal);}finally{clearInterval(timer);sub.dispose();}
    });
    await show(report);
  }catch{if(current())void vscode.window.showWarningMessage(t.blocked);}
}
