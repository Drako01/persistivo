export type M9Progress = Readonly<{phase:"running"|"cleanup";checkpoint:string;records:number}>;
export type M9ProgressObserver = (event:M9Progress)=>void;
/** Observation only. A UI listener cannot alter journal durability or approve work. */
export function notifyM9Progress(observer:M9ProgressObserver|undefined,event:Record<string,unknown>,records:number){
  if(!observer||typeof event.phase!=="string"||!/^[a-z-]+$/.test(event.phase))return;
  const stage=typeof event.stage==="string"&&/^[a-z-]+$/.test(event.stage)?":"+event.stage:"";
  try{observer(Object.freeze({phase:event.phase==="terminal"?"cleanup":"running",checkpoint:event.phase+stage,records}));}catch{/* observers are never execution authority */}
}
