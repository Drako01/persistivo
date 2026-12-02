import {resolveEngine,type EngineFamily} from "../../core/src/engine-registry.js";
import {analyzeEngineDirectory} from "../../adapters/src/engine-analysis.js";
import type {Locale} from "../../ui/src/i18n.js";
import type * as VSCode from "vscode";

const copy={
 en:{engine:"Select database engine",version:"Exact engine version",directory:"Migration directory relative to this project",review:"Review offline configuration (no database connection)",invalid:"Invalid relative directory or engine version"},
 "es-AR":{engine:"Seleccioná el motor de base de datos",version:"Versión exacta del motor",directory:"Directorio de migraciones relativo al proyecto",review:"Revisar configuración offline (sin conexión a la base)",invalid:"Directorio relativo o versión del motor inválidos"},
 "pt-BR":{engine:"Selecione o motor de banco de dados",version:"Versão exata do motor",directory:"Diretório de migrações relativo ao projeto",review:"Revisar configuração offline (sem conexão ao banco)",invalid:"Diretório relativo ou versão do motor inválidos"}
} as const;
export const defaultVersions:Readonly<Record<EngineFamily,string>>=Object.freeze({postgresql:"16.16",mysql:"8.4.4",mariadb:"11.4.5",sqlite:"3.49.1"});
export function onboardingConfig(engine:unknown,version:string,directory:string){
 const profile=resolveEngine(engine).describe(version);
 if(profile.versionStatus!=="candidate"||!/^[A-Za-z0-9_-]{1,80}$/.test(directory))throw Error("ONBOARDING_CONFIG");
 return {schemaVersion:1 as const,engine:profile.family,version:profile.version,directory,mode:"offline" as const};
}
export async function onboard(vscode:typeof VSCode,locale:Locale,root:string,current:()=>boolean){
 const t=copy[locale];
 if(!current())return;
 const selected=await vscode.window.showQuickPick(Object.keys(defaultVersions),{placeHolder:t.engine});
 const engine=selected&&Object.hasOwn(defaultVersions,selected)?selected as EngineFamily:undefined;
 if(!engine||!current())return;
 const version=await vscode.window.showInputBox({prompt:t.version,value:defaultVersions[engine]});
 if(!version||!current())return;
 const directory=await vscode.window.showInputBox({prompt:t.directory,value:"migrations"});
 if(!directory||!current())return;
 const config=onboardingConfig(engine,version,directory);
 const report=await analyzeEngineDirectory(root,config.engine,config.version,config.directory);
 if(!current())return;
 const document=await vscode.workspace.openTextDocument({language:"json",content:JSON.stringify(config,null,2)+"\n"});
 if(!current())return;
 await vscode.window.showTextDocument(document,{viewColumn:vscode.ViewColumn.Beside,preview:true});
 if(current())return report;
}
