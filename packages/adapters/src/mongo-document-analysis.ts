import { hash } from "./runtime-preflight.js";
import { exactRecord } from "../../core/src/rehearsal-contract.js";
import { mongoBsonTypes } from "../../core/src/mongodb-document-policy.js";
import { mongoIndexDefinitionSha256 } from "./m9-source-normalize.js";

const digest = (v: unknown) => hash(JSON.stringify(v));
const bsonTypes = new Set<string>(mongoBsonTypes);
function record(value: unknown): Record<string, unknown> | null {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    return null;
  return value as Record<string, unknown>;
}
function identifier(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.length ||
    value.length > 255 ||
    /[\u0000-\u001f]/.test(value)
  )
    throw Error("MONGO_DOCUMENT_IDENTIFIER");
  return value;
}
function number(value: unknown): number | null {
  const r = record(value);
  if (r && Object.keys(r).length === 1) {
    const v = r.$numberInt ?? r.$numberLong ?? r.$numberDouble;
    if (typeof v === "string" && /^-?\d{1,16}$/.test(v)) value = Number(v);
  }
  return typeof value === "number" && Number.isSafeInteger(value)
    ? value
    : null;
}
export function analyzeMongoDocuments(raw: unknown, scopeSha256: string) {
  if (!/^[a-f0-9]{64}$/.test(scopeSha256)) throw Error("MONGO_DOCUMENT_SCOPE");
  const r = exactRecord(raw, ["version", "collections"]);
  if (
    typeof r.version !== "string" ||
    !/^\d{1,2}\.\d{1,3}\.\d{1,3}$/.test(r.version) ||
    !Array.isArray(r.collections) ||
    r.collections.length > 100
  )
    throw Error("MONGO_DOCUMENT_LIMIT");
  let nodes = 0;
  const collections = r.collections.map((value) => {
    const row = exactRecord(value, ["name", "options", "indexes"]),
      id = identifier(row.name);
    const identitySha256 = digest([scopeSha256, id]);
    const options = record(row.options);
    if (!options || !Array.isArray(row.indexes) || row.indexes.length > 64)
      throw Error("MONGO_DOCUMENT_LIMIT");
    const fields: {
      identitySha256: string;
      required: boolean;
      bsonTypes: string[];
      constraintsSha256: string;
    }[] = [];
    let unsupported = false;
    // A tagged item segment cannot collide with any literal BSON field name.
    type Segment = string | { arrayItem: true };
    const visit = (schema: unknown, path: Segment[], required: boolean) => {
      if (++nodes > 10000 || path.length > 16)
        throw Error("MONGO_DOCUMENT_LIMIT");
      const s = record(schema);
      if (!s) {
        unsupported = true;
        return;
      }
      const keys = Object.keys(s);
      if (
        keys.some(
          (k) =>
            ![
              "bsonType",
              "properties",
              "required",
              "additionalProperties",
              "description",
              "title",
              "enum",
              "minimum",
              "maximum",
              "minLength",
              "maxLength",
              "pattern",
              "minItems",
              "maxItems",
              "uniqueItems",
              "items",
            ].includes(k),
        )
      )
        unsupported = true;
      const types =
        s.bsonType === undefined
          ? []
          : Array.isArray(s.bsonType)
            ? s.bsonType
            : [s.bsonType];
      if (
        types.length > 32 ||
        (s.bsonType !== undefined && !types.length) ||
        new Set(types).size !== types.length ||
        types.some((t) => typeof t !== "string" || !bsonTypes.has(t))
      )
        unsupported = true;
      const normalizedTypes = [
        ...new Set(
          types.filter(
            (t): t is string => typeof t === "string" && bsonTypes.has(t),
          ),
        ),
      ].sort();
      const properties = record(s.properties);
      const requiredNames =
        s.required === undefined
          ? []
          : Array.isArray(s.required)
            ? s.required.map(identifier)
            : null;
      if (
        requiredNames === null ||
        requiredNames.length > 256 ||
        new Set(requiredNames).size !== requiredNames.length
      )
        throw Error("MONGO_DOCUMENT_REQUIRED");
      const constraints = Object.fromEntries(
        Object.entries(s)
          .filter(
            ([k]) =>
              ![
                "bsonType",
                "properties",
                "required",
                "items",
                "description",
                "title",
              ].includes(k),
          )
          .sort(([a], [b]) => a.localeCompare(b)),
      );
      // Preserve unsupported array item constraints and requirements for fields
      // outside the projected properties. Their meaning stays unknown, but a
      // change to the declared contract must not vanish from drift analysis.
      const undeclaredRequired = requiredNames
        .filter((key) => !properties || !Object.hasOwn(properties, key))
        .sort();
      const constraintInput =
        s.items !== undefined || undeclaredRequired.length
          ? {
              constraints,
              ...(s.items !== undefined ? { items: s.items } : {}),
              undeclaredRequired,
            }
          : constraints;
      fields.push({
        identitySha256: digest([identitySha256, path]),
        required,
        bsonTypes: normalizedTypes,
        constraintsSha256: digest(constraintInput),
      });
      if (s.properties !== undefined && !properties) unsupported = true;
      if (properties) {
        const names = Object.keys(properties);
        if (names.length > 256) throw Error("MONGO_DOCUMENT_LIMIT");
        for (const key of names.sort())
          visit(
            properties[key],
            [...path, identifier(key)],
            requiredNames.includes(key),
          );
        if (requiredNames.some((key) => !Object.hasOwn(properties, key)))
          unsupported = true;
      } else if (requiredNames.length) unsupported = true;
      if (s.items !== undefined) {
        // Item schemas expose bounded typed observations, not multikey index
        // semantics or complete validation. Tuple/conditional schemas remain
        // opaque and their exact definitions are retained in the parent digest.
        unsupported = true;
        if (normalizedTypes.includes("array") && record(s.items))
          visit(s.items, [...path, { arrayItem: true }], true);
      }
      if (
        s.additionalProperties !== undefined &&
        typeof s.additionalProperties !== "boolean"
      )
        unsupported = true;
      if (
        s.enum !== undefined &&
        (!Array.isArray(s.enum) || !s.enum.length || s.enum.length > 256)
      )
        unsupported = true;
      if (s.uniqueItems !== undefined && typeof s.uniqueItems !== "boolean")
        unsupported = true;
      if (
        s.pattern !== undefined &&
        (typeof s.pattern !== "string" || s.pattern.length > 1024)
      )
        unsupported = true;
      for (const key of ["minLength", "maxLength", "minItems", "maxItems"]) {
        if (
          s[key] !== undefined &&
          (number(s[key]) === null || number(s[key])! < 0)
        )
          unsupported = true;
      }
      for (const [low, high] of [
        ["minLength", "maxLength"],
        ["minItems", "maxItems"],
        ["minimum", "maximum"],
      ] as const) {
        const min = number(s[low]),
          max = number(s[high]);
        if (
          (s[low] !== undefined && min === null) ||
          (s[high] !== undefined && max === null) ||
          (min !== null && max !== null && min > max)
        )
          unsupported = true;
      }
    };
    const validator = record(options.validator);
    if (options.validator !== undefined) {
      if (
        !validator ||
        Object.keys(validator).some((k) => k !== "$jsonSchema") ||
        !Object.hasOwn(validator, "$jsonSchema")
      )
        unsupported = true;
      if (validator && Object.hasOwn(validator, "$jsonSchema"))
        visit(validator.$jsonSchema, [], true);
    }
    const indexes = row.indexes.map((v) => {
      const index = record(v);
      if (!index) throw Error("MONGO_DOCUMENT_INDEX");
      const key = record(index.key);
      if (!key || !Object.keys(key).length || Object.keys(key).length > 32)
        throw Error("MONGO_DOCUMENT_INDEX");
      const columns = Object.entries(key).map(([name, direction]) => {
        const n = number(direction);
        const kind =
          n === 1 &&
          (name === "$**" || name.endsWith(".$**"))
            ? "wildcard"
            : n === 1
              ? "ASC"
              : n === -1
                ? "DESC"
                : typeof direction === "string" &&
                    ["hashed", "text", "2d", "2dsphere", "wildcard"].includes(
                      direction,
                    )
                  ? direction
                  : "UNKNOWN";
        if (kind === "UNKNOWN") unsupported = true;
        return {
          identitySha256: digest([identitySha256, identifier(name).split(".")]),
          kind,
        };
      });
      if (
        (index.unique !== undefined && typeof index.unique !== "boolean") ||
        (index.sparse !== undefined && typeof index.sparse !== "boolean") ||
        (index.hidden !== undefined && typeof index.hidden !== "boolean") ||
        (index.partialFilterExpression !== undefined &&
          !record(index.partialFilterExpression))
      )
        unsupported = true;
      const ttl =
        index.expireAfterSeconds === undefined
          ? null
          : number(index.expireAfterSeconds);
      if (index.expireAfterSeconds !== undefined && (ttl === null || ttl < 0))
        unsupported = true;
      const metadataComplete =
        (index.unique === undefined || typeof index.unique === "boolean") &&
        (index.sparse === undefined || typeof index.sparse === "boolean") &&
        (index.hidden === undefined || typeof index.hidden === "boolean") &&
        (index.partialFilterExpression === undefined ||
          record(index.partialFilterExpression) !== null) &&
        (index.expireAfterSeconds === undefined ||
          (ttl !== null && ttl >= 0)) &&
        columns.every((column) => column.kind !== "UNKNOWN");
      return {
        identitySha256: digest([scopeSha256, id, identifier(index.name)]),
        metadataComplete,
        definitionSha256: mongoIndexDefinitionSha256(index),
        columns,
        unique: index.unique === true,
        hidden:
          index.hidden === undefined
            ? false
            : typeof index.hidden === "boolean"
              ? index.hidden
              : null,
        sparse: index.sparse === true,
        partial: index.partialFilterExpression !== undefined,
        ttlSeconds: ttl !== null && ttl >= 0 ? ttl : null,
      };
    });
    if (new Set(indexes.map((i) => i.identitySha256)).size !== indexes.length)
      throw Error("MONGO_DOCUMENT_DUPLICATE_INDEX");
    const action =
      options.validationAction === "warn"
        ? "warn"
        : options.validationAction === "error" ||
            options.validationAction === undefined
          ? "error"
          : "unknown";
    const level =
      options.validationLevel === "off"
        ? "off"
        : options.validationLevel === "moderate"
          ? "moderate"
          : options.validationLevel === "strict" ||
              options.validationLevel === undefined
            ? "strict"
            : "unknown";
    if (action === "unknown" || level === "unknown") unsupported = true;
    return {
      identitySha256,
      validatorSha256:
        options.validator === undefined ? null : digest(options.validator),
      validator:
        options.validator === undefined
          ? "absent"
          : unsupported
            ? "partial"
            : "declared-subset",
      validationAction: action,
      validationLevel: level,
      fields,
      indexes,
      findings: [
        ...(action === "warn" || level === "off"
          ? ["VALIDATION_NOT_ENFORCED"]
          : []),
        ...(level === "moderate" ? ["VALIDATION_PARTIAL"] : []),
        ...(indexes.some((i) => i.ttlSeconds !== null)
          ? ["TTL_DELETION_POLICY"]
          : []),
        ...(unsupported ? ["UNSUPPORTED_METADATA"] : []),
      ],
    };
  });
  if (
    new Set(collections.map((c) => c.identitySha256)).size !==
    collections.length
  )
    throw Error("MONGO_DOCUMENT_DUPLICATE_COLLECTION");
  return {
    kind: "mongodb-document-analysis",
    version: r.version,
    scopeSha256,
    coverage: "partial",
    collections,
    executable: false,
  };
}
