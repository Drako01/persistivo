import test from "node:test";
import assert from "node:assert/strict";
import {
  historyTarget,
  parseHistoryMessage,
  historyCopy,
} from "../dist/packages/ui/src/history-controls.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
import { render } from "../dist/packages/ui/src/panel.js";
test("history rows dispatch only verified IDs from the current projection", () => {
  const id = "a".repeat(32),
    other = "b".repeat(32);
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const r = projectProductResult(locale, "relationalHistory", {
      runs: [
        {
          id,
          engine: "sqlite",
          terminal: true,
          evidence: true,
          residual: false,
          result: "OK",
        },
        {
          id: other,
          engine: "mysql",
          pending: true,
          evidence: false,
          residual: true,
        },
      ],
    });
    assert.deepEqual(historyTarget(r, 0, "journal"), {
      action: "relationalJournal",
      runId: id,
    });
    assert.deepEqual(historyTarget(r, 0, "evidence"), {
      action: "relationalEvidence",
      runId: id,
    });
    assert.equal(historyTarget(r, 1, "evidence"), undefined);
    const html = render(locale, { kind: "product", result: r }, "a".repeat(32));
    assert.ok(html.includes(historyCopy[locale].journal));
    assert.ok(html.includes('data-run-index="0" data-run-kind="evidence"'));
    const pg = projectProductResult(locale, "runtimeHistory", {
      runs: [
        {
          runId: id,
          status: "TERMINAL",
          evidence: true,
          claimedResult: "PASS",
        },
      ],
    });
    assert.deepEqual(historyTarget(pg, 0, "evidence"), {
      action: "runtimeEvidence",
      runId: id,
    });
  }
  const nonce = "a".repeat(32),
    message = { action: "reviewHistory", nonce, index: 0, kind: "journal" };
  assert.deepEqual(parseHistoryMessage(message, nonce), {
    index: 0,
    kind: "journal",
  });
  assert.equal(
    parseHistoryMessage({ ...message, runId: id }, nonce),
    undefined,
  );
  assert.equal(
    parseHistoryMessage({ ...message, index: 100 }, nonce),
    undefined,
  );
});
