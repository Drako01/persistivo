import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { sealM5Report } from "../dist/packages/core/src/m5-evidence.js";
import {
  previewM5Export,
  storeM5Export,
} from "../dist/packages/adapters/src/m5-export.js";
test("export preview exact digest, cancellation and immutable output", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m5-export-")),
  );
  try {
    const report = sealM5Report({
      schemaVersion: 2,
      kind: "persistivo-run-evidence",
      runId: "a".repeat(32),
      projectSha256: createHash("sha256").update(root).digest("hex"),
      engine: "sqlite",
      version: "3.49.1",
      configSha256: null,
      sourceSha256: null,
      fixtureSha256: null,
      planSha256: null,
      scopeSha256: null,
      policySha256: null,
      adapterVersion: "m5-v1",
      targetKind: "none",
      startedAt: null,
      finishedAt: null,
      journalSha256: null,
      executionStatus: "NOT_RUN",
      outcome: "INCONCLUSIVE",
      cleanup: "NOT_REQUIRED",
      recovery: "NOT_REQUIRED",
      assertions: [],
      findings: [],
      observations: [],
      omissions: [
        "CONFIG_UNKNOWN",
        "SOURCE_UNKNOWN",
        "FIXTURE_UNKNOWN",
        "PLAN_UNKNOWN",
        "SCOPE_UNKNOWN",
        "POLICY_UNKNOWN",
        "TIME_UNKNOWN",
        "JOURNAL_UNBOUND",
        "PARTIAL_RUN",
      ],
    });
    for (const format of ["markdown", "junit"]) {
      const p = await previewM5Export(root, report, format);
      await assert.rejects(
        storeM5Export(root, report, format, p.approvalSha256, () => false),
        /APPROVAL/,
      );
      await assert.rejects(readFile(join(root, p.filename)));
      await assert.rejects(
        storeM5Export(root, report, format, "0".repeat(64)),
        /APPROVAL/,
      );
      assert.equal(
        (await storeM5Export(root, report, format, p.approvalSha256)).saved,
        true,
      );
      const original = await readFile(join(root, p.filename));
      assert.equal(
        createHash("sha256").update(original).digest("hex"),
        p.outputSha256,
      );
      await assert.rejects(
        storeM5Export(root, report, format, p.approvalSha256),
      );
      assert.deepEqual(await readFile(join(root, p.filename)), original);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
