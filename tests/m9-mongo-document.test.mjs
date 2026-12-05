import test from "node:test";
import assert from "node:assert/strict";
import { analyzeMongoDocuments } from "../dist/packages/adapters/src/mongo-document-analysis.js";
const scope = "a".repeat(64);
const raw = {
  version: "8.0.1",
  collections: [
    {
      name: "private-collection",
      options: {
        validationAction: "warn",
        validator: {
          $jsonSchema: {
            bsonType: "object",
            required: ["private-field"],
            properties: {
              "private-field": {
                bsonType: "date",
                description: "secret-canary",
              },
            },
          },
        },
      },
      indexes: [
        {
          name: "private-index",
          key: { "private-field": { $numberInt: "1" } },
          expireAfterSeconds: { $numberLong: "3600" },
        },
      ],
    },
  ],
};
test("metadata-only MongoDB document analysis redacts all identities, preserves TTL and warns about enforcement", () => {
  const result = analyzeMongoDocuments(raw, scope);
  const collection = result.collections[0];
  assert.equal(collection.fields[1].required, true);
  assert.deepEqual(collection.fields[1].bsonTypes, ["date"]);
  assert.equal(collection.indexes[0].ttlSeconds, 3600);
  assert.equal(
    collection.indexes[0].columns[0].identitySha256,
    collection.fields[1].identitySha256,
  );
  assert.deepEqual(collection.findings, [
    "VALIDATION_NOT_ENFORCED",
    "TTL_DELETION_POLICY",
  ]);
  assert.equal(result.executable, false);
  assert.doesNotMatch(JSON.stringify(result), /private-|secret-canary/);
});
test("unsupported validators and invalid index bounds fail closed", () => {
  const changed = structuredClone(raw);
  changed.collections[0].options.validator.$expr = {};
  assert.equal(
    analyzeMongoDocuments(changed, scope).collections[0].validator,
    "partial",
  );
  const duplicate = structuredClone(raw);
  duplicate.collections[0].indexes.push(duplicate.collections[0].indexes[0]);
  assert.throws(
    () => analyzeMongoDocuments(duplicate, scope),
    /DUPLICATE_INDEX/,
  );
});

test("MongoDB document policy identifies declared validator and index risks without raw metadata", async () => {
  const { compareMongoDocumentAnalysis } = await import(
    "../dist/packages/core/src/mongodb-document-policy.js"
  );
  const changed = structuredClone(raw);
  changed.collections[0].options.validator.$jsonSchema.properties[
    "private-field"
  ].bsonType = "string";
  changed.collections[0].indexes[0].expireAfterSeconds = { $numberLong: "60" };
  changed.collections[0].indexes[0].unique = true;
  const a = analyzeMongoDocuments(raw, scope),
    b = analyzeMongoDocuments(changed, scope);
  const report = compareMongoDocumentAnalysis(a, b);
  assert.ok(report.findings.some((f) => f.code === "BSON_TYPE_CHANGE_REVIEW"));
  assert.ok(report.findings.some((f) => f.code === "TTL_DELETION_REVIEW"));
  assert.ok(
    report.findings.some((f) => f.code === "UNIQUENESS_PRECHECK_REQUIRED"),
  );
  assert.equal(report.dependencies[0].status, "declared-field");
  assert.equal(report.verdict, "INCONCLUSIVE");
  assert.doesNotMatch(JSON.stringify(report), /private-|secret-canary/);
  assert.throws(() =>
    compareMongoDocumentAnalysis(a, { ...b, scopeSha256: "b".repeat(64) }),
  );
  assert.throws(() =>
    compareMongoDocumentAnalysis(a, { ...b, executable: true }),
  );
  assert.equal(
    compareMongoDocumentAnalysis(a, { ...b, collections: [] }).findings[0].code,
    "COLLECTION_SCOPE_UNKNOWN",
  );
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  for (const locale of ["en", "es-AR", "pt-BR"])
    assert.ok(
      projectProductResult(
        locale,
        "mongoMetadataCompare",
        report,
      ).tables[0].rows.some((r) => r[2] === "TTL_DELETION_REVIEW"),
    );
});
test("CLI accepts document analysis projections and source capture envelopes but rejects mixed contracts", async () => {
  const { mkdtemp, realpath, writeFile, rm } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { dispatch } = await import("../dist/packages/cli/src/commands.js");
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-mongo-policy-")),
  );
  try {
    const analysis = analyzeMongoDocuments(raw, scope);
    await writeFile(join(root, "before.json"), JSON.stringify(analysis));
    await writeFile(
      join(root, "after.json"),
      JSON.stringify({
        kind: "m9-source-capture",
        engine: "mongodb",
        documentAnalysis: analysis,
      }),
    );
    const result = await dispatch([
      "mongodb-metadata-compare",
      root,
      "before.json",
      "after.json",
    ]);
    assert.equal(result.stderr, "");
    assert.equal(JSON.parse(result.stdout).kind, "mongodb-document-comparison");
    assert.equal(JSON.parse(result.stdout).executable, false);
    await writeFile(
      join(root, "after.json"),
      JSON.stringify({ kind: "mongodb-metadata-projection" }),
    );
    assert.equal(
      (
        await dispatch([
          "mongodb-metadata-compare",
          root,
          "before.json",
          "after.json",
        ])
      ).stdout,
      "",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("full MongoDB captures compare catalog options and document semantics together", async () => {
  const { normalizeM9Mongo } = await import(
    "../dist/packages/adapters/src/m9-source-normalize.js"
  );
  const { reviewMongoMetadata } = await import(
    "../dist/packages/adapters/src/m9-static.js"
  );
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const { mkdtemp, realpath, writeFile, rm } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-mongo-combined-")),
  );
  const capture = (value) => {
    const snapshot = normalizeM9Mongo(value, {
      engine: "mongodb",
      database: "fixture",
      version: value.version,
    });
    return {
      kind: "m9-source-capture",
      engine: "mongodb",
      version: value.version,
      coverage: "partial",
      readOnlyVerified: true,
      executable: false,
      release: "INCONCLUSIVE",
      snapshot,
      documentAnalysis: analyzeMongoDocuments(value, snapshot.scopeSha256),
    };
  };
  try {
    const modified = structuredClone(raw);
    modified.collections[0].options.validationAction = "error";
    modified.collections[0].options.collation = { locale: "en" };
    modified.collections[0].indexes[0].expireAfterSeconds = {
      $numberLong: "60",
    };
    const a = capture(raw),
      b = capture(modified);
    await writeFile(join(root, "a.json"), JSON.stringify(a));
    await writeFile(join(root, "b.json"), JSON.stringify(b));
    const report = await reviewMongoMetadata(root, "a.json", "b.json");
    assert.ok(report.findings.some((f) => f.code === "TTL_DELETION_REVIEW"));
    assert.deepEqual(report.catalogComparison.changes[0].components, [
      "OPTIONS",
      "INDEX_METADATA",
    ]);
    for (const locale of ["en", "es-AR", "pt-BR"])
      assert.ok(
        projectProductResult(
          locale,
          "mongoMetadataCompare",
          report,
        ).tables.some((t) =>
          t.rows.some((r) => r.includes("OPTIONS, INDEX_METADATA")),
        ),
      );
    await writeFile(
      join(root, "b.json"),
      JSON.stringify({
        ...b,
        documentAnalysis: { ...b.documentAnalysis, collections: [] },
      }),
    );
    await assert.rejects(
      reviewMongoMetadata(root, "a.json", "b.json"),
      /MONGO_CAPTURE_SCOPE/,
    );
    await writeFile(join(root, "b.json"), JSON.stringify(b.snapshot));
    assert.equal(
      (await reviewMongoMetadata(root, "a.json", "b.json")).kind,
      "mongodb-metadata-comparison",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Mongo document projections reject false certainty and derive omitted enforcement risks", async () => {
  const { parseMongoDocumentAnalysis, compareMongoDocumentAnalysis } =
    await import("../dist/packages/core/src/mongodb-document-policy.js");
  const before = analyzeMongoDocuments(raw, scope);
  const omitted = structuredClone(before);
  omitted.collections[0].findings = [];
  assert.deepEqual(
    parseMongoDocumentAnalysis(omitted).collections[0].findings,
    ["TTL_DELETION_POLICY", "VALIDATION_NOT_ENFORCED"],
  );
  const malformed = structuredClone(raw);
  malformed.collections[0].indexes[0].unique = "false";
  assert.ok(
    analyzeMongoDocuments(malformed, scope).collections[0].findings.includes(
      "UNSUPPORTED_METADATA",
    ),
  );
  const absent = structuredClone(raw);
  delete absent.collections[0].options.validator;
  const enforced = structuredClone(raw);
  enforced.collections[0].options.validationAction = "error";
  const review = compareMongoDocumentAnalysis(
    analyzeMongoDocuments(absent, scope),
    analyzeMongoDocuments(enforced, scope),
  );
  assert.ok(
    review.findings.some((f) => f.code === "VALIDATOR_ENABLE_PRECHECK"),
  );
  assert.ok(
    review.findings.some((f) => f.code === "VALIDATION_STRENGTHENED_PRECHECK"),
  );
  const indexed = structuredClone(raw);
  indexed.collections[0].indexes[0].unique = true;
  const relaxed = structuredClone(raw);
  relaxed.collections[0].indexes[0].expireAfterSeconds = 7200;
  const risks = compareMongoDocumentAnalysis(
    analyzeMongoDocuments(indexed, scope),
    analyzeMongoDocuments(relaxed, scope),
  );
  assert.ok(risks.findings.some((f) => f.code === "UNIQUENESS_RELAXED_REVIEW"));
  assert.ok(risks.findings.some((f) => f.code === "TTL_RETENTION_REVIEW"));
});

test("MongoDB preserves array validator changes and index option changes without leaking source expressions", async () => {
  const { compareMongoDocumentAnalysis } = await import(
    "../dist/packages/core/src/mongodb-document-policy.js"
  );
  const before = structuredClone(raw);
  before.collections[0].options.validator.$jsonSchema.properties[
    "private-field"
  ] = {
    bsonType: "array",
    items: { bsonType: "string", pattern: "private-pattern" },
  };
  before.collections[0].indexes[0].unique = true;
  before.collections[0].indexes[0].partialFilterExpression = {
    "private-field": { $exists: true },
  };
  const after = structuredClone(before);
  after.collections[0].options.validator.$jsonSchema.properties[
    "private-field"
  ].items.pattern = "changed-private-pattern";
  after.collections[0].indexes[0].partialFilterExpression = {
    "private-field": { $exists: false },
  };
  const a = analyzeMongoDocuments(before, scope),
    b = analyzeMongoDocuments(after, scope);
  assert.equal(a.collections[0].validator, "partial");
  const report = compareMongoDocumentAnalysis(a, b);
  for (const code of [
    "VALIDATOR_CONSTRAINT_CHANGE_REVIEW",
    "VALIDATOR_DEFINITION_CHANGE_REVIEW",
    "UNIQUENESS_PRECHECK_REQUIRED",
    "INDEX_DEFINITION_CHANGE_REVIEW",
  ])
    assert.ok(
      report.findings.some((f) => f.code === code),
      code,
    );
  assert.doesNotMatch(
    JSON.stringify([a, b, report]),
    /private-pattern|private-field/,
  );
  // Old projections remain readable and do not report a change solely because
  // an exact digest was not part of the earlier contract.
  const legacy = structuredClone(a);
  delete legacy.collections[0].validatorSha256;
  delete legacy.collections[0].indexes[0].definitionSha256;
  assert.ok(
    !compareMongoDocumentAnalysis(legacy, a).findings.some(
      (f) => f.code === "INDEX_DEFINITION_CHANGE_REVIEW",
    ),
  );
});

test("combined MongoDB captures reject mismatched declared validator and index definitions", async () => {
  const { normalizeM9Mongo } = await import(
    "../dist/packages/adapters/src/m9-source-normalize.js"
  );
  const { bindMongoDocumentCapture } = await import(
    "../dist/packages/core/src/mongodb-capture-binding.js"
  );
  const catalog = normalizeM9Mongo(raw, {
    engine: "mongodb",
    database: "fixture",
    version: raw.version,
  });
  const document = analyzeMongoDocuments(raw, catalog.scopeSha256);
  assert.doesNotThrow(() => bindMongoDocumentCapture(catalog, document));
  const wrongValidator = structuredClone(document);
  wrongValidator.collections[0].validatorSha256 = "f".repeat(64);
  assert.throws(
    () => bindMongoDocumentCapture(catalog, wrongValidator),
    /MONGO_CAPTURE_SCOPE/,
  );
  const wrongIndex = structuredClone(document);
  wrongIndex.collections[0].indexes[0].definitionSha256 = "f".repeat(64);
  assert.throws(
    () => bindMongoDocumentCapture(catalog, wrongIndex),
    /MONGO_CAPTURE_SCOPE/,
  );
});

test("MongoDB metadata comparison uses coverage on the absent side", async () => {
  const { compareMongoMetadata } = await import(
    "../dist/packages/core/src/mongodb-metadata.js"
  );
  const empty = {
    schemaVersion: 1,
    kind: "mongodb-metadata-projection",
    version: "8.0.0",
    scopeSha256: "a".repeat(64),
    coverage: "declared-complete",
    collections: [],
  };
  const next = {
    ...empty,
    coverage: "partial",
    collections: [
      {
        identitySha256: "b".repeat(64),
        validatorSha256: null,
        optionsSha256: "c".repeat(64),
        indexes: [],
      },
    ],
  };
  assert.equal(
    compareMongoMetadata(empty, next).changes[0].kind,
    "DECLARED_ADDED",
  );
  assert.equal(
    compareMongoMetadata(next, empty).changes[0].kind,
    "DECLARED_REMOVED",
  );
  assert.equal(
    compareMongoMetadata({ ...empty, coverage: "partial" }, next).changes[0]
      .kind,
    "UNKNOWN",
  );
});

test("MongoDB drift preserves individual index changes and previous dependency observations", async () => {
  const { compareMongoMetadata } = await import(
    "../dist/packages/core/src/mongodb-metadata.js"
  );
  const { compareMongoDocumentAnalysis } = await import(
    "../dist/packages/core/src/mongodb-document-policy.js"
  );
  const { normalizeM9Mongo } = await import(
    "../dist/packages/adapters/src/m9-source-normalize.js"
  );
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const profile = {
    engine: "mongodb",
    database: "fixture",
    version: raw.version,
  };
  const changed = structuredClone(raw);
  changed.collections[0].indexes[0].key = { "other-private-field": 1 };
  const previous = normalizeM9Mongo(raw, profile),
    current = normalizeM9Mongo(changed, profile);
  const metadata = compareMongoMetadata(previous, current);
  assert.equal(metadata.indexChanges.length, 1);
  assert.equal(metadata.indexChanges[0].kind, "DECLARED_CHANGED");
  const document = compareMongoDocumentAnalysis(
    analyzeMongoDocuments(raw, scope),
    analyzeMongoDocuments(changed, scope),
  );
  assert.equal(document.dependencyChanges.length, 2);
  assert.ok(
    document.dependencyChanges.every((edge) => edge.change === "unknown"),
  );
  const missing = structuredClone(current);
  missing.collections[0].indexes = [];
  assert.equal(
    compareMongoMetadata(current, missing).indexChanges[0].kind,
    "UNKNOWN",
  );
  assert.equal(
    compareMongoMetadata(current, { ...missing, coverage: "declared-complete" })
      .indexChanges[0].kind,
    "DECLARED_REMOVED",
  );
  assert.doesNotMatch(
    JSON.stringify([metadata, document]),
    /private-field|private-index/,
  );
  for (const locale of ["en", "es-AR", "pt-BR"])
    assert.ok(
      projectProductResult(
        locale,
        "mongoMetadataCompare",
        metadata,
      ).tables.some((t) =>
        t.rows.some((row) => row.includes("DECLARED_CHANGED")),
      ),
    );
});


test("MongoDB nested array item types remain distinct from literal field names", async () => {
  const { compareMongoDocumentAnalysis } = await import(
    "../dist/packages/core/src/mongodb-document-policy.js"
  );
  const before = structuredClone(raw);
  const properties =
    before.collections[0].options.validator.$jsonSchema.properties;
  properties["private-field"] = {
    bsonType: "array",
    items: {
      bsonType: "object",
      properties: { private_nested: { bsonType: "int" } },
    },
  };
  const after = structuredClone(before);
  after.collections[0].options.validator.$jsonSchema.properties[
    "private-field"
  ].items.properties.private_nested.bsonType = "long";
  const a = analyzeMongoDocuments(before, scope),
    b = analyzeMongoDocuments(after, scope);
  assert.equal(a.collections[0].validator, "partial");
  assert.equal(a.collections[0].fields.length, 4);
  const nested = a.collections[0].fields[3];
  assert.deepEqual(nested.bsonTypes, ["int"]);
  const review = compareMongoDocumentAnalysis(a, b);
  assert.ok(
    review.findings.some(
      (f) =>
        f.identitySha256 === nested.identitySha256 &&
        f.code === "BSON_TYPE_CHANGE_REVIEW",
    ),
  );
  assert.doesNotMatch(JSON.stringify([a, b, review]), /private[_-]/);
  const malformed = structuredClone(raw);
  malformed.collections[0].options.validator.$jsonSchema.properties[
    "private-field"
  ] = { bsonType: "string", minLength: 10, maxLength: 2 };
  assert.equal(
    analyzeMongoDocuments(malformed, scope).collections[0].validator,
    "partial",
  );
});


test("MongoDB hidden index transitions preserve enforcement and never infer wildcard field dependencies", async () => {
  const { compareMongoDocumentAnalysis, parseMongoDocumentAnalysis } =
    await import("../dist/packages/core/src/mongodb-document-policy.js");
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const before = structuredClone(raw);
  before.collections[0].indexes[0].unique = true;
  const after = structuredClone(before);
  after.collections[0].indexes[0].hidden = true;
  const a = analyzeMongoDocuments(before, scope);
  const b = analyzeMongoDocuments(after, scope);
  assert.equal(a.collections[0].indexes[0].hidden, false);
  assert.equal(b.collections[0].indexes[0].hidden, true);
  assert.equal(b.collections[0].indexes[0].unique, true);
  assert.equal(b.collections[0].indexes[0].ttlSeconds, 3600);
  const report = compareMongoDocumentAnalysis(a, b);
  assert.ok(report.findings.some((f) => f.code === "INDEX_HIDDEN_REVIEW"));
  assert.ok(
    !report.findings.some((f) => f.code === "UNIQUENESS_RELAXED_REVIEW"),
  );
  assert.ok(
    compareMongoDocumentAnalysis(b, a).findings.some(
      (f) => f.code === "INDEX_VISIBLE_REVIEW",
    ),
  );
  const legacy = structuredClone(a);
  delete legacy.collections[0].indexes[0].hidden;
  assert.ok(
    !compareMongoDocumentAnalysis(legacy, a).findings.some(
      (f) => f.code === "INDEX_VISIBLE_REVIEW",
    ),
  );
  const malformed = structuredClone(after);
  malformed.collections[0].indexes[0].hidden = "true";
  const unknown = analyzeMongoDocuments(malformed, scope);
  assert.equal(unknown.collections[0].indexes[0].hidden, null);
  unknown.collections[0].findings = [];
  assert.ok(
    parseMongoDocumentAnalysis(unknown).collections[0].findings.includes(
      "UNSUPPORTED_METADATA",
    ),
  );
  assert.ok(
    compareMongoDocumentAnalysis(a, unknown).findings.some(
      (f) => f.code === "INDEX_VISIBILITY_UNKNOWN",
    ),
  );
  const wildcard = structuredClone(raw);
  wildcard.collections[0].indexes = [
    { name: "private-wildcard", key: { "$**": 1 } },
  ];
  wildcard.collections[0].options.validator.$jsonSchema.properties["$**"] = {
    bsonType: "string",
  };
  const w = analyzeMongoDocuments(wildcard, scope);
  assert.equal(w.collections[0].indexes[0].columns[0].kind, "wildcard");
  assert.equal(
    compareMongoDocumentAnalysis(w, w).dependencies[0].status,
    "unknown-field",
  );
  for (const locale of ["en", "es-AR", "pt-BR"])
    assert.ok(
      projectProductResult(locale, "mongoMetadataCompare", report).tables.some(
        (t) => t.rows.some((row) => row.includes("INDEX_HIDDEN_REVIEW")),
      ),
    );
  assert.doesNotMatch(JSON.stringify([a, b, w, report]), /private-|secret-/);
});


test("malformed MongoDB index metadata cannot imply uniqueness relaxation or TTL removal", async () => {
  const { compareMongoDocumentAnalysis, parseMongoDocumentAnalysis } =
    await import("../dist/packages/core/src/mongodb-document-policy.js");
  const before = structuredClone(raw);
  before.collections[0].indexes[0].unique = true;
  const after = structuredClone(before);
  after.collections[0].indexes[0].unique = "false";
  after.collections[0].indexes[0].expireAfterSeconds = "invalid";
  const a = analyzeMongoDocuments(before, scope);
  const b = analyzeMongoDocuments(after, scope);
  assert.equal(a.collections[0].indexes[0].metadataComplete, true);
  assert.equal(b.collections[0].indexes[0].metadataComplete, false);
  b.collections[0].findings = [];
  assert.ok(
    parseMongoDocumentAnalysis(b).collections[0].findings.includes(
      "UNSUPPORTED_METADATA",
    ),
  );
  const review = compareMongoDocumentAnalysis(a, b);
  assert.ok(review.findings.some((f) => f.code === "INDEX_METADATA_UNKNOWN"));
  assert.ok(
    !review.findings.some((f) =>
      ["UNIQUENESS_RELAXED_REVIEW", "TTL_RETENTION_REVIEW"].includes(f.code),
    ),
  );
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  for (const locale of ["en", "es-AR", "pt-BR"])
    assert.ok(
      projectProductResult(locale, "mongoMetadataCompare", review).tables.some(
        (t) => t.rows.some((row) => row.includes("INDEX_METADATA_UNKNOWN")),
      ),
    );
});
