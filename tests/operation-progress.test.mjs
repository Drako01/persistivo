import test from "node:test";
import assert from "node:assert/strict";
import { progressCounter } from "../dist/packages/adapters/src/operation-progress.js";
import {
  parseRuntimeProgress,
  normalizePhase,
  parseProductControl,
  productControls,
  controlCopy,
} from "../dist/packages/ui/src/product-controls.js";
import { render } from "../dist/packages/ui/src/panel.js";
import { projectApproval } from "../dist/packages/ui/src/approval-review.js";
test("durable progress exposes only checkpoint and monotonically counted observations", () => {
  const events = [];
  const emit = progressCounter((e) => events.push(e));
  for (const checkpoint of [
    "preflight",
    "provision-approval",
    "execution-approval",
    "up:observed",
    "cleanup-start",
    "terminal",
  ])
    emit(checkpoint);
  assert.deepEqual(
    events.map((e) => e.records),
    [1, 2, 3, 4, 5, 6],
  );
  assert.deepEqual(
    events.map((e) => e.phase),
    ["preparing", "provision", "execute", "running", "cleanup", "cleanup"],
  );
  for (const e of events) assert.deepEqual(parseRuntimeProgress(e), e);
  assert.doesNotThrow(() =>
    progressCounter(() => {
      throw Error("UI disconnected");
    })("terminal"),
  );
  assert.equal(
    parseRuntimeProgress({ ...events[0], password: "CANARY" }),
    undefined,
  );
  assert.equal(
    parseRuntimeProgress({
      phase: "running",
      checkpoint: "<script>",
      records: 1,
    }),
    undefined,
  );
});
test("extra product controls use a closed nonce-bound bridge", () => {
  const nonce = "a".repeat(32);
  for (const action of productControls) {
    assert.equal(parseProductControl({ action, nonce }, nonce), action);
    assert.equal(
      parseProductControl({ action, nonce, path: "outside" }, nonce),
      undefined,
    );
    assert.equal(
      parseProductControl({ action, nonce: "b".repeat(32) }, nonce),
      undefined,
    );
  }
  assert.equal(
    parseProductControl({ action: "apply", nonce }, nonce),
    undefined,
  );
});
for (const locale of ["en", "es-AR", "pt-BR"])
  test(
    "real checkpoint count and cancellation notice in central panel " + locale,
    () => {
      const html = render(locale, { kind: "busy" }, "a".repeat(32), {
        phase: "running",
        observed: { phase: "running", checkpoint: "up:observed", records: 4 },
        cancelling: true,
      });
      assert.ok(html.includes(controlCopy[locale].checkpoints));
      assert.ok(html.includes(controlCopy[locale].residual));
      assert.ok(html.includes("up:observed"));
      assert.ok(html.includes('data-action="cancelOperation" disabled'));
    },
  );

test("independent restore approval remains a distinct localized operation phase", () => {
  const approval = projectApproval({
    phase: "execute",
    digest: "b".repeat(64),
    expiresAt: Date.now() + 60000,
    details: { operation: "independent-restore" },
  });
  assert.equal(approval.phase, "restore");
  assert.equal(normalizePhase(approval.phase), "restore");
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const html = render(locale, { kind: "busy" }, "a".repeat(32), {
      phase: approval.phase,
      pendingApproval: approval,
    });
    assert.ok(html.includes(controlCopy[locale].restore));
    assert.ok(html.includes(approval.digest));
  }
});
