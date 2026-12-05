import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspectSelectedProject } from "../dist/packages/adapters/src/selected-project.js";
import {
  projectRecommendation,
  projectCopy,
  environmentKind,
} from "../dist/packages/ui/src/project-context.js";
import { render } from "../dist/packages/ui/src/panel.js";
test("selected configuration resolves both compatible schemas and fails closed on conflicting inputs", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-selected-")),
  );
  try {
    assert.deepEqual(await inspectSelectedProject(root), { status: "missing" });
    const pg = {
      schemaVersion: 1,
      engine: "postgresql",
      version: "16.16",
      directory: "migrations",
      mode: "offline",
    };
    await writeFile(join(root, "persistivo.json"), JSON.stringify(pg));
    assert.equal((await inspectSelectedProject(root)).file, "persistivo.json");
    await writeFile(join(root, "persistivo-engine.json"), JSON.stringify(pg));
    const selected = await inspectSelectedProject(root);
    assert.equal(selected.file, "persistivo-engine.json");
    assert.equal(selected.candidate, true);
    for (const locale of ["en", "es-AR", "pt-BR"]) {
      const html = render(locale, { kind: "idle" }, "a".repeat(32), {
        project: "local",
        selection: selected,
      });
      assert.ok(html.includes(projectCopy[locale].analyze));
      assert.ok(html.includes("postgresql 16.16"));
      assert.ok(html.includes('data-action="analyzeSelected"'));
    }
    await writeFile(
      join(root, "persistivo-engine.json"),
      JSON.stringify({ ...pg, engine: "sqlite", version: "3.49.1" }),
    );
    assert.deepEqual(await inspectSelectedProject(root), {
      status: "conflict",
    });
    await writeFile(
      join(root, "persistivo-engine.json"),
      '{"password":"SECRET_CANARY"}',
    );
    assert.deepEqual(await inspectSelectedProject(root), { status: "invalid" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("recommendations never trigger execution, select source or remove resources", () => {
  assert.equal(projectRecommendation(undefined, undefined), "selectProject");
  assert.equal(
    projectRecommendation("local", { status: "missing" }),
    "onboarding",
  );
  assert.equal(
    projectRecommendation("local", { status: "invalid" }),
    "engineProject",
  );
  assert.equal(
    projectRecommendation("local", { status: "conflict" }),
    "engineProject",
  );
});

test("environment labels never conflate source and owned rehearsals", () => {
  assert.equal(environmentKind("sourceCapture"), "source");
  assert.equal(environmentKind("workspaceIndependent"), "owned");
  assert.equal(environmentKind("manageCredential"), "offline");
  assert.equal(projectRecommendation("local", undefined), "selectProject");
});

test("integrated v2 selection remains offline and conflicts with legacy runtime config", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "m2-selected-")));
  try {
    const base = {
      schemaVersion: 1,
      engine: "postgresql",
      version: "16.16",
      directory: "migrations",
      mode: "offline",
    };
    const config = {
      ...base,
      schemaVersion: 2,
      evidence: {
        ledger: "ledger.json",
        before: "before.json",
        after: "after.json",
      },
    };
    await writeFile(
      join(root, "persistivo-engine.json"),
      JSON.stringify(config),
    );
    assert.equal((await inspectSelectedProject(root)).status, "configured");
    await writeFile(join(root, "persistivo.json"), JSON.stringify(base));
    assert.deepEqual(await inspectSelectedProject(root), {
      status: "conflict",
    });
    await rm(join(root, "persistivo.json"));
    await writeFile(
      join(root, "persistivo-engine.json"),
      JSON.stringify({
        ...config,
        evidence: { ...config.evidence, after: "BEFORE.json" },
      }),
    );
    assert.deepEqual(await inspectSelectedProject(root), { status: "invalid" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("selected fixture plans have read-only CLI parity and conflict detection", async () => {
  const { dispatch } = await import("../dist/packages/cli/src/commands.js");
  const { syntheticDemo } = await import(
    "../dist/packages/core/src/synthetic-demo.js"
  );
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "selected-fixture-")),
  );
  try {
    for (const [engine, version, action] of [
      ["sqlite", "3.49.1", "relationalPlan"],
      ["mysql", "8.4.4", "relationalPlan"],
      ["mariadb", "11.4.5", "relationalPlan"],
      ["mongodb", "8.0.1", "mongoFixturePlan"],
      ["sqlserver", "16.0.1000.6", "sqlServerFixturePlan"],
    ]) {
      const entry = syntheticDemo(engine, version, "safe").entries[0];
      await writeFile(join(root, entry.path), entry.content);
      const selected = await inspectSelectedProject(root);
      assert.equal(selected.status, "configured");
      assert.equal(selected.engine, engine);
      assert.equal(selected.fixture, true);
      const result = await dispatch([
        "project-selected-review",
        root,
        selected.sha256,
      ]);
      assert.equal(result.code, 3, result.stderr);
      const report = JSON.parse(result.stdout);
      assert.equal(report.action, action);
      assert.equal(report.executable, false);
      await writeFile(join(root, entry.path), entry.content + "\n");
      assert.equal(
        (await dispatch(["project-selected-review", root, selected.sha256]))
          .code,
        4,
      );
      await writeFile(
        join(root, "persistivo.json"),
        JSON.stringify({
          schemaVersion: 1,
          engine: "postgresql",
          version: "16.16",
          directory: "migrations",
          mode: "offline",
        }),
      );
      assert.deepEqual(await inspectSelectedProject(root), {
        status: "conflict",
      });
      await rm(join(root, "persistivo.json"));
      await rm(join(root, entry.path));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
