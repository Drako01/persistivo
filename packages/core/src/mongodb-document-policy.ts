import { boundedInteger, exactRecord, sha256 } from "./rehearsal-contract.js";

export const mongoBsonTypes = [
  "double",
  "string",
  "object",
  "array",
  "binData",
  "undefined",
  "objectId",
  "bool",
  "date",
  "null",
  "regex",
  "dbPointer",
  "javascript",
  "symbol",
  "javascriptWithScope",
  "int",
  "timestamp",
  "long",
  "decimal",
  "minKey",
  "maxKey",
  "number",
] as const;
const indexKinds = [
  "ASC",
  "DESC",
  "hashed",
  "text",
  "2d",
  "2dsphere",
  "wildcard",
  "UNKNOWN",
] as const;
const sourceFindings = [
  "VALIDATION_NOT_ENFORCED",
  "VALIDATION_PARTIAL",
  "TTL_DELETION_POLICY",
  "UNSUPPORTED_METADATA",
] as const;

function choose<T extends string>(value: unknown, choices: readonly T[]): T {
  if (typeof value !== "string" || !choices.includes(value as T))
    throw Error("MONGO_DOCUMENT_POLICY_ENUM");
  return value as T;
}
function array(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max)
    throw Error("MONGO_DOCUMENT_POLICY_LIMIT");
  return value;
}
function bool(value: unknown): boolean {
  if (typeof value !== "boolean") throw Error("MONGO_DOCUMENT_POLICY_BOOLEAN");
  return value;
}
function unique<T>(values: T[], key: (value: T) => string, sort = true): T[] {
  if (new Set(values.map(key)).size !== values.length)
    throw Error("MONGO_DOCUMENT_POLICY_DUPLICATE");
  return sort ? values.sort((a, b) => key(a).localeCompare(key(b))) : values;
}

/** Accept only redacted metadata projections, never documents or executable expressions. */
export function parseMongoDocumentAnalysis(input: unknown) {
  const r = exactRecord(input, [
    "kind",
    "version",
    "scopeSha256",
    "coverage",
    "collections",
    "executable",
  ]);
  if (
    r.kind !== "mongodb-document-analysis" ||
    r.coverage !== "partial" ||
    r.executable !== false ||
    typeof r.version !== "string" ||
    !/^\d{1,2}\.\d{1,3}\.\d{1,3}$/.test(r.version)
  )
    throw Error("MONGO_DOCUMENT_POLICY_INPUT");
  let totalFields = 0;
  const collections = unique(
    array(r.collections, 100).map((value) => {
      const hasValidatorDigest =
        !!value &&
        typeof value === "object" &&
        Object.hasOwn(value, "validatorSha256");
      const c = exactRecord(value, [
        "identitySha256",
        "validator",
        "validationAction",
        "validationLevel",
        "fields",
        "indexes",
        "findings",
        ...(hasValidatorDigest ? ["validatorSha256"] : []),
      ]);
      const fields = unique(
        array(c.fields, 10000).map((value) => {
          if (++totalFields > 10000) throw Error("MONGO_DOCUMENT_POLICY_LIMIT");
          const f = exactRecord(value, [
            "identitySha256",
            "required",
            "bsonTypes",
            "constraintsSha256",
          ]);
          return {
            identitySha256: sha256(f.identitySha256),
            required: bool(f.required),
            bsonTypes: unique(
              array(f.bsonTypes, 32).map((t) => choose(t, mongoBsonTypes)),
              (t) => t,
            ),
            constraintsSha256: sha256(f.constraintsSha256),
          };
        }),
        (f) => f.identitySha256,
      );
      const indexes = unique(
        array(c.indexes, 64).map((value) => {
          const hasDefinition =
            !!value &&
            typeof value === "object" &&
            Object.hasOwn(value, "definitionSha256");
          const hasHidden =
            !!value &&
            typeof value === "object" &&
            Object.hasOwn(value, "hidden");
          const hasCompleteness =
            !!value &&
            typeof value === "object" &&
            Object.hasOwn(value, "metadataComplete");
          const i = exactRecord(value, [
            "identitySha256",
            "columns",
            "unique",
            "sparse",
            "partial",
            "ttlSeconds",
            ...(hasDefinition ? ["definitionSha256"] : []),
            ...(hasHidden ? ["hidden"] : []),
            ...(hasCompleteness ? ["metadataComplete"] : []),
          ]);
          const columns = unique(
            array(i.columns, 32).map((value) => {
              const k = exactRecord(value, ["identitySha256", "kind"]);
              return {
                identitySha256: sha256(k.identitySha256),
                kind: choose(k.kind, indexKinds),
              };
            }),
            (k) => k.identitySha256,
            false,
          );
          if (!columns.length) throw Error("MONGO_DOCUMENT_POLICY_INDEX");
          return {
            identitySha256: sha256(i.identitySha256),
            ...(hasDefinition
              ? { definitionSha256: sha256(i.definitionSha256) }
              : {}),
            columns,
            ...(hasCompleteness
              ? {
                  metadataComplete:
                    bool(i.metadataComplete) &&
                    i.hidden !== null &&
                    columns.every((column) => column.kind !== "UNKNOWN"),
                }
              : {}),
            unique: bool(i.unique),
            ...(hasHidden
              ? { hidden: i.hidden === null ? null : bool(i.hidden) }
              : {}),
            sparse: bool(i.sparse),
            partial: bool(i.partial),
            ttlSeconds:
              i.ttlSeconds === null
                ? null
                : boundedInteger(i.ttlSeconds, 0, Number.MAX_SAFE_INTEGER),
          };
        }),
        (i) => i.identitySha256,
      );
      const validator = choose(c.validator, [
        "absent",
        "partial",
        "declared-subset",
      ] as const);
      if (validator === "absent" && fields.length)
        throw Error("MONGO_DOCUMENT_POLICY_VALIDATOR");
      if (
        hasValidatorDigest &&
        (c.validatorSha256 === null) !== (validator === "absent")
      )
        throw Error("MONGO_DOCUMENT_POLICY_VALIDATOR");
      const validatorSha256 = hasValidatorDigest
        ? c.validatorSha256 === null
          ? null
          : sha256(c.validatorSha256)
        : undefined;
      const validationAction = choose(c.validationAction, [
        "warn",
        "error",
        "unknown",
      ] as const);
      const validationLevel = choose(c.validationLevel, [
        "off",
        "moderate",
        "strict",
        "unknown",
      ] as const);
      const declared = unique(
        array(c.findings, 4).map((f) => choose(f, sourceFindings)),
        (f) => f,
      );
      // Never let a contradictory imported projection suppress visible risks.
      const findings = new Set<(typeof sourceFindings)[number]>(declared);
      if (validationAction === "warn" || validationLevel === "off")
        findings.add("VALIDATION_NOT_ENFORCED");
      if (validationLevel === "moderate") findings.add("VALIDATION_PARTIAL");
      if (indexes.some((i) => i.ttlSeconds !== null))
        findings.add("TTL_DELETION_POLICY");
      if (
        validator === "partial" ||
        validationAction === "unknown" ||
        validationLevel === "unknown" ||
        indexes.some(
          (i) =>
            i.metadataComplete === false ||
            i.hidden === null ||
            i.columns.some((k) => k.kind === "UNKNOWN"),
        )
      )
        findings.add("UNSUPPORTED_METADATA");
      return {
        identitySha256: sha256(c.identitySha256),
        ...(hasValidatorDigest ? { validatorSha256 } : {}),
        validator,
        validationAction,
        validationLevel,
        fields,
        indexes,
        findings: [...findings].sort(),
      };
    }),
    (c) => c.identitySha256,
  );
  return {
    kind: "mongodb-document-analysis" as const,
    version: r.version,
    scopeSha256: sha256(r.scopeSha256),
    coverage: "partial" as const,
    collections,
    executable: false as const,
  };
}

type Analysis = ReturnType<typeof parseMongoDocumentAnalysis>;
export function mongoIndexDependencies(analysis: Analysis) {
  return analysis.collections.flatMap((c) => {
    const fields = new Set(c.fields.map((f) => f.identitySha256));
    return c.indexes.flatMap((i) =>
      i.columns.map((k) => ({
        collectionSha256: c.identitySha256,
        indexSha256: i.identitySha256,
        fieldSha256: k.identitySha256,
        status:
          k.kind !== "wildcard" &&
          k.kind !== "UNKNOWN" &&
          fields.has(k.identitySha256)
            ? "declared-field"
            : "unknown-field",
      })),
    );
  });
}

/** Changes are declared metadata risks, not executed transformations or observed data loss.
 * Partial catalog absence is never treated as proof of removal. */
export function compareMongoDocumentAnalysis(before: unknown, after: unknown) {
  const a = parseMongoDocumentAnalysis(before),
    b = parseMongoDocumentAnalysis(after);
  if (a.version !== b.version || a.scopeSha256 !== b.scopeSha256)
    throw Error("MONGO_DOCUMENT_POLICY_SCOPE");
  const findings: {
    collectionSha256: string;
    identitySha256: string;
    code: string;
    severity: "high" | "medium" | "unknown";
  }[] = [];
  const emit = (
    collectionSha256: string,
    identitySha256: string,
    code: string,
    severity: "high" | "medium" | "unknown",
  ) => {
    if (findings.length >= 20000) throw Error("MONGO_DOCUMENT_POLICY_LIMIT");
    findings.push({ collectionSha256, identitySha256, code, severity });
  };
  const left = new Map(a.collections.map((c) => [c.identitySha256, c]));
  const right = new Map(b.collections.map((c) => [c.identitySha256, c]));
  for (const id of [...new Set([...left.keys(), ...right.keys()])].sort()) {
    const old = left.get(id),
      next = right.get(id);
    if (!old || !next) {
      emit(id, id, "COLLECTION_SCOPE_UNKNOWN", "unknown");
      continue;
    }
    if (
      old.validator === "partial" ||
      next.validator === "partial" ||
      old.validationAction === "unknown" ||
      old.validationLevel === "unknown" ||
      next.validationAction === "unknown" ||
      next.validationLevel === "unknown"
    )
      emit(id, id, "VALIDATOR_SCOPE_UNKNOWN", "unknown");
    if (old.validator !== "absent" && next.validator === "absent")
      emit(id, id, "VALIDATOR_REMOVAL_REVIEW", "high");
    if (old.validator === "absent" && next.validator !== "absent")
      emit(id, id, "VALIDATOR_ENABLE_PRECHECK", "high");
    if (
      (old.validationAction === "warn" && next.validationAction === "error") ||
      (old.validationLevel === "off" &&
        ["strict", "moderate"].includes(next.validationLevel)) ||
      (old.validationLevel === "moderate" && next.validationLevel === "strict")
    )
      emit(id, id, "VALIDATION_STRENGTHENED_PRECHECK", "high");
    if (
      (old.validationAction === "error" && next.validationAction === "warn") ||
      (old.validationLevel === "strict" &&
        ["off", "moderate"].includes(next.validationLevel)) ||
      (old.validationLevel === "moderate" && next.validationLevel === "off")
    )
      emit(id, id, "VALIDATION_WEAKENED", "high");
    if (
      old.validatorSha256 !== undefined &&
      next.validatorSha256 !== undefined &&
      old.validatorSha256 !== next.validatorSha256
    )
      emit(id, id, "VALIDATOR_DEFINITION_CHANGE_REVIEW", "high");
    const previousFields = new Map(
      old.fields.map((f) => [f.identitySha256, f]),
    );
    const currentFields = new Map(
      next.fields.map((f) => [f.identitySha256, f]),
    );
    for (const key of [
      ...new Set([...previousFields.keys(), ...currentFields.keys()]),
    ].sort()) {
      const x = previousFields.get(key),
        y = currentFields.get(key);
      if (!y) {
        emit(id, key, "FIELD_SCOPE_UNKNOWN", "unknown");
        continue;
      }
      if (!x) {
        emit(
          id,
          key,
          y.required &&
            old.validator !== "partial" &&
            next.validator !== "partial"
            ? "REQUIRED_FIELD_REVIEW"
            : "FIELD_SCOPE_UNKNOWN",
          y.required &&
            old.validator !== "partial" &&
            next.validator !== "partial"
            ? "high"
            : "unknown",
        );
        continue;
      }
      if (!x.required && y.required)
        emit(id, key, "REQUIRED_FIELD_REVIEW", "high");
      if (x.required && !y.required)
        emit(id, key, "REQUIRED_FIELD_RELAXED", "medium");
      if (JSON.stringify(x.bsonTypes) !== JSON.stringify(y.bsonTypes))
        emit(id, key, "BSON_TYPE_CHANGE_REVIEW", "high");
      if (x.constraintsSha256 !== y.constraintsSha256)
        emit(id, key, "VALIDATOR_CONSTRAINT_CHANGE_REVIEW", "high");
    }
    const previousIndexes = new Map(
      old.indexes.map((i) => [i.identitySha256, i]),
    );
    const currentIndexes = new Map(
      next.indexes.map((i) => [i.identitySha256, i]),
    );
    for (const key of [
      ...new Set([...previousIndexes.keys(), ...currentIndexes.keys()]),
    ].sort()) {
      const x = previousIndexes.get(key),
        y = currentIndexes.get(key);
      if (!y) {
        emit(id, key, "INDEX_SCOPE_UNKNOWN", "unknown");
        continue;
      }
      const metadataKnown =
        x?.metadataComplete !== false && y.metadataComplete !== false;
      if (!metadataKnown)
        emit(id, key, "INDEX_METADATA_UNKNOWN", "unknown");
      if (
        metadataKnown &&
        y.ttlSeconds !== null &&
        (!x || x.ttlSeconds === null || y.ttlSeconds < x.ttlSeconds)
      )
        emit(id, key, "TTL_DELETION_REVIEW", "high");
      const definitionChanged =
        !!x &&
        x.definitionSha256 !== undefined &&
        y.definitionSha256 !== undefined &&
        x.definitionSha256 !== y.definitionSha256;
      if (
        metadataKnown &&
        y.unique &&
        (!x?.unique ||
          JSON.stringify(x.columns) !== JSON.stringify(y.columns) ||
          x.partial !== y.partial ||
          x.sparse !== y.sparse ||
          definitionChanged)
      )
        emit(id, key, "UNIQUENESS_PRECHECK_REQUIRED", "high");
      if (metadataKnown && x?.unique && !y.unique)
        emit(id, key, "UNIQUENESS_RELAXED_REVIEW", "high");
      const visibilityKnown =
        typeof x?.hidden === "boolean" && typeof y.hidden === "boolean";
      const visibilityChanged = visibilityKnown && x!.hidden !== y.hidden;
      if (visibilityChanged)
        emit(
          id,
          key,
          y.hidden ? "INDEX_HIDDEN_REVIEW" : "INDEX_VISIBLE_REVIEW",
          "medium",
        );
      if (x && (x.hidden === null || y.hidden === null))
        emit(id, key, "INDEX_VISIBILITY_UNKNOWN", "unknown");
      if (
        metadataKnown &&
        x?.ttlSeconds !== null &&
        x?.ttlSeconds !== undefined &&
        (y.ttlSeconds === null || y.ttlSeconds > x.ttlSeconds)
      )
        emit(id, key, "TTL_RETENTION_REVIEW", "medium");
      if (
        x &&
        (definitionChanged ||
          visibilityChanged ||
          JSON.stringify(x.columns) !== JSON.stringify(y.columns) ||
          (metadataKnown &&
            (x.unique !== y.unique ||
              x.sparse !== y.sparse ||
              x.partial !== y.partial ||
              x.ttlSeconds !== y.ttlSeconds)))
      )
        emit(id, key, "INDEX_DEFINITION_CHANGE_REVIEW", "medium");
    }
  }
  // Compare observed index-field edges rather than dropping the previous graph.
  // An absent edge under partial coverage is unknown, not proof of deletion.
  const dependencies = mongoIndexDependencies(b);
  const beforeDependencies = mongoIndexDependencies(a);
  type Edge = (typeof dependencies)[number];
  const key = (edge: Edge) =>
    [edge.collectionSha256, edge.indexSha256, edge.fieldSha256].join(":");
  const previousEdges = new Map(
    beforeDependencies.map((edge) => [key(edge), edge]),
  );
  const currentEdges = new Map(dependencies.map((edge) => [key(edge), edge]));
  const dependencyChanges = [
    ...new Set([...previousEdges.keys(), ...currentEdges.keys()]),
  ]
    .sort()
    .flatMap((id) => {
      const previous = previousEdges.get(id),
        current = currentEdges.get(id);
      if (previous && current && previous.status === current.status) return [];
      const edge = (previous ?? current)!;
      return [
        {
          collectionSha256: edge.collectionSha256,
          indexSha256: edge.indexSha256,
          fieldSha256: edge.fieldSha256,
          before: previous?.status ?? null,
          after: current?.status ?? null,
          change: previous && current ? "declared-status-change" : "unknown",
        },
      ];
    });
  return {
    kind: "mongodb-document-comparison" as const,
    version: a.version,
    scopeSha256: a.scopeSha256,
    coverage: "partial" as const,
    findings,
    dependencies,
    dependencyChanges,
    provenance: "external-unverified" as const,
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
