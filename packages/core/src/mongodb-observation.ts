/** Fixed projections of native fixture responses. A malformed cursor, validator
 * or index can never masquerade as absence. No user expressions are accepted. */
export const mongoObservationFields = ["n", "cursor.firstBatch.0.total", "@currency-index", "@currency-validator"] as const;

export function mongoObservationExpression(field: string): string {
  switch (field) {
    case "n": return "Number(result.n)";
    case "cursor.firstBatch.0.total":
      return "(String(result.cursor?.id)==='0'&&result.cursor.firstBatch?.length===1?Number(result.cursor.firstBatch[0].total):NaN)";
    case "@currency-index":
      return "(()=>{const c=result.cursor;if(!c||String(c.id)!=='0'||!Array.isArray(c.firstBatch)||c.firstBatch.length>16||c.firstBatch.some(i=>typeof i.name!=='string'))return NaN;const indexes=c.firstBatch.filter(i=>i.name==='currency_idx');if(!indexes.length)return 0;if(indexes.length!==1)return NaN;const i=indexes[0];return Object.keys(i.key??{}).length===1&&Number(i.key.currency)===1&&!i.unique&&!i.sparse&&!i.partialFilterExpression&&!i.hidden&&!Object.hasOwn(i,'expireAfterSeconds')?1:NaN;})()";
    case "@currency-validator":
      return "(()=>{const c=result.cursor;if(!c||String(c.id)!=='0'||c.firstBatch?.length!==1)return NaN;const row=c.firstBatch[0],o=row.options,s=o?.validator?.$jsonSchema;if(row.name!=='orders'||row.type!=='collection'||!s||s.bsonType!=='object'||s.additionalProperties!==false||o.validationAction!=='error'||o.validationLevel!=='strict'||!Array.isArray(s.required)||!s.properties)return NaN;const required=[...s.required].sort().join(','),keys=Object.keys(s.properties).sort().join(',');if(s.properties._id?.bsonType!=='int'||Number(s.properties._id.minimum)!==1||s.properties.amount?.bsonType!=='int'||Number(s.properties.amount.minimum)!==0)return NaN;if(required==='_id,amount'&&keys==='_id,amount')return 0;if(required==='_id,amount,currency'&&keys==='_id,amount,currency'&&JSON.stringify(s.properties.currency?.enum)==='[\"ARS\"]')return 1;return NaN;})()";
    default: throw Error("MONGO_OBSERVATION_FIELD");
  }
}
