import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { rehearseRelational } from "../dist/packages/adapters/src/relational-service.js";
import {
  readRelationalEvidence,
  compareRelationalEvidence,
  formatRelationalEvidence,
  relationalGate,
  relationalHistory,
} from "../dist/packages/adapters/src/relational-evidence.js";
import { recoverRelationalOwnership } from "../dist/packages/adapters/src/relational-ownership.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  writeFile,
  rm,
  readdir,
  realpath,
  unlink,
  readFile,
} from "node:fs/promises";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { rehearseSqlite } from "../dist/packages/adapters/src/sqlite-runtime.js";
import { reviewRelationalJournal } from "../dist/packages/adapters/src/relational-journal.js";
const db = new DatabaseSync(":memory:");
const version = db.prepare("SELECT sqlite_version() AS version").get().version;
db.close();
const field = (name, type = "integer", nullable = false, primary = false) => ({
  name,
  type,
  nullable,
  primary,
});
function plan() {
  const add = {
    kind: "add-column",
    table: "orders",
    column: field("currency", "text", true),
  };
  const fill = {
    kind: "backfill-null",
    table: "orders",
    column: "currency",
    value: "ARS",
  };
  return {
    schemaVersion: 1,
    engine: "sqlite",
    version,
    setup: [
      {
        kind: "create-table",
        table: "orders",
        columns: [field("id", "integer", false, true), field("amount")],
      },
      {
        kind: "insert",
        table: "orders",
        columns: ["id", "amount"],
        values: [1, 10],
      },
    ],
    up: [add, fill],
    down: [{ kind: "drop-column", table: "orders", column: "currency" }],
    forward: [add, fill],
    beforeChecks: [
      { id: "rows", kind: "count", table: "orders", expected: 1 },
      {
        id: "sum",
        kind: "sum",
        table: "orders",
        column: "amount",
        expected: 10,
      },
    ],
    afterChecks: [
      { id: "rows", kind: "count", table: "orders", expected: 1 },
      {
        id: "nulls",
        kind: "null-count",
        table: "orders",
        column: "currency",
        expected: 0,
      },
      {
        id: "sum",
        kind: "sum",
        table: "orders",
        column: "amount",
        expected: 10,
      },
    ],
  };
}
async function root() {
  return mkdtemp(join(await realpath(tmpdir()), "persistivo-sqlite-runtime-"));
}
test("real SQLite rehearses up/down/forward, independently restores, journals and cleans owned resources", async () => {
  const dir = await root();
  try {
    await writeFile(join(dir, "plan.json"), JSON.stringify(plan()));
    await writeFile(join(dir, "unrelated.txt"), "keep");
    const approvals = [];
    const report = await rehearseSqlite(dir, "plan.json", async (r) => {
      approvals.push(r);
      return true;
    });
    assert.equal(report.result, "PASS", JSON.stringify(report));
    assert.equal(report.backupVerified, true);
    assert.equal(report.cleanup, "CLEANED");
    assert.equal(report.journalPersisted, true);
    assert.deepEqual(
      approvals.map((r) => r.phase),
      ["provision", "execute"],
    );
    assert.deepEqual(
      report.stages.map((s) => s.stage),
      ["setup", "up", "down", "forward"],
    );
    assert.equal(
      report.stages[0].snapshot.schemaSha256,
      report.stages[2].snapshot.schemaSha256,
    );
    assert.equal(
      report.stages[1].snapshot.dataSha256,
      report.stages[3].snapshot.dataSha256,
    );
    const review = await reviewRelationalJournal(dir, report.runId);
    assert.equal(review.terminal, true);
    assert.equal(review.pending, false);
    assert.equal(review.resumeAllowed, false);
    assert.equal(review.release, "INCONCLUSIVE");
    assert.ok((await readdir(dir)).includes("unrelated.txt"));
    assert.ok(
      !(await readdir(dir)).some((n) => n.startsWith(".persistivo-sqlite-")),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("real SQLite rolls back DDL and DML after an invariant fails", async () => {
  const dir = await root();
  try {
    const p = plan();
    p.afterChecks[0].expected = 2;
    await writeFile(join(dir, "plan.json"), JSON.stringify(p));
    const report = await rehearseSqlite(dir, "plan.json", async () => true);
    assert.equal(report.result, "FAIL", JSON.stringify(report));
    assert.equal(report.stages[1].rollbackVerified, true);
    assert.equal(report.stages.length, 2);
    assert.equal(report.backupVerified, false);
    assert.equal(report.cleanup, "CLEANED");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("source change after approval blocks mutation, rejected approval never provisions", async () => {
  const dir = await root();
  try {
    const file = join(dir, "plan.json");
    await writeFile(file, JSON.stringify(plan()));
    const denied = await rehearseSqlite(dir, "plan.json", async () => false);
    assert.equal(denied.result, "BLOCKED");
    assert.equal(denied.cleanup, "NOT_REQUIRED");
    const changed = await rehearseSqlite(dir, "plan.json", async () => {
      await writeFile(file, JSON.stringify(plan()) + " ");
      return true;
    });
    assert.equal(changed.result, "BLOCKED");
    assert.equal(changed.stages.length, 0);
    assert.ok(
      !(await readdir(dir)).some((n) => n.startsWith(".persistivo-sqlite-")),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("real SQLite WAL checkpoints and independent restore", async () => {
  const dir = await root();
  try {
    const p = plan();
    p.journalMode = "wal";
    await writeFile(join(dir, "plan.json"), JSON.stringify(p));
    const report = await rehearseSqlite(dir, "plan.json", async () => true);
    assert.equal(report.result, "PASS", JSON.stringify(report));
    assert.equal(report.backupVerified, true);
    assert.equal(report.cleanup, "CLEANED");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test(
  "abrupt SQLite termination requires matching host receipt and explicit cleanup",
  { skip: process.platform === "win32" },
  async () => {
    const dir = await root();
    let id;
    try {
      const path = join(dir, "plan.json"),
        data = JSON.stringify(plan());
      await writeFile(path, data);
      const module = new URL(
        "../dist/packages/adapters/src/sqlite-runtime.js",
        import.meta.url,
      ).href;
      const child = promisify(execFile);
      await assert.rejects(
        child(process.execPath, [
          "--input-type=module",
          "-e",
          "import {rehearseSqlite} from " +
            JSON.stringify(module) +
            "; await rehearseSqlite(process.argv[1],'plan.json',async r=>{if(r.phase==='execute')process.exit(77);return true;});",
          dir,
        ]),
        (e) => e.code === 77,
      );
      const files = await readdir(dir),
        first = files.find((n) =>
          /^relational-[a-f0-9]{32}-001\.json$/.test(n),
        );
      assert.ok(first);
      id = first.split("-")[1];
      const journal = await reviewRelationalJournal(dir, id);
      assert.equal(journal.terminal, false);
      const owned = files.find((n) => n.startsWith(".persistivo-sqlite-"));
      assert.ok(owned);
      const opts = {
        root: dir,
        file: "plan.json",
        runId: id,
        current: () => true,
        signal: new AbortController().signal,
        approve: async () => true,
      };
      await writeFile(path, data + " ");
      await assert.rejects(
        recoverRelationalOwnership(opts),
        /OWNERSHIP_RECOVERY_BLOCKED/,
      );
      await writeFile(path, data);
      const unrelated = join(dir, owned, "foreign.txt");
      await writeFile(unrelated, "keep");
      await assert.rejects(
        recoverRelationalOwnership(opts),
        /OWNERSHIP_UNVERIFIED_RESIDUAL/,
      );
      assert.equal(await readFile(unrelated, "utf8"), "keep");
      await unlink(unrelated);
      await assert.rejects(
        recoverRelationalOwnership({ ...opts, approve: async () => false }),
        /OWNERSHIP_RECOVERY_DENIED/,
      );
      const result = await recoverRelationalOwnership(opts);
      assert.equal(result.removed, 2);
      assert.equal(result.resumeAuthorized, false);
      assert.ok(!(await readdir(dir)).includes(owned));
    } finally {
      if (id)
        await unlink(
          join(
            homedir(),
            ".persistivo-ownership",
            "relational-" + id + ".json",
          ),
        ).catch(() => {});
      await rm(dir, { recursive: true, force: true });
    }
  },
);

test("real SQLite rebuild preserves rows, uniqueness and foreign keys; down and forward verified", async () => {
  const dir = await root();
  try {
    const p = plan();
    const make = (table, columns) => ({ kind: "create-table", table, columns });
    const copy = (table, sourceTable, columns) => ({
      kind: "copy-columns",
      table,
      sourceTable,
      columns,
      sourceColumns: columns,
    });
    const drop = (table) => ({ kind: "drop-table", table });
    const rename = (table, to) => ({ kind: "rename-table", table, to });
    const original = [field("id", "integer", false, true), field("amount")];
    const expanded = [
      ...original,
      { ...field("currency", "text", false), defaultValue: "ARS" },
    ];
    const rebuild = (cols) => [
      make("orders_tmp", cols),
      copy("orders_tmp", "orders", ["id", "amount"]),
      drop("orders"),
      rename("orders_tmp", "orders"),
    ];
    p.up = rebuild(expanded);
    p.down = rebuild(original);
    p.forward = rebuild(expanded);
    p.afterChecks.push(
      {
        id: "unique_ids",
        kind: "duplicate-count",
        table: "orders",
        column: "id",
        expected: 0,
      },
      {
        id: "valid_range",
        kind: "out-of-range",
        table: "orders",
        column: "amount",
        min: 0,
        max: 100,
        expected: 0,
      },
    );
    await writeFile(join(dir, "plan.json"), JSON.stringify(p));
    const report = await rehearseSqlite(dir, "plan.json", async () => true);
    assert.equal(report.result, "PASS", JSON.stringify(report));
    assert.equal(report.backupVerified, true);
    assert.equal(
      report.stages[0].snapshot.dataSha256,
      report.stages[2].snapshot.dataSha256,
    );
    assert.equal(
      report.stages[1].snapshot.schemaSha256,
      report.stages[3].snapshot.schemaSha256,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("real SQLite evidence persists, compares only matching plans, rejects manipulation and keeps release closed", async () => {
  const dir = await root();
  try {
    const path = join(dir, "plan.json"),
      p = plan();
    await writeFile(path, JSON.stringify(p));
    const a = await rehearseRelational(
        dir,
        "plan.json",
        undefined,
        async () => true,
      ),
      b = await rehearseRelational(
        dir,
        "plan.json",
        undefined,
        async () => true,
      );
    assert.equal(a.result, "PASS");
    assert.equal(b.result, "PASS");
    const evidence = await readRelationalEvidence(dir, a.runId);
    assert.equal(evidence.evidence.stages[1].checks[0].result, "PASS");
    assert.equal(evidence.release, "INCONCLUSIVE");
    assert.match(
      formatRelationalEvidence(evidence, "markdown"),
      /INCONCLUSIVE/,
    );
    assert.match(formatRelationalEvidence(evidence, "junit"), /skipped="1"/);
    const cmp = await compareRelationalEvidence(dir, a.runId, b.runId);
    assert.equal(cmp.compatible, true);
    assert.equal(cmp.complete, true);
    assert.ok(cmp.stages.every((s) => s.schemaEqual && s.dataEqual));
    p.afterChecks[0].expected = 2;
    await writeFile(path, JSON.stringify(p));
    const c = await rehearseRelational(
      dir,
      "plan.json",
      undefined,
      async () => true,
    );
    assert.equal(c.result, "FAIL");
    assert.equal((await relationalGate(dir, c.runId)).result, "FAIL");
    assert.equal(
      (await compareRelationalEvidence(dir, a.runId, c.runId)).compatible,
      false,
    );
    assert.equal((await relationalHistory(dir)).runs.length, 3);
    const file = join(dir, "relational-evidence-" + a.runId + ".json"),
      stored = JSON.parse(await readFile(file, "utf8"));
    await writeFile(
      file,
      JSON.stringify({ ...stored, chainSha256: "0".repeat(64) }),
    );
    await assert.rejects(
      readRelationalEvidence(dir, a.runId),
      /RELATIONAL_EVIDENCE_UNBOUND/,
    );
    await writeFile(
      file,
      JSON.stringify({
        ...stored,
        stages: stored.stages.map((s, i) =>
          i === 0
            ? {
                ...s,
                checks: s.checks.map((x) => ({ ...x, actual: x.expected + 1 })),
              }
            : s,
        ),
      }),
    );
    await assert.rejects(
      readRelationalEvidence(dir, a.runId),
      /RELATIONAL_EVIDENCE_CHECK/,
    );
    const records = (await readdir(dir))
      .filter((n) => n.startsWith("relational-" + b.runId + "-"))
      .sort();
    await writeFile(
      join(dir, records[1]),
      JSON.stringify({
        ...JSON.parse(await readFile(join(dir, records[1]), "utf8")),
        previousSha256: "0".repeat(64),
      }),
    );
    await assert.rejects(
      readRelationalEvidence(dir, b.runId),
      /RELATIONAL_JOURNAL_CHAIN/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("real SQLite cancels after approval and does not replay; native concurrent lock is bounded", async () => {
  const dir = await root();
  try {
    await writeFile(join(dir, "plan.json"), JSON.stringify(plan()));
    const controller = new AbortController();
    const cancelled = await rehearseSqlite(
      dir,
      "plan.json",
      async (r) => {
        if (r.phase === "execute") controller.abort();
        return true;
      },
      controller.signal,
    );
    assert.notEqual(cancelled.result, "PASS");
    assert.equal(cancelled.cleanup, "CLEANED");
    assert.equal(cancelled.stages.length, 0);
    const path = join(dir, "lock-test.db"),
      one = new DatabaseSync(path),
      two = new DatabaseSync(path);
    try {
      one.exec("CREATE TABLE test(id INTEGER PRIMARY KEY); BEGIN IMMEDIATE;");
      two.exec("PRAGMA busy_timeout=50;");
      const start = performance.now();
      assert.throws(() => two.exec("BEGIN IMMEDIATE;"), /locked|busy/i);
      assert.ok(performance.now() - start < 2000);
      one.exec("ROLLBACK;");
      two.exec("BEGIN IMMEDIATE; ROLLBACK;");
    } finally {
      one.close();
      two.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
