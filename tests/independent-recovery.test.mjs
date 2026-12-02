import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mkdtemp,
  realpath,
  rm,
  readdir,
  readFile,
  writeFile,
  unlink,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { qualifyIndependentRecovery } from "../dist/packages/adapters/src/independent-recovery.js";
import {
  createIndependentJournal,
  readIndependentJournal,
} from "../dist/packages/adapters/src/independent-journal-store.js";
import {
  splitRecoveryBudget,
  distinctNamespaces,
  archiveMaxBytes,
} from "../dist/packages/core/src/independent-recovery-contract.js";
import {
  validateArchive,
  parseFixtureSnapshot,
} from "../dist/packages/adapters/src/independent-backup-program.js";
import { config, digest } from "./runtime-test-fixtures.mjs";
import {
  ids,
  archive,
  archiveSha256,
  snapshot,
  independentMock,
} from "./independent-runtime-fixtures.mjs";
async function withRoot(fn) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-independent-")),
  );
  try {
    await fn(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
async function execute(options = {}, sink = async () => {}) {
  const m = independentMock(options);
  return {
    ...m,
    report: await qualifyIndependentRecovery(
      m.run,
      config,
      digest,
      m.approve,
      m.guard,
      sink,
    ),
  };
}
const commands = (m, verb) => m.calls.filter((x) => x.args[1] === verb);
const exe = (m, name) =>
  m.calls.filter((x) => x.args[1] === "exec" && x.args.includes(name));
test("total budgets are split, odd rounding never exceeds totals and inadequate budgets block", () => {
  const c = splitRecoveryBudget(config);
  assert.equal(c.budgets.cpuMillis, 500);
  assert.equal(c.budgets.memoryMiB, 256);
  assert.equal(c.budgets.diskMiB, 512);
  const odd = splitRecoveryBudget({
    ...config,
    budgets: {
      ...config.budgets,
      cpuMillis: 1001,
      memoryMiB: 513,
      diskMiB: 1025,
    },
  });
  assert.equal(odd.budgets.cpuMillis, 500);
  assert.equal(odd.budgets.memoryMiB, 256);
  assert.equal(odd.budgets.diskMiB, 512);
  for (const [key, value] of [
    ["cpuMillis", 199],
    ["memoryMiB", 511],
    ["diskMiB", 255],
  ])
    assert.throws(() =>
      splitRecoveryBudget({
        ...config,
        budgets: { ...config.budgets, [key]: value },
      }),
    );
});
test("strict namespaces require distinct IDs for every expected namespace", () => {
  const a = ["net:[1]", "pid:[2]", "ipc:[3]", "mnt:[4]"],
    b = ["net:[5]", "pid:[6]", "ipc:[7]", "mnt:[8]"];
  assert.equal(distinctNamespaces(a, b), true);
  assert.equal(distinctNamespaces(a, a), false);
  assert.equal(distinctNamespaces(a, b.slice(1)), false);
  for (let i = 0; i < 4; i++) {
    const changed = [...b];
    changed[i] = a[i];
    assert.equal(distinctNamespaces(a, changed), false);
  }
  assert.equal(
    distinctNamespaces(a, ["junk", "pid:[6]", "ipc:[7]", "mnt:[8]"]),
    false,
  );
});
test("archive validation requires canonical bounded base64 and PostgreSQL custom header", () => {
  assert.equal(validateArchive(archive).sha256, archiveSha256);
  for (const v of [
    "",
    archive + "\n",
    "!!!=",
    Buffer.from("bad header").toString("base64"),
    Buffer.alloc(archiveMaxBytes + 1).toString("base64"),
  ])
    assert.throws(() => validateArchive(v));
});
test("snapshot requires exact rows, metadata, constraints and rejects duplicate keys", () => {
  const a = parseFixtureSnapshot(JSON.stringify(snapshot));
  assert.equal(a.rows, 4);
  assert.equal(a.columns, 3);
  assert.equal(a.constraints, 2);
  for (const patch of [
    { rows: [] },
    { columns: [] },
    { constraints: [] },
    { extra: "CANARY" },
  ])
    assert.throws(() =>
      parseFixtureSnapshot(JSON.stringify({ ...snapshot, ...patch })),
    );
  assert.throws(() =>
    parseFixtureSnapshot(
      JSON.stringify(snapshot).replace('"rows":', '"rows":[],"rows":'),
    ),
  );
});
test("full independent qualification approves two new targets, restores only destination and cleans exact IDs", async () =>
  withRoot(async (root) => {
    const j = await createIndependentJournal(root),
      m = await execute({}, j.append);
    assert.equal(m.report.result, "PASS");
    assert.equal(m.report.journalPersisted, true);
    assert.deepEqual(m.report.cleanup, {
      origin: "CLEANED",
      destination: "CLEANED",
    });
    assert.equal(commands(m, "create").length, 2);
    assert.equal(commands(m, "start").length, 2);
    assert.deepEqual(
      commands(m, "rm").map((x) => x.args.at(-1)),
      [ids.destination, ids.origin],
    );
    assert.deepEqual(
      m.reviews.map((x) => x.phase),
      ["provision", "execute"],
    );
    assert.equal(m.reviews[1].details.originId, ids.origin);
    assert.equal(m.reviews[1].details.destinationId, ids.destination);
    assert.equal(exe(m, "pg_dump")[0].args[2], ids.origin);
    assert.equal(exe(m, "pg_restore")[0].args[2], ids.destination);
    assert.equal(m.calls.filter((x) => x.hasInput).length, 1);
    assert.equal(m.calls.find((x) => x.hasInput).args[3], ids.destination);
    assert.equal(
      m.report.originSnapshot.sha256,
      m.report.destinationSnapshot.sha256,
    );
    assert.equal(m.report.verdict, "BLOCKED");
    const r = await readIndependentJournal(root, j.runId);
    assert.equal(r.claimedResult, "PASS");
    assert.equal(r.snapshotsMatch, true);
    assert.equal(r.originResidual, false);
    assert.equal(r.destinationResidual, false);
    assert.equal(r.resumeAuthorized, false);
    assert.equal(r.cleanupAuthorized, false);
    assert.equal(r.release, "INCONCLUSIVE");
    for (const file of await readdir(root)) {
      const bytes = await readFile(join(root, file), "utf8");
      assert.doesNotMatch(
        bytes,
        new RegExp(
          ids.origin +
            "|" +
            ids.destination +
            "|" +
            archive +
            "|CREATE TABLE|CANARY",
        ),
      );
    }
  }));
test("denying provisioning creates nothing, denying execution cleans stopped targets without SQL", async () => {
  const a = await execute({ deny: "provision" });
  assert.equal(commands(a, "create").length, 0);
  assert.equal(a.report.result, "BLOCKED");
  const b = await execute({ deny: "execute" });
  assert.equal(commands(b, "start").length, 0);
  assert.equal(commands(b, "rm").length, 2);
  assert.equal(exe(b, "psql").length, 0);
});
test("unknown second creation preserves destination uncertainty and cleans only known origin", async () =>
  withRoot(async (root) => {
    const j = await createIndependentJournal(root),
      m = await execute({ unknownCreate: "destination" }, j.append);
    assert.equal(m.report.cleanup.origin, "CLEANED");
    assert.equal(m.report.cleanup.destination, "UNKNOWN");
    assert.deepEqual(
      commands(m, "rm").map((x) => x.args.at(-1)),
      [ids.origin],
    );
    assert.equal(commands(m, "start").length, 0);
    const review = await readIndependentJournal(root, j.runId);
    assert.equal(review.originResidual, false);
    assert.equal(review.destinationResidual, true);
  }));
test("duplicate returned ID never starts or restores", async () => {
  const m = await execute({ sameTarget: true });
  assert.equal(commands(m, "start").length, 0);
  assert.equal(exe(m, "pg_restore").length, 0);
  assert.equal(m.report.cleanup.destination, "UNKNOWN");
});
test("owner substitution never deletes substituted container", async () => {
  const m = await execute({ wrongOwner: "destination" });
  assert.deepEqual(
    commands(m, "rm").map((x) => x.args.at(-1)),
    [ids.origin],
  );
  assert.equal(m.report.cleanup.destination, "UNKNOWN");
});
test("shared namespace or failed isolation blocks fixture and restore", async () => {
  for (const options of [
    { sharedNamespace: true },
    { badNetwork: "destination" },
  ]) {
    const m = await execute(options);
    assert.notEqual(m.report.result, "PASS");
    assert.equal(exe(m, "pg_dump").length, 0);
    assert.equal(exe(m, "pg_restore").length, 0);
  }
});
test("invalid archive or source digest mismatch never transfers or restores", async () => {
  for (const options of [{ badArchive: true }, { digestMismatch: "origin" }]) {
    const m = await execute(options);
    assert.equal(m.calls.filter((x) => x.hasInput).length, 0);
    assert.equal(exe(m, "pg_restore").length, 0);
  }
});
test("destination digest mismatch is FAIL and restore never runs", async () => {
  const m = await execute({ digestMismatch: "destination" });
  assert.equal(m.report.result, "FAIL");
  assert.equal(exe(m, "pg_restore").length, 0);
});
test("failed restore stays inconclusive; mismatched restored rows fail; no retries", async () => {
  const a = await execute({ restoreError: true });
  assert.equal(a.report.result, "INCONCLUSIVE");
  assert.equal(exe(a, "pg_restore").length, 1);
  const b = await execute({ badSnapshot: "destination" });
  assert.equal(b.report.result, "FAIL");
  assert.equal(exe(b, "pg_restore").length, 1);
});
test("cleanup failure blocks PASS even when snapshots match", async () => {
  const m = await execute({ cleanupError: "destination" });
  assert.equal(m.report.result, "BLOCKED");
  assert.equal(m.report.cleanup.destination, "UNKNOWN");
  assert.equal(m.report.cleanup.origin, "CLEANED");
});
test("journal failure before transfer stops restore and still cleans known targets", async () => {
  const m = await execute({}, async (c) => {
    if (c.phase === "write-archive") throw Error("disk failed");
  });
  assert.equal(m.report.journalPersisted, false);
  assert.equal(exe(m, "pg_restore").length, 0);
  assert.equal(m.calls.filter((x) => x.hasInput).length, 0);
  assert.equal(commands(m, "rm").length, 2);
});
test("journal hash tampering and missing predecessor are blocked", async () =>
  withRoot(async (root) => {
    const j = await createIndependentJournal(root);
    await execute({}, j.append);
    const names = (await readdir(root)).sort();
    const first = join(root, names[0]);
    const bytes = await readFile(first, "utf8");
    await writeFile(first, bytes + " ");
    await assert.rejects(readIndependentJournal(root, j.runId));
    await writeFile(first, bytes);
    await unlink(join(root, names[1]));
    await assert.rejects(readIndependentJournal(root, j.runId));
  }));
