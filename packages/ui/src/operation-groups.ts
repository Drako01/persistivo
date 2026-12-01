import {operationActions,type OperationAction} from "./actions.js";
import type {MessageKey} from "./i18n.js";
export const operationGroups:readonly {label:MessageKey;actions:readonly OperationAction[]}[]=[
 {label:"groupMigrations",actions:["configured","nativeManifest","nativeLedger","nativeState","gooseReview","projectReview","frameworkAnalyze","frameworkLedger","ledger","executionManifest","typedMigration"]},
 {label:"groupSchema",actions:["catalog","capture","compare"]},
 {label:"groupRehearsal",actions:["plan","runtimePreflight","integrity","recovery","independentPlan"]},
 {label:"groupEvidence",actions:["evidence","baseline","journal","runtimeJournal","runtimeEvidence","runtimeHistory","retentionReview","archiveRemoval","runtimeCompare","independentReview","typedReview","statementReview","exchangeReview","bundleReview"]}
];
export function assertOperationCoverage(){
 const actions=operationGroups.flatMap(g=>g.actions);
 if(actions.length!==new Set(actions).size||actions.length!==operationActions.length-1||operationActions.some(a=>a!=="analyze"&&!actions.includes(a)))throw Error("OPERATION_GROUP_COVERAGE");
}
