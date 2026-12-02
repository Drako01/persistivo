import assert from "node:assert/strict";
import { test } from "node:test";
import { realpath, mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import {
  consumers,
  parseEcosystemEvidence,
  compareExchange,
  exchangeMarkdown,
} from "../dist/packages/core/src/ecosystem-evidence.js";
import {
  buildExchange,
  importExchange,
  compareExchanges,
} from "../dist/packages/adapters/src/ecosystem-exchange.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import {
  collectRequest,
  runWorkflow,
} from "../dist/packages/extension/src/workflows.js";
import { render } from "../dist/packages/ui/src/panel.js";
import {
  assertOperationCoverage,
  operationGroups,
} from "../dist/packages/ui/src/operation-groups.js";
import {
  operationActions,
  parseAction,
} from "../dist/packages/ui/src/actions.js";
const root = await realpath("fixtures"),
  nonce = "a".repeat(32);
for (const consumer of consumers)
  test("export redacted envelope for " + consumer, async () => {
    const r = await buildExchange(root, "framework-flyway.json", consumer),
      e = r.evidence;
    assert.equal(e.consumer, consumer);
    assert.equal(e.metrics.files, 2);
    assert.equal(e.executable, false);
    assert.equal(e.executionStatus, "NOT_RUN");
    assert.equal(e.verdict, "INCONCLUSIVE");
    assert.deepEqual(parseEcosystemEvidence(e), e);
    assert.match(exchangeMarkdown(e), /no execution or release authority/);
    assert.doesNotMatch(
      JSON.stringify(e),
      /frameworks\/|synthetic|CREATE TABLE|initial\.sql/,
    );
  });
test("exchange rejects forged PASS, executable claims, unknown consumer and inconsistent counts", async () => {
  const { evidence: e } = await buildExchange(
    root,
    "framework-flyway.json",
    "contractivo",
  );
  for (const patch of [
    { verdict: "PASS" },
    { executionStatus: "PASS" },
    { executable: true },
    { consumer: "other" },
    { rawSql: "CANARY" },
    { metrics: { ...e.metrics, files: 0 } },
    { metrics: { ...e.metrics, unknownFiles: 3 } },
    { metrics: { ...e.metrics, cycles: 3 } },
    { metrics: { ...e.metrics, high: -1 } },
  ])
    assert.throws(() => parseEcosystemEvidence({ ...e, ...patch }));
});
test("explicit file import validates exact byte digest; comparisons require matching scope", async () => {
  const d = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-exchange-")),
  );
  try {
    const { evidence: a } = await buildExchange(
        root,
        "framework-flyway.json",
        "probato-pr",
      ),
      bytes = JSON.stringify(a),
      digest = createHash("sha256").update(bytes).digest("hex");
    await writeFile(join(d, "a.json"), bytes);
    await writeFile(
      join(d, "b.json"),
      JSON.stringify({ ...a, consumer: "contractivo" }),
    );
    assert.equal(
      (await importExchange(d, "a.json", digest)).digestMatched,
      true,
    );
    await assert.rejects(importExchange(d, "a.json", "f".repeat(64)));
    assert.equal(
      (await compareExchanges(d, "a.json", "b.json")).comparable,
      false,
    );
    assert.equal(compareExchange(a, a).comparable, true);
    assert.equal(
      (await dispatch(["exchange-import", d, "a.json", digest])).code,
      4,
    );
    assert.equal(
      (await dispatch(["exchange-compare", d, "a.json", "b.json"])).code,
      4,
    );
    const req = await collectRequest(
        "exchangeReview",
        async () => "a.json",
        () => true,
      ),
      state = await runWorkflow(d, req);
    for (const locale of ["en", "es-AR", "pt-BR"])
      assert.match(
        render(locale, state, nonce),
        /data-action="exchangeReview"/,
      );
  } finally {
    await rm(d, { recursive: true, force: true });
  }
});
test("framework CLI and grouped Control Center preserve all actions and trusted prompts", async () => {
  assertOperationCoverage();
  assert.deepEqual(
    operationGroups.map((g) => g.label),
    [
      "groupMigrations",
      "groupSchema",
      "groupRehearsal",
      "groupEvidence",
      "groupRelease",
    ],
  );
  assert.equal(
    operationGroups.flatMap((g) => g.actions).length,
    operationActions.length - 1,
  );
  for (const action of ["frameworkAnalyze", "frameworkLedger"]) {
    const req = await collectRequest(
        action,
        async (k, v) => v,
        () => true,
      ),
      state = await runWorkflow(root, req);
    for (const locale of ["en", "es-AR", "pt-BR"]) {
      const html = render(locale, state, nonce);
      assert.equal(
        (html.match(/class="operation-group"/g) || []).length,
        operationGroups.length,
      );
      for (const a of operationActions)
        assert.equal(
          (html.match(new RegExp('data-action="' + a + '"', "g")) || []).length,
          1,
        );
      assert.doesNotMatch(
        html,
        /frameworks\/|data-action="execute"|data-action="apply"/,
      );
    }
    assert.equal(
      await collectRequest(
        action,
        async (k, v) => v,
        () => false,
      ),
      undefined,
    );
  }
  assert.equal(
    parseAction(
      { action: "frameworkAnalyze", nonce, path: "../escape" },
      nonce,
    ),
    undefined,
  );
  assert.equal(
    (await dispatch(["framework-analyze", root, "framework-flyway.json"])).code,
    4,
  );
  assert.equal(
    (
      await dispatch([
        "framework-ledger",
        root,
        "framework-flyway.json",
        "framework-ledger.json",
      ])
    ).code,
    4,
  );
  assert.equal(
    (
      await dispatch([
        "exchange-export",
        root,
        "framework-flyway.json",
        "probato-pr",
      ])
    ).code,
    4,
  );
  assert.equal(
    (await dispatch(["framework-ledger", root, "framework-flyway.json"])).code,
    2,
  );
});
