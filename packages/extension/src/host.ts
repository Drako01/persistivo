import { projectProductResult } from "../../ui/src/product-result.js";
import {onboard} from "./onboarding.js";
import {relationalCommand} from "./relational-command.js";
import {postgresWorkspaceCommand} from "./postgres-workspace-command.js";
import {postgresSourceCommand} from "./postgres-source-command.js";
import {prepareReleaseDossier} from "../../adapters/src/release-dossier.js";
import {generateNativeManifest} from "../../adapters/src/native-framework-analysis.js";
import { randomBytes } from "node:crypto";
import type * as VSCode from "vscode";
import { messages, resolveLocale } from "../../ui/src/i18n.js";
import { render, type State } from "../../ui/src/panel.js";
import { parseAction,isPreview,isPostgresAction,isRelationalAction,type Action } from "../../ui/src/actions.js";
import { Session } from "./session.js";
import { collectRequest,runWorkflow } from "./workflows.js";
import { previewEvidence } from "./preview.js";

export function activate(vscode: typeof VSCode, context: VSCode.ExtensionContext): void {
  let panel: VSCode.WebviewPanel | undefined;
  let nonce="";
  let selectedRoot:string|undefined;
  let cancelled=false;
  let inFlight=false;
  let state:State={kind:"idle"};
  const session=new Session();
  const localFolders=()=> (vscode.workspace.workspaceFolders??[]).filter(f=>f.uri.scheme==="file");
  const locale=()=>resolveLocale(vscode.workspace.getConfiguration("persistivo").get<string>("language","auto"),vscode.env.language);
  const resting=():State=>!vscode.workspace.isTrusted?{kind:"blocked"}:!localFolders().length?{kind:"noFolder"}:{kind:"idle"};
  const draw=()=>{
    if(!panel)return;
    nonce=randomBytes(16).toString("hex");
    panel.title="Persistivo — "+messages(locale()).title;
    panel.webview.html=render(locale(),state,nonce,{project:localFolders().find(f=>f.uri.toString()===selectedRoot)?.name,cancelling:cancelled});
  };
  const invalidate=()=>{
    session.invalidate();selectedRoot=undefined;cancelled=inFlight;state=inFlight?{kind:"busy"}:resting();draw();
  };
  const run=async(action:Action|"onboarding"|"selectProject")=>{
    if(!panel||!vscode.workspace.isTrusted||inFlight)return;
    const owner=panel;
    const prior=state;
    const rootBefore=session.project();
    if(action!=="onboarding"&&action!=="selectProject"&&isPreview(action)&&(prior.kind!=="result"||!rootBefore||!localFolders().some(f=>f.uri.toString()===rootBefore)))return;
    const ticket=session.begin();if(!ticket)return;
    inFlight=true;
    cancelled=false;
    const valid=()=>session.isCurrent(ticket)&&panel===owner&&vscode.workspace.isTrusted&&!cancelled;
    state={kind:"busy"};draw();
    try{
      if(action!=="onboarding"&&action!=="selectProject"&&isPreview(action)){
        if(prior.kind!=="result")return;
        const doc=await vscode.workspace.openTextDocument(previewEvidence(action,prior.report));
        if(valid()&&localFolders().some(f=>f.uri.toString()===rootBefore)){
          await vscode.window.showTextDocument(doc,{viewColumn:vscode.ViewColumn.Beside,preview:true});
          if(valid())state=prior;
        }
        return;
      }
      const folders=localFolders();
      if(!folders.length){state={kind:"noFolder"};return;}
      const t=messages(locale());
      const remembered=action==="selectProject"?undefined:folders.find(f=>f.uri.toString()===selectedRoot);
      const picked=remembered??(folders.length===1?folders[0]:await vscode.window.showQuickPick(
        folders.map(folder=>({label:folder.name,description:folder.uri.fsPath,folder})),{placeHolder:t.select}
      ).then(item=>item?.folder));
      if(!picked||!valid())return;
      const root=picked.uri.toString();
      const projectValid=()=>valid()&&localFolders().some(f=>f.uri.toString()===root);
      if(!projectValid()||!session.bind(ticket,root))return;
      selectedRoot=root;
      if(action==="selectProject"){state=resting();return;}
      if(action==="onboarding"){const result=await onboard(vscode,locale(),picked.uri.fsPath,projectValid);if(result&&projectValid())state={kind:"product",result:projectProductResult(locale(),action,result)};return;}
      const publish=(value:unknown)=>{if(projectValid())state={kind:"product",result:projectProductResult(locale(),action,value)};};
      if(isRelationalAction(action)){await relationalCommand(vscode,locale(),action,picked.uri.fsPath,projectValid,context,publish);return;}
      if(isPostgresAction(action)){
        if(action==="sourceCapture")await postgresSourceCommand(vscode,context,locale(),picked,projectValid,publish);
        else await postgresWorkspaceCommand(vscode,locale(),action,picked.uri.fsPath,projectValid,publish);
        return;
      }
      const request=await collectRequest(action,(key,initial)=>vscode.window.showInputBox({prompt:t[key],value:initial}),projectValid);
      if(!request||!projectValid())return;
      if(request.action==="releasePrepare"){
        const dossier=await prepareReleaseDossier(picked.uri.fsPath,request.file);
        if(!projectValid())return;
        const doc=await vscode.workspace.openTextDocument({language:"json",content:JSON.stringify(dossier,null,2)+"\n"});
        if(!projectValid())return;
        await vscode.window.showTextDocument(doc,{viewColumn:vscode.ViewColumn.Beside,preview:true});
        if(projectValid())state={kind:"metadata",metadata:{kind:"releasePrepare",data:{offlineReportSha256:dossier.offlineReportSha256,configSha256:dossier.project.sha256}}};
        return;
      }
      if(request.action==="nativeManifest"){
        const manifest=await generateNativeManifest(picked.uri.fsPath,request.file);
        if(!projectValid())return;
        const doc=await vscode.workspace.openTextDocument({language:"json",content:JSON.stringify(manifest,null,2)+"\n"});
        if(!projectValid())return;
        await vscode.window.showTextDocument(doc,{viewColumn:vscode.ViewColumn.Beside,preview:true});
        if(projectValid())state={kind:"metadata",metadata:{kind:"nativeManifest",data:{files:manifest.entries.length}}};
        return;
      }
      const result=await runWorkflow(picked.uri.fsPath,request);
      if(projectValid())state=result;
    }catch{
      if(valid())state={kind:"failed"};
    }finally{
      const current=session.finish(ticket);
      inFlight=false;
      if(!current||panel!==owner||state.kind==="busy"||cancelled)state=resting();
      cancelled=false;
      draw();
    }
  };
  const show=()=>{
    if(panel){panel.reveal(vscode.ViewColumn.One);return;}
    state=inFlight?{kind:"busy"}:resting();
    const opened=vscode.window.createWebviewPanel("persistivo.controlCenter","Persistivo",vscode.ViewColumn.One,{enableScripts:true,localResourceRoots:[]});
    panel=opened;
    const listener=opened.webview.onDidReceiveMessage((message:unknown)=>{
      if(opened!==panel)return;
      if(message&&typeof message==="object"&&!Array.isArray(message)&&Object.keys(message).length===2&&Object.hasOwn(message,"nonce")&&Object.hasOwn(message,"action")){
        const m=message as {nonce:unknown;action:unknown};
        if(m.nonce===nonce){
          if(m.action==="cancelOperation"&&state.kind==="busy"){cancelled=true;draw();return;}
          if(m.action==="onboarding"||m.action==="selectProject")return run(m.action);
        }
      }
      const action=parseAction(message,nonce);
      if(action)return run(action);
    });
    opened.onDidDispose(()=>{
      listener.dispose();
      if(panel===opened){panel=undefined;session.invalidate();cancelled=inFlight;state=inFlight?{kind:"busy"}:resting();}
    });
    draw();
  };
  const launcher=vscode.window.createTreeView("persistivo.launcher",{treeDataProvider:{getTreeItem:(item:VSCode.TreeItem)=>item,getChildren:()=>[]},showCollapseAll:false});
  context.subscriptions.push(launcher,vscode.commands.registerCommand("persistivo.openControlCenter",show),
    vscode.commands.registerCommand("persistivo.capturePostgresSource",()=>{show();return run("sourceCapture");}),
    launcher.onDidChangeVisibility(({visible})=>{if(visible)show();}),
    vscode.workspace.onDidChangeWorkspaceFolders(invalidate),vscode.workspace.onDidGrantWorkspaceTrust(invalidate),
    vscode.workspace.onDidChangeConfiguration(event=>{if(event.affectsConfiguration("persistivo.language"))draw();}),
    {dispose:()=>panel?.dispose()});
  if(launcher.visible)show();
}
