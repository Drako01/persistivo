import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  collectRequest,
  runWorkflow,
} from "../dist/packages/extension/src/workflows.js";
import {
  operationActions,
  parseAction,
} from "../dist/packages/ui/src/actions.js";
import { assertOperationCoverage } from "../dist/packages/ui/src/operation-groups.js";
import { messages } from "../dist/packages/ui/src/i18n.js";
import { render } from "../dist/packages/ui/src/panel.js";
const nonce = "a".repeat(32),
  actions = [
    "policyReview",
    "boundStatementReview",
    "statementCompare",
    "qualificationHistory",
    "suiteReview",
    "releasePrepare",
    "releaseReview",
    "projectPortfolio",
  ];
for (const locale of ["en", "es-AR", "pt-BR"])
  test(
    "qualification controls are localized and workspace-trust blocked " +
      locale,
    () => {
      assertOperationCoverage();
      const html = render(locale, { kind: "blocked" }, nonce);
      for (const a of actions) {
        assert.ok(operationActions.includes(a));
        assert.ok(messages(locale)[a]);
        assert.match(html, new RegExp('disabled data-action="' + a + '"'));
        assert.equal(parseAction({ action: a, nonce }, nonce), a);
        assert.equal(
          parseAction({ action: a, nonce, sql: "CANARY" }, nonce),
          undefined,
        );
      }
    },
  );
test("all new prompts are host-mediated and invalid sessions cancel", async () => {
  const ask = async (k, v) =>
    ["runtimeRunId", "runtimeBeforeId", "runtimeAfterId"].includes(k)
      ? nonce
      : v;
  assert.deepEqual(await collectRequest("policyReview", ask, () => true), {
    action: "policyReview",
    config: "persistivo.json",
    file: "risk-waivers.json",
  });
  assert.deepEqual(
    await collectRequest("boundStatementReview", ask, () => true),
    { action: "boundStatementReview", runId: nonce },
  );
  assert.deepEqual(await collectRequest("statementCompare", ask, () => true), {
    action: "statementCompare",
    before: nonce,
    after: nonce,
  });
  assert.deepEqual(
    await collectRequest("qualificationHistory", ask, () => true),
    { action: "qualificationHistory" },
  );
  assert.deepEqual(await collectRequest("suiteReview", ask, () => true), {
    action: "suiteReview",
    file: "suite.json",
  });
  assert.deepEqual(await collectRequest("releasePrepare", ask, () => true), {
    action: "releasePrepare",
    file: "release-selection.json",
  });
  assert.deepEqual(await collectRequest("releaseReview", ask, () => true), {
    action: "releaseReview",
    file: "release-dossier.json",
  });
  assert.deepEqual(await collectRequest("projectPortfolio", ask, () => true), {
    action: "projectPortfolio",
    file: "project-index.json",
  });
  for (const a of actions)
    assert.equal(await collectRequest(a, ask, () => false), undefined);
});
test("release preparation and review use exact redacted metadata and no publication action", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-workbench-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    await writeFile(
      join(root, "migrations", "1_a.sql"),
      "CREATE TABLE private_canary (id integer);",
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
    await writeFile(
      join(root, "release-selection.json"),
      JSON.stringify({
        schemaVersion: 1,
        kind: "release-selection",
        project: "persistivo.json",
        policy: null,
        draft: null,
        suite: null,
        statementRunId: null,
      }),
    );
    const state = await runWorkflow(root, {
      action: "releasePrepare",
      file: "release-selection.json",
    });
    for (const locale of ["en", "es-AR", "pt-BR"]) {
      const html = render(locale, state, nonce);
      assert.ok(html.includes(messages(locale).releaseNotice));
      assert.doesNotMatch(
        html,
        /private_canary|data-action="publish"|data-action="apply"/,
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("all PostgreSQL controls have localized guarded host dispatch", async () => {
  const { postgresActions, isPostgresAction } = await import(
    "../dist/packages/ui/src/actions.js"
  );
  assert.equal(postgresActions.length, 9);
  assertOperationCoverage();
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const blocked = render(locale, { kind: "blocked" }, nonce);
    for (const a of postgresActions) {
      assert.ok(isPostgresAction(a));
      assert.ok(messages(locale)[a]);
      assert.match(blocked, new RegExp('disabled data-action="' + a + '"'));
      assert.equal(
        parseAction({ action: a, nonce, sql: "CANARY" }, nonce),
        undefined,
      );
      assert.equal(
        await collectRequest(
          a,
          () => {
            throw Error("unexpected prompt");
          },
          () => true,
        ),
        undefined,
      );
    }
  }
});
