import assert from "node:assert/strict";
import { test } from "node:test";
import {
  readFile,
  realpath,
  mkdtemp,
  writeFile,
  mkdir,
  rm,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createOfflinePlan } from "../dist/packages/adapters/src/rehearsal-analysis.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import {
  collectRequest,
  runWorkflow,
} from "../dist/packages/extension/src/workflows.js";
import { render } from "../dist/packages/ui/src/panel.js";
const raw = await readFile(
  new URL("../fixtures/rehearsal-draft.json", import.meta.url),
  "utf8",
);
const fixture = await realpath("fixtures");
test("offline draft deterministic, redacted, blocked and exact-input bound", async () => {
  const a = await createOfflinePlan(
      fixture,
      "persistivo.json",
      "rehearsal-draft.json",
    ),
    b = await createOfflinePlan(
      fixture,
      "persistivo.json",
      "rehearsal-draft.json",
    );
  assert.deepEqual(a, b);
  assert.match(a.planSha256, /^[a-f0-9]{64}$/);
  assert.equal(a.plan.verdict, "BLOCKED");
  assert.equal(a.plan.executable, false);
  assert.equal(a.plan.targetKind, "none");
  assert.equal(a.plan.executionStatus, "NOT_RUN");
  assert.ok(a.plan.blockers.includes("ISOLATION_UNVERIFIED"));
  assert.ok(a.plan.blockers.includes("ENGINE_VERSION_MISMATCH"));
  assert.doesNotMatch(JSON.stringify(a), /\.sql|relativePath|SECRET_CANARY/);
});
test("plan digest changes after source, config or fixture mutation", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-plan-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    const config = {
      schemaVersion: 1,
      engine: "postgresql",
      version: "16.4",
      directory: "migrations",
      mode: "offline",
    };
    await writeFile(join(root, "persistivo.json"), JSON.stringify(config));
    await writeFile(join(root, "rehearsal-draft.json"), raw);
    const path = join(root, "migrations", "001_init.sql");
    await writeFile(path, "CREATE TABLE t (id int);");
    const plan = () =>
      createOfflinePlan(root, "persistivo.json", "rehearsal-draft.json");
    const a = await plan();
    assert.ok(!a.plan.blockers.includes("ENGINE_VERSION_MISMATCH"));
    await writeFile(path, "DROP TABLE t;");
    const b = await plan();
    assert.notEqual(a.planSha256, b.planSha256);
    assert.ok(b.plan.blockers.includes("CRITICAL_STATIC_RISK"));
    const changed = JSON.parse(raw);
    changed.fixture.seed++;
    await writeFile(
      join(root, "rehearsal-draft.json"),
      JSON.stringify(changed),
    );
    const c = await plan();
    assert.notEqual(b.planSha256, c.planSha256);
    assert.notEqual(b.plan.fixtureSha256, c.plan.fixtureSha256);
    await writeFile(
      join(root, "persistivo.json"),
      JSON.stringify(config) + "\n",
    );
    assert.notEqual(c.planSha256, (await plan()).planSha256);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("CLI and central editor plan remain blocked", async () => {
  const result = await dispatch([
    "plan",
    fixture,
    "persistivo.json",
    "rehearsal-draft.json",
  ]);
  assert.equal(result.code, 4);
  assert.equal(JSON.parse(result.stdout).plan.executable, false);
  assert.equal((await dispatch(["plan", fixture, "persistivo.json"])).code, 2);
  assert.equal(
    (await dispatch(["rehearse", fixture, "persistivo.json"])).code,
    2,
  );
  const req = await collectRequest(
    "plan",
    async (key, value) => value,
    () => true,
  );
  assert.deepEqual(req, {
    action: "plan",
    config: "persistivo.json",
    draft: "rehearsal-draft.json",
  });
  const state = await runWorkflow(fixture, req);
  for (const lang of ["en", "es-AR", "pt-BR"]) {
    const html = render(lang, state, "a".repeat(32));
    assert.match(html, /data-action="plan"/);
    assert.doesNotMatch(html, /data-action="rehearse"|\.sql/);
  }
});
