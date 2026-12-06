import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { reviewFrameworkPhases } from "../dist/packages/adapters/src/framework-phase-review.js";

test("all seven framework phase contracts support explicit SQL exports without loading scripts", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-phases-")),
  );
  try {
    for (const [framework, id, up, down, combined] of [
      ["flyway", "1", "V1__init.sql", "U1__init.sql", false],
      ["liquibase", "owner.1", "liquibase-up.sql", "liquibase-down.sql", false],
      [
        "prisma",
        "20261204000000",
        "20261204000000_init/migration.sql",
        null,
        false,
      ],
      [
        "typeorm",
        "Init1760000000000",
        "typeorm-up.sql",
        "typeorm-down.sql",
        false,
      ],
      ["alembic", "a1234", "alembic-up.sql", "alembic-down.sql", false],
      ["go-migrate", "1", "001_init.up.sql", "001_init.down.sql", false],
      ["goose", "1", "001_init.sql", null, true],
    ]) {
      await mkdir(dirname(join(root, up)), { recursive: true });
      await writeFile(
        join(root, up),
        combined
          ? "-- +goose Up\nCREATE TABLE private_canary(id int);\n-- +goose Down\nDROP TABLE private_canary;\n"
          : "CREATE TABLE private_canary(id int);",
      );
      if (down) await writeFile(join(root, down), "DROP TABLE private_canary;");
      const config = {
        schemaVersion: 1,
        kind: "framework-phase-selection",
        framework,
        engine: "postgresql",
        version: "16.16",
        entries: [{ id, up, down, dependsOn: [], nativeCombined: combined }],
      };
      await writeFile(join(root, "phases.json"), JSON.stringify(config));
      const result = await dispatch([
        "framework-phase-review",
        root,
        "phases.json",
      ]);
      assert.equal(result.stderr, "", framework);
      const report = JSON.parse(result.stdout);
      assert.equal(report.rollbackVerified, false);
      assert.equal(report.migrations[0].upReview.statements, 1);
      assert.equal(
        report.migrations[0].rollback,
        down || combined ? "declared" : "unknown",
      );
      assert.doesNotMatch(result.stdout, /private_canary/);
      if (down || combined) {
        let targets;
        await reviewFrameworkPhases(root, "phases.json", undefined, (value) => {
          targets = value;
        });
        assert.ok(targets.some((t) => t.relativePath === (down ?? up)));
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("phase path pairing rejects mixed identities and executable ORM files", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-phase-block-")),
  );
  try {
    const base = {
      schemaVersion: 1,
      kind: "framework-phase-selection",
      framework: "go-migrate",
      engine: "postgresql",
      version: "16.16",
    };
    for (const e of [
      {
        id: "1",
        up: "001_a.up.sql",
        down: "001_b.down.sql",
        dependsOn: [],
        nativeCombined: false,
      },
      {
        id: "1",
        up: "001_a.up.sql",
        down: "run.py",
        dependsOn: [],
        nativeCombined: false,
      },
    ]) {
      await writeFile(
        join(root, "phases.json"),
        JSON.stringify({ ...base, entries: [e] }),
      );
      assert.equal(
        (await dispatch(["framework-phase-review", root, "phases.json"]))
          .stderr,
        "FRAMEWORK_PHASE_BLOCKED\n",
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Flyway phase review rejects mismatched undo versions and reversed native ordering", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-flyway-phases-")),
  );
  try {
    for (const file of [
      "V1__one.sql",
      "V2__two.sql",
      "U1__undo.sql",
      "U2__undo.sql",
    ])
      await writeFile(join(root, file), "SELECT 1;");
    const base = {
      schemaVersion: 1,
      kind: "framework-phase-selection",
      framework: "flyway",
      engine: "postgresql",
      version: "16.16",
    };
    const one = {
      id: "1",
      up: "V1__one.sql",
      down: "U1__undo.sql",
      dependsOn: [],
      nativeCombined: false,
    };
    const two = {
      id: "2",
      up: "V2__two.sql",
      down: "U2__undo.sql",
      dependsOn: [],
      nativeCombined: false,
    };
    const inspect = async (entries) => {
      await writeFile(
        join(root, "phases.json"),
        JSON.stringify({ ...base, entries }),
      );
      return dispatch(["framework-phase-review", root, "phases.json"]);
    };
    assert.equal((await inspect([one, two])).stderr, "");
    assert.equal(
      (await inspect([{ ...one, down: "U2__undo.sql" }])).stderr,
      "FRAMEWORK_PHASE_BLOCKED\n",
    );
    assert.equal(
      (await inspect([two, one])).stderr,
      "FRAMEWORK_PHASE_BLOCKED\n",
    );
    assert.equal(
      (await inspect([{ ...one, down: "V2__two.sql" }])).stderr,
      "FRAMEWORK_PHASE_BLOCKED\n",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("explicit phase selections can be bound and published only with a current approval", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-phase-publish-")),
  );
  try {
    const config = {
      schemaVersion: 1,
      kind: "framework-phase-selection",
      framework: "alembic",
      engine: "postgresql",
      version: "16.16",
      entries: [
        {
          id: "a1234",
          up: "up.sql",
          down: "down.sql",
          dependsOn: [],
          nativeCombined: false,
        },
      ],
    };
    await writeFile(join(root, "draft.json"), JSON.stringify(config));
    await writeFile(join(root, "up.sql"), "CREATE TABLE example(id int);");
    await writeFile(join(root, "down.sql"), "DROP TABLE example;");
    const preview = async () =>
      JSON.parse(
        (await dispatch(["framework-phase-preview", root, "draft.json"]))
          .stdout,
      );
    const publish = (token) =>
      dispatch(["framework-phase-publish", root, "draft.json", token]);
    const first = await preview();
    await writeFile(join(root, "down.sql"), "DROP TABLE other;");
    assert.equal((await publish(first.approvalSha256)).code, 4);
    const second = await preview();
    assert.notEqual(first.approvalSha256, second.approvalSha256);
    assert.equal((await publish(second.approvalSha256)).code, 0);
    assert.equal(
      (await reviewFrameworkPhases(root, "framework-phases.json")).sourceBound,
      true,
    );
    assert.equal((await publish(second.approvalSha256)).code, 4);
    await writeFile(join(root, "up.sql"), "SELECT 1;");
    assert.equal(
      (
        await dispatch([
          "framework-phase-review",
          root,
          "framework-phases.json",
        ])
      ).stderr,
      "FRAMEWORK_PHASE_BLOCKED\n",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Flyway phase selection retains repeatable reruns, order and unknown rollback", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-repeatable-")),
  );
  try {
    const v = {
      id: "1",
      up: "V1__init.sql",
      down: null,
      dependsOn: [],
      nativeCombined: false,
    };
    const r = {
      id: "R__view",
      up: "R__view.sql",
      down: null,
      dependsOn: ["1"],
      nativeCombined: false,
    };
    await writeFile(join(root, v.up), "CREATE TABLE example(id int);");
    await writeFile(join(root, r.up), "SELECT 1;");
    const config = {
      schemaVersion: 1,
      kind: "framework-phase-selection",
      framework: "flyway",
      engine: "postgresql",
      version: "16.16",
      entries: [v, r],
    };
    const ledger = {
      schemaVersion: 1,
      engine: "postgresql",
      version: "16.16",
      ledger: {
        schemaVersion: 1,
        kind: "flyway-sql-history",
        coverage: "declared-complete",
        rows: [
          {
            installed_rank: 1,
            version: "1",
            script: v.up,
            checksum: 1,
            success: true,
            type: "SQL",
          },
          {
            installed_rank: 2,
            version: null,
            script: r.up,
            checksum: 2,
            success: true,
            type: "SQL",
          },
          {
            installed_rank: 3,
            version: null,
            script: r.up,
            checksum: 3,
            success: true,
            type: "SQL",
          },
        ],
      },
    };
    await writeFile(join(root, "ledger.json"), JSON.stringify(ledger));
    await writeFile(join(root, "phases.json"), JSON.stringify(config));
    const report = await reviewFrameworkPhases(
      root,
      "phases.json",
      "ledger.json",
    );
    assert.equal(report.migrations[1].kind, "repeatable");
    assert.equal(report.migrations[1].rollback, "unknown");
    assert.equal(report.ledger.states[1].observedRuns, 2);
    assert.equal(report.ledger.states[1].checksumChangedBetweenRuns, true);
    assert.ok(!report.ledger.findings.some((f) => f.code === "DUPLICATE"));
    for (const entries of [
      [r, v],
      [v, { ...r, down: "undo.sql" }],
      [v, { ...r, id: "2" }],
    ]) {
      await writeFile(
        join(root, "phases.json"),
        JSON.stringify({ ...config, entries }),
      );
      await assert.rejects(reviewFrameworkPhases(root, "phases.json"));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("framework approval cannot be replayed in an identical or replaced workspace", async () => {
  const { rename, readdir } = await import("node:fs/promises");
  const { previewFrameworkPhaseSelection, publishFrameworkPhaseSelection } =
    await import("../dist/packages/adapters/src/framework-phase-review.js");
  const parent = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-phase-identity-")),
  );
  const root = join(parent, "workspace"),
    other = join(parent, "other");
  const draft = {
    schemaVersion: 1,
    kind: "framework-phase-selection",
    framework: "alembic",
    engine: "postgresql",
    version: "16.16",
    entries: [
      {
        id: "a1234",
        up: "up.sql",
        down: null,
        dependsOn: [],
        nativeCombined: false,
      },
    ],
  };
  async function populate(dir) {
    await mkdir(dir);
    await writeFile(join(dir, "draft.json"), JSON.stringify(draft));
    await writeFile(join(dir, "up.sql"), "SELECT 1;");
  }
  try {
    await populate(root);
    await populate(other);
    const approved = await previewFrameworkPhaseSelection(root, "draft.json");
    await assert.rejects(
      publishFrameworkPhaseSelection(
        other,
        "draft.json",
        approved.approvalSha256,
      ),
      /FRAMEWORK_SELECTION_CHANGED/,
    );
    await rename(root, join(parent, "original"));
    await populate(root);
    await assert.rejects(
      publishFrameworkPhaseSelection(
        root,
        "draft.json",
        approved.approvalSha256,
      ),
      /FRAMEWORK_SELECTION_CHANGED/,
    );
    assert.deepEqual((await readdir(root)).sort(), ["draft.json", "up.sql"]);
    const fresh = await previewFrameworkPhaseSelection(root, "draft.json");
    assert.equal(
      (
        await publishFrameworkPhaseSelection(
          root,
          "draft.json",
          fresh.approvalSha256,
        )
      ).created,
      true,
    );
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("phase dependencies combine declared and SQL references without certifying rollback", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-phase-deps-")),
  );
  try {
    await writeFile(
      join(root, "001_init.up.sql"),
      "CREATE TABLE private_canary (id integer);",
    );
    await writeFile(
      join(root, "001_init.down.sql"),
      "DROP TABLE private_canary;",
    );
    await writeFile(
      join(root, "002_change.up.sql"),
      "ALTER TABLE private_canary ADD COLUMN label text;",
    );
    const entries = [
      {
        id: "1",
        up: "001_init.up.sql",
        down: "001_init.down.sql",
        dependsOn: [],
        nativeCombined: false,
      },
      {
        id: "2",
        up: "002_change.up.sql",
        down: null,
        dependsOn: ["1"],
        nativeCombined: false,
      },
    ];
    await writeFile(
      join(root, "phases.json"),
      JSON.stringify({
        schemaVersion: 1,
        kind: "framework-phase-selection",
        framework: "go-migrate",
        engine: "postgresql",
        version: "16.16",
        entries,
      }),
    );
    const report = await reviewFrameworkPhases(root, "phases.json");
    assert.ok(
      report.dependencyAssessment.edges.some(
        (e) =>
          e.origin === "sql" &&
          e.from === 2 &&
          e.to === 1 &&
          e.kind === "resolved",
      ),
    );
    assert.ok(
      report.dependencyAssessment.edges.some(
        (e) => e.origin === "declared" && e.from === 2 && e.to === 1,
      ),
    );
    assert.ok(report.rollbackDependencyAssessment.unknownOrdinals.includes(2));
    assert.equal(report.rollbackDependencyAssessment.baseline, "unknown");
    assert.equal(report.rollbackDependencyAssessment.executable, false);
    assert.equal(report.rollbackVerified, false);
    assert.doesNotMatch(JSON.stringify(report), /private_canary/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("SQL Server phase workbench supports seven explicit frameworks and exact bound publication", async () => {
  const { previewFrameworkPhaseSelection, publishFrameworkPhaseSelection } =
    await import("../dist/packages/adapters/src/framework-phase-review.js");
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-tsql-phases-")),
  );
  try {
    for (const [framework, id, up, down, combined] of [
      ["flyway", "1", "V1__init.sql", "U1__init.sql", false],
      ["liquibase", "owner.1", "liquibase-up.sql", "liquibase-down.sql", false],
      [
        "prisma",
        "20261204000000",
        "20261204000000_init/migration.sql",
        null,
        false,
      ],
      [
        "typeorm",
        "Init1760000000000",
        "typeorm-up.sql",
        "typeorm-down.sql",
        false,
      ],
      ["alembic", "a1234", "alembic-up.sql", "alembic-down.sql", false],
      ["go-migrate", "1", "001_init.up.sql", "001_init.down.sql", false],
      ["goose", "1", "001_init.sql", null, true],
    ]) {
      await mkdir(dirname(join(root, up)), { recursive: true });
      const create = "CREATE TABLE dbo.private_canary(id INT);",
        drop = "DROP TABLE dbo.private_canary;";
      await writeFile(
        join(root, up),
        combined
          ? "-- +goose Up\n" + create + "\n-- +goose Down\n" + drop + "\n"
          : "BEGIN TRAN;\nGO\n" + create + "\nGO\nCOMMIT;",
      );
      if (down) await writeFile(join(root, down), drop);
      const config = {
        schemaVersion: 1,
        kind: "framework-phase-selection",
        framework,
        engine: "sqlserver",
        version: "16.0.1000.6",
        entries: [{ id, up, down, dependsOn: [], nativeCombined: combined }],
      };
      await writeFile(join(root, "draft.json"), JSON.stringify(config));
      const report = await reviewFrameworkPhases(root, "draft.json");
      assert.equal(report.profile.family, "sqlserver");
      assert.equal(
        report.migrations[0].rollback,
        down || combined ? "declared" : "unknown",
      );
      assert.equal(report.rollbackVerified, false);
      assert.equal(report.executable, false);
      if (!combined)
        assert.equal(
          report.migrations[0].upReview.transactions.groups[0].outcome,
          "declared-commit",
        );
      for (const locale of ["en", "es-AR", "pt-BR"])
        assert.ok(
          projectProductResult(locale, "frameworkPhases", report).tables.some(
            (t) => t.sourceLinked,
          ),
        );
      assert.doesNotMatch(JSON.stringify(report), /private_canary/);
      const preview = await previewFrameworkPhaseSelection(root, "draft.json");
      assert.equal(
        (
          await publishFrameworkPhaseSelection(
            root,
            "draft.json",
            preview.approvalSha256,
          )
        ).created,
        true,
      );
      assert.equal(
        (await reviewFrameworkPhases(root, "framework-phases.json"))
          .sourceBound,
        true,
      );
      await rm(join(root, "framework-phases.json"));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("explicit framework publication retains the original pre-dialog workspace binding", async () => {
  const { rename, readdir } = await import("node:fs/promises");
  const { rootGuard } = await import(
    "../dist/packages/adapters/src/runtime-journal-store.js"
  );
  const { previewFrameworkPhaseSelection, publishFrameworkPhaseSelection } =
    await import("../dist/packages/adapters/src/framework-phase-review.js");
  const parent = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-phase-dialog-")),
  );
  const root = join(parent, "workspace");
  const draft = {
    schemaVersion: 1,
    kind: "framework-phase-selection",
    framework: "alembic",
    engine: "postgresql",
    version: "16.16",
    entries: [
      {
        id: "a1",
        up: "up.sql",
        down: null,
        dependsOn: [],
        nativeCombined: false,
      },
    ],
  };
  const populate = async () => {
    await mkdir(root);
    await writeFile(join(root, "draft.json"), JSON.stringify(draft));
    await writeFile(join(root, "up.sql"), "SELECT 1;");
  };
  try {
    await populate();
    const binding = await rootGuard(root);
    await rename(root, join(parent, "original"));
    await populate();
    const replacement = await previewFrameworkPhaseSelection(
      root,
      "draft.json",
    );
    await assert.rejects(
      reviewFrameworkPhases(root, "draft.json", undefined, undefined, binding),
    );
    await assert.rejects(
      publishFrameworkPhaseSelection(
        root,
        "draft.json",
        replacement.approvalSha256,
        () => true,
        binding,
      ),
    );
    assert.deepEqual((await readdir(root)).sort(), ["draft.json", "up.sql"]);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("phase workbench presents native current-state ledger across SQL engines and locales", async () => {
  const { projectProductResult } = await import(
    "../dist/packages/ui/src/product-result.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-phase-native-ledger-")),
  );
  try {
    await writeFile(join(root, "001_init.up.sql"), "SELECT 1;");
    for (const [engine, version] of [
      ["postgresql", "16.16"],
      ["sqlserver", "16.0.1000.6"],
    ]) {
      await writeFile(
        join(root, "phases.json"),
        JSON.stringify({
          schemaVersion: 1,
          kind: "framework-phase-selection",
          framework: "go-migrate",
          engine,
          version,
          entries: [
            {
              id: "1",
              up: "001_init.up.sql",
              down: null,
              dependsOn: [],
              nativeCombined: false,
            },
          ],
        }),
      );
      await writeFile(
        join(root, "ledger.json"),
        JSON.stringify({
          schemaVersion: 1,
          engine,
          version,
          ledger: {
            schemaVersion: 1,
            kind: "native-state-projection",
            framework: "go-migrate",
            state: { version: "1", dirty: true },
          },
        }),
      );
      const result = await dispatch([
        "framework-phase-review",
        root,
        "phases.json",
        "ledger.json",
      ]);
      assert.equal(result.stderr, "");
      const report = JSON.parse(result.stdout);
      assert.equal(report.ledger.dirty, true);
      for (const locale of ["en", "es-AR", "pt-BR"]) {
        const view = projectProductResult(locale, "frameworkPhases", report);
        assert.ok(
          view.metrics.some(
            (row) =>
              row[0].includes(locale === "en" ? "Dirty" : "inconsistente") &&
              row[1] === true,
          ),
        );
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
