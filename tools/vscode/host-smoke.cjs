// Executed by the real VS Code Extension Host, never by the Node unit tests.
const assert=require("node:assert/strict");
const vscode=require("vscode");
const fs=require("node:fs");
const id="armotusitio.persistivo",command="persistivo.openControlCenter";
const panels=()=>vscode.window.tabGroups.all.flatMap(g=>g.tabs).filter(t=>t.input instanceof vscode.TabInputWebview&&t.input.viewType.endsWith("persistivo.controlCenter"));
const wait=async(fn)=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,100));}throw Error("HOST_SMOKE_TIMEOUT");};
exports.run=async()=>{
 const ext=vscode.extensions.getExtension(id);assert.ok(ext,"extension loaded");
 if(process.env.PERSISTIVO_EXPECTED_EXTENSION_PATH)assert.equal(fs.realpathSync(ext.extensionPath),fs.realpathSync(process.env.PERSISTIVO_EXPECTED_EXTENSION_PATH));
 if(process.env.PERSISTIVO_EXPECTED_EXTENSION_VERSION)assert.equal(ext.packageJSON.version,process.env.PERSISTIVO_EXPECTED_EXTENSION_VERSION);
 await ext.activate();
 assert.ok((await vscode.commands.getCommands(true)).includes(command));
 await vscode.commands.executeCommand(command);await wait(()=>panels().length===1);
 assert.equal(vscode.window.tabGroups.activeTabGroup.viewColumn,vscode.ViewColumn.One);
 await vscode.commands.executeCommand(command);await wait(()=>panels().length===1);
 const old=panels()[0];assert.equal(await vscode.window.tabGroups.close(old),true);await wait(()=>panels().length===0);
 await vscode.commands.executeCommand(command);await wait(()=>panels().length===1);
 assert.notEqual(panels()[0],old);
 await vscode.window.tabGroups.close(panels()[0]);await wait(()=>panels().length===0);
 await vscode.commands.executeCommand("workbench.view.explorer");
 await vscode.commands.executeCommand("workbench.view.extension.persistivo");await wait(()=>panels().length===1);
 assert.equal(vscode.window.tabGroups.activeTabGroup.viewColumn,vscode.ViewColumn.One);
 const review=await vscode.commands.executeCommand("persistivo.analyzeSelectedProject");
 assert.equal(review.kind,"offline-project-review");assert.equal(review.engine,"sqlite");assert.equal(review.version,"3.49.1");assert.equal(review.migrations,2);assert.ok(review.findings>0);assert.equal(review.release,"INCONCLUSIVE");assert.equal(review.executable,false);
 const cfg=vscode.workspace.getConfiguration("persistivo");const original=cfg.inspect("language")?.globalValue;
 try{
  for(const [locale,title] of [["en","Control Center"],["es-AR","Centro de control"],["pt-BR","Central de controle"]]){
   await cfg.update("language",locale,vscode.ConfigurationTarget.Global);
   await wait(()=>panels().length===1&&panels()[0].label.includes(title));
  }
 }finally{await cfg.update("language",original,vscode.ConfigurationTarget.Global);}
 await vscode.window.tabGroups.close(panels()[0]);
 console.log("PASS real Extension Host: activation, command, central editor, singleton, close/reopen and Activity Bar container command and real offline fixture analysis. Physical pointer click/visual/trust UX and runtime NOT RUN.");
};
