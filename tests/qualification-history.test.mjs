import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createRuntimeJournal } from "../dist/packages/adapters/src/runtime-journal-store.js";
import {
  createStatementJournal,
  readStatementJournal,
} from "../dist/packages/adapters/src/statement-store.js";
import { createTypedExecutionJournal } from "../dist/packages/adapters/src/typed-execution-store.js";
import { createIndependentJournal } from "../dist/packages/adapters/src/independent-journal-store.js";
import { qualificationHistory } from "../dist/packages/adapters/src/qualification-history.js";
import { statementProgram } from "../dist/packages/adapters/src/statement-program.js";
import {
  compareStatementRuns,
  statementJUnit,
  statementMarkdown,
} from "../dist/packages/core/src/statement-evidence.js";
import { typedProgramSha256 } from "../dist/packages/adapters/src/typed-migration-qualification.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const h = "a".repeat(64),
  at = "2026-12-01T00:00:00.000Z",
  p = statementProgram().specs[0];
const intent = {
  phase: "intent",
  ordinal: p.ordinal,
  statementSha256: p.sha256,
  result: null,
  sqlState: null,
  observationSha256: null,
};
async function root(fn) {
  const d = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-history-")),
  );
  try {
    await fn(d);
  } finally {
    await rm(d, { recursive: true, force: true });
  }
}
test("unified history distinguishes four journal families, interruption and corrupt binding-only artifacts", async () =>
  root(async (d) => {
    const r = await createRuntimeJournal(d);
    await r.append({
      phase: "preflight",
      at,
      configSha256: h,
      planSha256: null,
      executionSha256: null,
      targetSha256: null,
      result: null,
      cleanup: null,
    });
    const t = await createTypedExecutionJournal(d, {
      programSha256: typedProgramSha256(),
      parentRunId: null,
      configSha256: null,
      targetSha256: null,
      executionSha256: null,
    });
    await t.append({
      phase: "setup-intent",
      ordinal: 0,
      statementSha256: h,
      beforeSha256: null,
      afterSha256: null,
      outcome: null,
      result: null,
    });
    const i = await createIndependentJournal(d);
    await i.append({
      phase: "preflight",
      at,
      configSha256: h,
      planSha256: null,
      executionSha256: null,
      originSha256: null,
      destinationSha256: null,
      archiveSha256: null,
      originSnapshotSha256: null,
      destinationSnapshotSha256: null,
      result: null,
      originCleanup: null,
      destinationCleanup: null,
    });
    const s = await createStatementJournal(d);
    await s.append(intent);
    await writeFile(
      join(d, "statement-binding-" + "b".repeat(32) + ".json"),
      "{}",
    );
    const review = await qualificationHistory(d);
    assert.equal(review.counts.total, 5);
    assert.equal(review.counts.interrupted, 4);
    assert.equal(review.counts.corrupt, 1);
    assert.equal(review.executable, false);
    assert.deepEqual(
      new Set(review.runs.map((x) => x.family)),
      new Set(["runtime", "typed", "independent", "statement"]),
    );
    const cli = await dispatch(["qualification-history", d, "all"]);
    assert.equal(cli.code, 4);
    assert.deepEqual(JSON.parse(cli.stdout), review);
  }));
test("statement reports preserve incomplete status, comparisons and release error", async () =>
  root(async (d) => {
    const a = await createStatementJournal(d),
      b = await createStatementJournal(d);
    await a.append(intent);
    await b.append(intent);
    await b.append({ ...intent, phase: "observed", result: "OK" });
    const x = await readStatementJournal(d, a.runId),
      y = await readStatementJournal(d, b.runId);
    assert.equal(compareStatementRuns(x, y).delta.completed, 1);
    assert.equal(
      compareStatementRuns({ ...x, planSha256: "b".repeat(64) }, y).comparable,
      false,
    );
    assert.match(statementJUnit(x), /errors="1"/);
    assert.match(statementMarkdown(x), /INCONCLUSIVE/);
    assert.equal(
      (await dispatch(["statement-compare", d, a.runId, b.runId])).code,
      4,
    );
    assert.equal(
      (await dispatch(["statement-review", d, a.runId, "junit"])).code,
      4,
    );
  }));
