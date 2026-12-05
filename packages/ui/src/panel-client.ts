/** Constant, nonce-bound Webview client; no HTML construction or authority in this layer. */
export function panelClient(nonce: string) {
  if (!/^[a-f0-9]{32}$/.test(nonce)) throw Error("INVALID_NONCE");
  return (
    'const envelope={nonce:"' +
    nonce +
    '"};' +
    "const api=acquireVsCodeApi();" +
    'const main=document.querySelector("main"),search=document.getElementById("operation-search"),filters=[...document.querySelectorAll("button[data-filter]")];' +
    "const saved=api.getState()??{},initial=main.dataset;" +
    'let filter=filters.some(b=>b.dataset.filter===initial.initialFilter)?initial.initialFilter:"overview";' +
    'search.value=(initial.initialSearch??"").slice(0,120);' +
    'let lastFocus=typeof saved.focus==="string"?saved.focus.slice(0,160):"",restoring=false;' +
    'if(saved.resultKey!==main.dataset.resultKey&&/^(source:|run:|input:result-)/.test(lastFocus))lastFocus="status";' +
    'const resultSearch=document.getElementById("result-search"),resultFacet=document.getElementById("result-facet");' +
    "if(resultFacet&&saved.resultKey===main.dataset.resultKey&&[...resultFacet.options].some(o=>o.value===saved.resultFacet))resultFacet.value=saved.resultFacet;" +
    'if(resultSearch&&saved.resultKey===main.dataset.resultKey&&typeof saved.resultSearch==="string")resultSearch.value=saved.resultSearch.slice(0,120);' +
    'const store=()=>api.setState({filter,search:search.value.slice(0,120),focus:lastFocus,resultKey:main.dataset.resultKey,resultSearch:resultSearch?.value.slice(0,120)??"",resultFacet:resultFacet?.value??""});' +
    "const post=message=>api.postMessage({...message,nonce:envelope.nonce});" +
    "const refresh=(notify=false)=>{" +
    'for(const b of filters)b.setAttribute("aria-pressed",String(b.dataset.filter===filter));' +
    'for(const intro of document.querySelectorAll("[data-intro]"))intro.hidden=intro.dataset.intro!==filter;' +
    "let count=0;const q=search.value.trim().toLocaleLowerCase();" +
    'for(const group of document.querySelectorAll(".operation-group,.settings-group")){let visible=0;for(const button of group.querySelectorAll("button[data-action]")){button.hidden=!(filter==="all"||button.dataset.view===filter)||!(button.textContent??"").toLocaleLowerCase().includes(q);if(!button.hidden)visible++;}group.hidden=visible===0;count+=visible;}' +
    'const primary=document.getElementById("analyze");primary.hidden=!(filter==="all"||filter==="overview")||!(primary.textContent??"").toLocaleLowerCase().includes(q);' +
    'document.getElementById("no-operations").hidden=count>0||!primary.hidden||filter==="overview"&&!q;' +
    'const output=document.getElementById("review-output");if(output)output.hidden=!(filter==="all"||filter==="overview"||output.dataset.resultView===filter);' +
    'store();if(notify)post({action:"rememberNavigation",filter,search:search.value.slice(0,120)});};' +
    'for(const b of filters){b.addEventListener("click",()=>{filter=b.dataset.filter;refresh(true);});b.addEventListener("keydown",event=>{const keys=["ArrowLeft","ArrowRight","Home","End"];if(!keys.includes(event.key))return;event.preventDefault();const i=filters.indexOf(b),j=event.key==="Home"?0:event.key==="End"?filters.length-1:(i+(event.key==="ArrowRight"?1:-1)+filters.length)%filters.length;filters[j].focus();filters[j].click();});}' +
    'search.addEventListener("input",()=>refresh(true));' +
    'const filterResults=()=>{if(!resultSearch)return;const q=resultSearch.value.trim().toLocaleLowerCase(),facet=resultFacet?.value??"";let count=0;for(const table of document.querySelectorAll(".result-table")){let visible=0;for(const row of table.querySelectorAll("tbody tr")){row.hidden=!(row.textContent??"").toLocaleLowerCase().includes(q)||!!facet&&row.dataset.resultFacet!==facet&&row.dataset.resultPriority!==facet;if(!row.hidden)visible++;}table.hidden=visible===0;count+=visible;}document.getElementById("no-results").hidden=count>0||(!q&&!facet);store();};' +
    'if(resultSearch)resultSearch.addEventListener("input",filterResults);if(resultFacet)resultFacet.addEventListener("change",filterResults);' +
    'const focusables=[...document.querySelectorAll("button[data-action],button[data-filter],button[data-source-index],button[data-run-index],input[type=search],select#result-facet")];' +
    'const keys=new Map();for(const element of focusables){const d=element.dataset,base=d.action?"action:"+d.action:d.filter?"filter:"+d.filter:d.sourceIndex!==undefined?"source:"+d.sourceIndex:d.runIndex!==undefined?"run:"+d.runIndex+":"+d.runKind:"input:"+element.id;let key=base,i=1;while(keys.has(key))key=base+":"+i++;keys.set(key,element);element.addEventListener("focus",()=>{if(!restoring){lastFocus=key;store();}});}' +
    'for(const button of document.querySelectorAll("button[data-run-index]"))button.addEventListener("click",()=>post({action:"reviewHistory",index:Number(button.dataset.runIndex),kind:button.dataset.runKind}));' +
    'for(const button of document.querySelectorAll("button[data-source-index]"))button.addEventListener("click",()=>post({action:"openFinding",index:Number(button.dataset.sourceIndex)}));' +
    'for(const button of document.querySelectorAll("button[data-action]"))button.addEventListener("click",()=>post({action:button.dataset.action}));' +
    'const expiry=document.querySelector("[data-approval-expiry]");if(expiry){const update=()=>{const expired=Date.now()>=Number(expiry.dataset.approvalExpiry);const label=expired?expiry.dataset.expiredLabel:expiry.dataset.activeLabel;if(expiry.textContent!==label)expiry.textContent=label;if(expired)clearInterval(timer);};const timer=setInterval(update,1000);update();window.addEventListener("pagehide",()=>clearInterval(timer),{once:true});}' +
    "refresh();filterResults();" +
    'const target=keys.get(lastFocus),visible=element=>element&&!element.disabled&&!element.closest("[hidden]");' +
    'if(lastFocus&&main.dataset.operationBusy!=="true"){restoring=true;try{const fallback=document.querySelector("button[data-action=cancelOperation]");(visible(target)?target:visible(fallback)?fallback:document.getElementById("operation-status"))?.focus({preventScroll:true});}finally{restoring=false;}}'
  );
}
