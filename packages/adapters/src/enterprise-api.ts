import { enterpriseReview } from "./enterprise-review.js";
import { exactRecord } from "../../core/src/rehearsal-contract.js";

export const enterpriseApiVersion="1";
export const enterpriseTool={
  name:"persistivo_enterprise_review",
  description:"Review local declared metadata and policy. No database access, execution, release authority or writes.",
  inputSchema:{type:"object",properties:{portfolio:{type:"string",maxLength:240},policy:{type:"string",maxLength:240}},
    required:["portfolio","policy"],additionalProperties:false},
} as const;

function relativeJson(value:unknown):string{
  if(typeof value!=="string"||value.length>240||!/^([A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.json$/.test(value)||
     value.split("/").some(p=>p==="."||p===".."))throw Error("ENTERPRISE_API_PATH");
  return value;
}
export async function callEnterpriseTool(root:string,name:unknown,args:unknown){
  if(name!==enterpriseTool.name)throw Error("ENTERPRISE_API_TOOL");
  const a=exactRecord(args,["portfolio","policy"]);
  return enterpriseReview(root,relativeJson(a.portfolio),relativeJson(a.policy));
}
