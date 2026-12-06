/** Fixed projections of native fixture responses. No user expressions are accepted.
 * Numeric BSON wrappers are allowed, but absent, null, boolean or string values
 * cannot be interpreted as zero. Cursor projections must be complete. */
export const mongoObservationFields = [
  "n",
  "cursor.firstBatch.0.total",
  "@currency-index",
  "@currency-validator",
] as const;

const numeric = `const integer = v => {
  if (typeof v !== 'number' && !(v && typeof v === 'object' &&
      ['Int32', 'Long', 'Double'].includes(v._bsontype))) return NaN;
  const n = Number(v);
  return Number.isSafeInteger(n) && n >= 0 ? n : NaN;
};`;

const helpers = `const isRecord = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const keys = (v, expected) => isRecord(v) && Object.keys(v).sort().join(',') === expected;
const cursor = result.cursor;
const complete = isRecord(cursor) && integer(cursor.id) === 0 && Array.isArray(cursor.firstBatch);`;

function observation(body: string): string {
  return "(()=>{" + numeric + helpers + body + "})()";
}

export function mongoObservationExpression(field: string): string {
  switch (field) {
    case "n":
      return observation("return integer(result.n);");
    case "cursor.firstBatch.0.total":
      return observation(`if (!complete || cursor.firstBatch.length !== 1 ||
        !isRecord(cursor.firstBatch[0])) return NaN;
        return integer(cursor.firstBatch[0].total);`);
    case "@currency-index":
      return observation(`if (!complete || cursor.firstBatch.length < 1 ||
        cursor.firstBatch.length > 2) return NaN;
        const names = new Set();
        for (const i of cursor.firstBatch) {
          if (!isRecord(i) || !['currency_idx','_id_'].includes(i.name) || names.has(i.name) ||
              !keys(i.key, i.name === '_id_' ? '_id' : 'currency') ||
              integer(i.key[i.name === '_id_' ? '_id' : 'currency']) !== 1) return NaN;
          const optional = ['unique','sparse','hidden'];
          if (Object.keys(i).some(k => !['v','key','name','ns',...optional].includes(k)) ||
              optional.some(k => Object.hasOwn(i,k) && typeof i[k] !== 'boolean') ||
              i.sparse === true || i.hidden === true || (i.name === 'currency_idx' && i.unique === true))
            return NaN;
          names.add(i.name);
        }
        return names.has('_id_') ? Number(names.has('currency_idx')) : NaN;`);
    case "@currency-validator":
      return observation(`if (!complete || cursor.firstBatch.length !== 1) return NaN;
        const row = cursor.firstBatch[0], o = row?.options, s = o?.validator?.$jsonSchema;
        if (!isRecord(row) || row.name !== 'orders' || row.type !== 'collection' ||
            !keys(o?.validator,'$jsonSchema') ||
            !keys(s,'additionalProperties,bsonType,properties,required') ||
            s.bsonType !== 'object' || s.additionalProperties !== false ||
            o.validationAction !== 'error' || o.validationLevel !== 'strict' ||
            !Array.isArray(s.required) || !s.required.every(k => typeof k === 'string') ||
            !isRecord(s.properties)) return NaN;
        const required = [...s.required].sort().join(',');
        if (!keys(s.properties._id,'bsonType,minimum') || s.properties._id.bsonType !== 'int' ||
            integer(s.properties._id.minimum) !== 1 ||
            !keys(s.properties.amount,'bsonType,minimum') || s.properties.amount.bsonType !== 'int' ||
            integer(s.properties.amount.minimum) !== 0) return NaN;
        if (required === '_id,amount' && keys(s.properties,'_id,amount')) return 0;
        if (required === '_id,amount,currency' && keys(s.properties,'_id,amount,currency') &&
            keys(s.properties.currency,'enum') && JSON.stringify(s.properties.currency.enum) === '["ARS"]') return 1;
        return NaN;`);
    default:
      throw Error("MONGO_OBSERVATION_FIELD");
  }
}
