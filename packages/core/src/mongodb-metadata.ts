import { exactRecord, sha256 } from "./rehearsal-contract.js";

export function parseMongoMetadata(value: unknown) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "version",
    "scopeSha256",
    "coverage",
    "collections",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "mongodb-metadata-projection" ||
    typeof r.version !== "string" ||
    !/^[0-9]{1,2}\.[0-9]{1,3}\.[0-9]{1,3}$/.test(r.version) ||
    (r.coverage !== "partial" && r.coverage !== "declared-complete") ||
    !Array.isArray(r.collections) ||
    r.collections.length > 100
  )
    throw Error("MONGO_METADATA_INVALID");
  const collections = r.collections
    .map((entry) => {
      const c = exactRecord(entry, [
        "identitySha256",
        "validatorSha256",
        "optionsSha256",
        "indexes",
      ]);
      if (!Array.isArray(c.indexes) || c.indexes.length > 64)
        throw Error("MONGO_INDEX_LIMIT");
      const indexes = c.indexes
        .map((value) => {
          const i = exactRecord(value, ["identitySha256", "definitionSha256"]);
          return {
            identitySha256: sha256(i.identitySha256),
            definitionSha256: sha256(i.definitionSha256),
          };
        })
        .sort((a, b) => a.identitySha256.localeCompare(b.identitySha256));
      if (new Set(indexes.map((i) => i.identitySha256)).size !== indexes.length)
        throw Error("MONGO_DUPLICATE_INDEX");
      return {
        identitySha256: sha256(c.identitySha256),
        validatorSha256:
          c.validatorSha256 === null ? null : sha256(c.validatorSha256),
        optionsSha256: sha256(c.optionsSha256),
        indexes,
      };
    })
    .sort((a, b) => a.identitySha256.localeCompare(b.identitySha256));
  if (
    new Set(collections.map((c) => c.identitySha256)).size !==
    collections.length
  )
    throw Error("MONGO_DUPLICATE_COLLECTION");
  return {
    schemaVersion: 1 as const,
    kind: "mongodb-metadata-projection" as const,
    version: r.version,
    scopeSha256: sha256(r.scopeSha256),
    coverage: r.coverage,
    collections,
  };
}

export function compareMongoMetadata(before: unknown, after: unknown) {
  const a = parseMongoMetadata(before),
    b = parseMongoMetadata(after);
  if (a.scopeSha256 !== b.scopeSha256 || a.version !== b.version)
    throw Error("MONGO_SCOPE_MISMATCH");
  const complete =
    a.coverage === "declared-complete" && b.coverage === "declared-complete";
  const left = new Map(a.collections.map((c) => [c.identitySha256, c]));
  const right = new Map(b.collections.map((c) => [c.identitySha256, c]));
  const changes = [];
  const indexChanges: {
    collectionSha256: string;
    identitySha256: string;
    kind:
      | "UNKNOWN"
      | "DECLARED_ADDED"
      | "DECLARED_REMOVED"
      | "DECLARED_CHANGED";
  }[] = [];
  for (const id of [...new Set([...left.keys(), ...right.keys()])].sort()) {
    const old = left.get(id),
      next = right.get(id);
    if (!old || !next) {
      // Missing collections provide no independent observation of their indexes.
      for (const index of (old ?? next)!.indexes)
        indexChanges.push({
          collectionSha256: id,
          identitySha256: index.identitySha256,
          kind: "UNKNOWN",
        });
      changes.push({
        identitySha256: id,
        kind:
          (old ? b.coverage : a.coverage) !== "declared-complete"
            ? "UNKNOWN"
            : old
              ? "DECLARED_REMOVED"
              : "DECLARED_ADDED",
        components: [] as string[],
      });
      continue;
    }
    const components: string[] = [];
    if (old.validatorSha256 !== next.validatorSha256)
      components.push("VALIDATOR");
    if (old.optionsSha256 !== next.optionsSha256) components.push("OPTIONS");
    if (JSON.stringify(old.indexes) !== JSON.stringify(next.indexes))
      components.push("INDEX_METADATA");
    const oldIndexes = new Map(old.indexes.map((i) => [i.identitySha256, i]));
    const newIndexes = new Map(next.indexes.map((i) => [i.identitySha256, i]));
    for (const key of [
      ...new Set([...oldIndexes.keys(), ...newIndexes.keys()]),
    ].sort()) {
      const x = oldIndexes.get(key),
        y = newIndexes.get(key);
      if (!x || !y) {
        indexChanges.push({
          collectionSha256: id,
          identitySha256: key,
          kind:
            (x ? b.coverage : a.coverage) !== "declared-complete"
              ? "UNKNOWN"
              : x
                ? "DECLARED_REMOVED"
                : "DECLARED_ADDED",
        });
      } else if (x.definitionSha256 !== y.definitionSha256)
        indexChanges.push({
          collectionSha256: id,
          identitySha256: key,
          kind: "DECLARED_CHANGED",
        });
    }
    if (components.length)
      changes.push({
        identitySha256: id,
        kind: "DECLARED_CHANGED",
        components,
      });
  }
  return {
    kind: "mongodb-metadata-comparison" as const,
    version: a.version,
    coverage: complete ? "declared-complete" : "partial",
    changes,
    indexChanges,
    provenance: "external-unverified" as const,
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
