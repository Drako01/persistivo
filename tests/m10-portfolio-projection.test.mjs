import test from "node:test";
import assert from "node:assert/strict";
import {
  projectEnterpriseCatalog,
  prepareEnterprisePortfolio,
} from "../dist/packages/adapters/src/enterprise-snapshot.js";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const d = (c) => c.repeat(64),
  at = "2026-12-04T00:00:00.000Z",
  project = d("f");
const mongo = {
  schemaVersion: 1,
  kind: "mongodb-metadata-projection",
  version: "8.0.0",
  scopeSha256: d("a"),
  coverage: "declared-complete",
  collections: [
    {
      identitySha256: d("b"),
      validatorSha256: null,
      optionsSha256: d("c"),
      indexes: [],
    },
  ],
};
const sql = {
  schemaVersion: 1,
  kind: "sqlserver-metadata-projection",
  version: "16.0.1000.6",
  scopeSha256: d("a"),
  coverage: "partial",
  objects: [
    { identitySha256: d("b"), definitionSha256: d("c"), dependencies: [] },
  ],
  omissions: ["BUSINESS_ROWS"],
};
test("all six catalog families produce declared partial enterprise metadata", () => {
  for (const [engine, value] of [
    ["mongodb", mongo],
    ["sqlserver", sql],
    ...["mysql", "mariadb", "sqlite"].map((family, i) => [
      family,
      {
        schemaVersion: 1,
        family,
        version: ["8.4.4", "11.4.5", "3.49.1"][i],
        scopeSha256: d("a"),
        sourceSha256: d("b"),
        objects: [],
        omissions: [],
      },
    ]),
    ["postgresql", { version: "16.16", scope: ["private-canary"], tables: [] }],
  ]) {
    const projected = projectEnterpriseCatalog(
      value,
      project,
      "development",
      at,
    );
    assert.equal(projected.engine, engine);
    assert.equal(projected.coverage, "partial");
    assert.doesNotMatch(JSON.stringify(projected), /private-canary/);
  }
});
test("portfolio preparation binds declared local snapshots and rejects duplicate and escaping files", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-portfolio-")),
  );
  try {
    await writeFile(join(root, "mongo.json"), JSON.stringify(mongo));
    await writeFile(join(root, "sql.json"), JSON.stringify(sql));
    const sources = ["mongo.json", "sql.json"].map((file) => ({
      file,
      projectSha256: project,
      environment: "development",
      capturedAt: at,
    }));
    const selection = {
      schemaVersion: 1,
      kind: "persistivo-enterprise-selection",
      sources,
    };
    await writeFile(join(root, "selection.json"), JSON.stringify(selection));
    assert.equal(
      (await prepareEnterprisePortfolio(root, "selection.json")).snapshots
        .length,
      2,
    );
    await writeFile(
      join(root, "selection.json"),
      JSON.stringify({ ...selection, sources: [sources[0], sources[0]] }),
    );
    await assert.rejects(prepareEnterprisePortfolio(root, "selection.json"));
    await writeFile(
      join(root, "selection.json"),
      JSON.stringify({
        ...selection,
        sources: [{ ...sources[0], file: "../mongo.json" }],
      }),
    );
    await assert.rejects(prepareEnterprisePortfolio(root, "selection.json"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("MongoDB native capture findings flow into enterprise policy and remain scope bound", async () => {
  const { analyzeMongoDocuments } = await import(
    "../dist/packages/adapters/src/mongo-document-analysis.js"
  );
  const { normalizeM9Mongo } = await import(
    "../dist/packages/adapters/src/m9-source-normalize.js"
  );
  const { reviewEnterprisePortfolio } = await import(
    "../dist/packages/core/src/enterprise-intelligence.js"
  );
  const { prepareOrganizationPolicy } = await import(
    "../dist/packages/adapters/src/enterprise-policy.js"
  );
  const raw = {
    version: "8.0.0",
    collections: [
      {
        name: "private-canary",
        options: {
          validationAction: "warn",
          validator: { $jsonSchema: { bsonType: "object" } },
        },
        indexes: [
          { name: "ttl-canary", key: { expires: 1 }, expireAfterSeconds: 60 },
        ],
      },
    ],
  };
  const catalog = normalizeM9Mongo(raw, {
    engine: "mongodb",
    version: "8.0.0",
    database: "fixture",
  });
  const documentAnalysis = analyzeMongoDocuments(raw, catalog.scopeSha256);
  const capture = {
    kind: "m9-source-capture",
    engine: "mongodb",
    version: "8.0.0",
    profileSha256: d("a"),
    snapshot: catalog,
    readOnlyVerified: true,
    tls: "ca-ip-validation",
    coverage: "partial",
    release: "INCONCLUSIVE",
    executable: false,
    documentAnalysis,
  };
  const projected = projectEnterpriseCatalog(
    capture,
    project,
    "development",
    at,
  );
  assert.equal(
    projected.findings.filter((f) => f.severity === "high").length,
    2,
  );
  assert.doesNotMatch(JSON.stringify(projected), /private-canary|ttl-canary/);
  const policy = prepareOrganizationPolicy({
    schemaVersion: 1,
    kind: "persistivo-organization-policy-draft",
    maxCritical: 0,
    maxHigh: 0,
    maxDrift: 0,
    requireComplete: false,
  });
  assert.equal(
    reviewEnterprisePortfolio(
      {
        schemaVersion: 1,
        kind: "persistivo-enterprise-portfolio",
        snapshots: [projected],
      },
      policy,
    ).verdict,
    "BLOCKED",
  );
  assert.throws(
    () =>
      projectEnterpriseCatalog(
        {
          ...capture,
          documentAnalysis: { ...documentAnalysis, scopeSha256: d("e") },
        },
        project,
        "development",
        at,
      ),
    /SCOPE/,
  );
  assert.throws(
    () =>
      projectEnterpriseCatalog(
        {
          ...capture,
          documentAnalysis: { ...documentAnalysis, collections: [] },
        },
        project,
        "development",
        at,
      ),
    /SCOPE/,
  );
  const { compareEnterpriseSnapshots } = await import(
    "../dist/packages/core/src/enterprise-intelligence.js"
  );
  const after = {
    ...projected,
    capturedAt: "2026-12-05T00:00:00.000Z",
    findings: [],
  };
  assert.equal(
    compareEnterpriseSnapshots(projected, after).resolutions.length,
    0,
  );
  assert.equal(
    compareEnterpriseSnapshots(projected, after).unknownFindings.length,
    2,
  );
  assert.equal(
    compareEnterpriseSnapshots(
      { ...projected, coverage: "declared-complete" },
      { ...after, coverage: "declared-complete" },
    ).resolutions.length,
    2,
  );
});

test("enterprise portfolio publication is create-only and binds original source bytes and workspace", async () => {
  const { previewEnterprisePortfolio, publishEnterprisePortfolio } =
    await import("../dist/packages/adapters/src/enterprise-snapshot.js");
  const { dispatch } = await import("../dist/packages/cli/src/commands.js");
  const { readFile } = await import("node:fs/promises");
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-portfolio-publication-")),
  );
  try {
    await writeFile(join(root, "mongo.json"), JSON.stringify(mongo));
    await writeFile(
      join(root, "selection.json"),
      JSON.stringify({
        schemaVersion: 1,
        kind: "persistivo-enterprise-selection",
        sources: [
          {
            file: "mongo.json",
            projectSha256: project,
            environment: "development",
            capturedAt: at,
          },
        ],
      }),
    );
    const preview = await previewEnterprisePortfolio(root, "selection.json");
    const cli = await dispatch([
      "enterprise-portfolio-preview",
      root,
      "selection.json",
    ]);
    assert.equal(JSON.parse(cli.stdout).approvalSha256, preview.approvalSha256);
    await writeFile(join(root, "mongo.json"), JSON.stringify(mongo) + "\n");
    await assert.rejects(
      publishEnterprisePortfolio(
        root,
        "selection.json",
        preview.approvalSha256,
      ),
      /APPROVAL_STALE/,
    );
    const current = await previewEnterprisePortfolio(root, "selection.json");
    await assert.rejects(
      publishEnterprisePortfolio(
        root,
        "selection.json",
        current.approvalSha256,
        () => false,
      ),
      /CANCELLED/,
    );
    const result = await dispatch([
      "enterprise-portfolio-publish",
      root,
      "selection.json",
      current.approvalSha256,
    ]);
    assert.equal(result.code, 0);
    const saved = await readFile(
      join(root, "enterprise-portfolio.json"),
      "utf8",
    );
    assert.deepEqual(JSON.parse(saved), current.portfolio);
    assert.equal(
      (
        await dispatch([
          "enterprise-portfolio-publish",
          root,
          "selection.json",
          current.approvalSha256,
        ])
      ).code,
      4,
    );
    assert.equal(
      await readFile(join(root, "enterprise-portfolio.json"), "utf8"),
      saved,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("enterprise portfolio approval is invalidated by replacement of an identical workspace", async () => {
  const { mkdir, rename, readdir } = await import("node:fs/promises");
  const { previewEnterprisePortfolio, publishEnterprisePortfolio } =
    await import("../dist/packages/adapters/src/enterprise-snapshot.js");
  const parent = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-portfolio-identity-")),
  );
  const root = join(parent, "workspace");
  const selection = {
    schemaVersion: 1,
    kind: "persistivo-enterprise-selection",
    sources: [
      {
        file: "mongo.json",
        projectSha256: project,
        environment: "development",
        capturedAt: at,
      },
    ],
  };
  async function populate() {
    await mkdir(root);
    await writeFile(join(root, "mongo.json"), JSON.stringify(mongo));
    await writeFile(join(root, "selection.json"), JSON.stringify(selection));
  }
  try {
    await populate();
    const approved = await previewEnterprisePortfolio(root, "selection.json");
    await rename(root, join(parent, "original"));
    await populate();
    await assert.rejects(
      publishEnterprisePortfolio(
        root,
        "selection.json",
        approved.approvalSha256,
      ),
      /APPROVAL_STALE/,
    );
    assert.deepEqual((await readdir(root)).sort(), [
      "mongo.json",
      "selection.json",
    ]);
    const fresh = await previewEnterprisePortfolio(root, "selection.json");
    assert.equal(
      (
        await publishEnterprisePortfolio(
          root,
          "selection.json",
          fresh.approvalSha256,
        )
      ).created,
      true,
    );
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("catalog risks and dependency review actions remain digest-bound and read-only", async () => {
  const {
    reviewEnterprisePortfolio,
    compareEnterpriseSnapshots,
    parseEnterpriseSnapshot,
  } = await import("../dist/packages/core/src/enterprise-intelligence.js");
  const { prepareOrganizationPolicy } = await import(
    "../dist/packages/adapters/src/enterprise-policy.js"
  );
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const { enterpriseMarkdown } = await import(
    "../dist/packages/adapters/src/enterprise-review.js"
  );
  const catalog = {
    ...sql,
    objects: [
      {
        identitySha256: d("1"),
        definitionSha256: d("a"),
        dependencies: [d("2"), d("9")],
      },
      {
        identitySha256: d("2"),
        definitionSha256: d("b"),
        dependencies: [d("1")],
      },
      {
        identitySha256: d("3"),
        definitionSha256: d("c"),
        dependencies: [d("2")],
      },
    ],
  };
  const snapshot = projectEnterpriseCatalog(
    catalog,
    project,
    "development",
    at,
  );
  assert.equal(
    snapshot.findings.filter((f) => f.rule === "DEPENDENCY_CYCLE").length,
    2,
  );
  assert.equal(
    snapshot.findings.filter((f) => f.rule === "DEPENDENCY_OUTSIDE_SCOPE")
      .length,
    1,
  );
  const policy = prepareOrganizationPolicy({
    schemaVersion: 1,
    kind: "persistivo-organization-policy-draft",
    maxCritical: 0,
    maxHigh: 0,
    maxDrift: 0,
    requireComplete: false,
  });
  const report = reviewEnterprisePortfolio(
    {
      schemaVersion: 1,
      kind: "persistivo-enterprise-portfolio",
      snapshots: [snapshot],
    },
    policy,
  );
  assert.equal(report.health[0].findingActions.length, 3);
  assert.ok(
    report.health[0].findingActions.every(
      (f) => f.requiresApproval && !f.executable,
    ),
  );
  assert.ok(
    report.health[0].findingActions.some(
      (f) => f.action === "collect-metadata",
    ),
  );
  const markdown = enterpriseMarkdown({
    ...report,
    portfolioSha256: d("a"),
    inputPolicySha256: d("b"),
  });
  assert.match(markdown, /DEPENDENCY_OUTSIDE_SCOPE/);
  for (const locale of ["en", "es-AR", "pt-BR"])
    assert.ok(
      projectProductResult(locale, "enterpriseReview", report).tables.some(
        (t) => t.rows.some((row) => row.includes("review-dependencies")),
      ),
    );
  const modified = structuredClone(snapshot);
  modified.findings[0].severity = "info";
  assert.throws(() => parseEnterpriseSnapshot(modified), /FINDING_BINDING/);
  const before = {
    ...snapshot,
    capturedAt: "2026-12-03T00:00:00.000Z",
    findings: [],
  };
  const comparison = compareEnterpriseSnapshots(before, snapshot);
  assert.equal(comparison.regressions.length, 0);
  assert.equal(comparison.findingActions.length, 3);
  assert.ok(comparison.impacted.includes(d("3")));
});
