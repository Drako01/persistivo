// Executed by the real VS Code Extension Host, never by the Node unit tests.
const assert=require("node:assert/strict");
const vscode=require("vscode");
const id="armotusitio.persistivo",command="persistivo.openControlCenter";
const panels=()=>vscode.window.tabGroups.all.flatMap(g=>g.tabs).filter(t=>t.input instanceof vscode.TabInputWebview&&t.input.viewType.endsWith("persistivo.controlCenter"));
const wait=async(fn)=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,100));}throw Error("HOST_SMOKE_TIMEOUT");};
exports.run=async()=>{
 const ext=vscode.extensions.getExtension(id);assert.ok(ext,"extension loaded");await ext.activate();
 assert.ok((await vscode.commands.getCommands(true)).includes(command));
 await vscode.commands.executeCommand(command);await wait(()=>panels().length===1);
 assert.equal(vscode.window.tabGroups.activeTabGroup.viewColumn,vscode.ViewColumn.One);
 await vscode.commands.executeCommand(command);await wait(()=>panels().length===1);
 const old=panels()[0];assert.equal(await vscode.window.tabGroups.close(old),true);await wait(()=>panels().length===0);
 await vscode.commands.executeCommand(command);await wait(()=>panels().length===1);
 assert.notEqual(panels()[0],old);await vscode.window.tabGroups.close(panels()[0]);
 console.log("PASS real Extension Host: activation, command, central editor, singleton, close/reopen. Activity Bar click/visual/trust UX NOT RUN.");
};
