import assert from "node:assert/strict";
import { test } from "node:test";
import { compareLedger } from "../dist/packages/core/src/ledger.js";
const e = (name, hash = "a") => ({ name, sha256: hash.repeat(64) });
test("declared ledger detects changed checksums, missing, unlisted and reordered", () => {
  const local = [e("1_a.sql"), e("2_b.sql"), e("3_c.sql")],
    applied = [e("2_b.sql", "b"), e("1_a.sql"), e("4_d.sql")];
  const r = compareLedger(local, applied);
  assert.deepEqual(
    new Set(r.findings.map((f) => f.code)),
    new Set([
      "CHECKSUM_CHANGED",
      "NOT_LISTED_AS_APPLIED",
      "MISSING_LOCAL",
      "REORDERED",
    ]),
  );
  assert.equal(r.verdict, "INCONCLUSIVE");
  assert.equal(r.writes, false);
});
test("ledger flags duplicate identities and ordinals", () => {
  const a = e("1_a.sql");
  const r = compareLedger([a, a, e("01_b.sql")], [a, a]);
  assert.ok(r.findings.some((f) => f.code === "DUPLICATE_LOCAL"));
  assert.ok(r.findings.some((f) => f.code === "DUPLICATE_LEDGER"));
});
test("reject invalid checksum and unsafe filename", () => {
  assert.throws(() =>
    compareLedger([{ name: "../bad.sql", sha256: "a".repeat(64) }], []),
  );
  assert.throws(() => compareLedger([{ name: "1_a.sql", sha256: "bad" }], []));
});

test("ledger detects different filenames for the same applied version", () => {
  const r = compareLedger(
    [e("1_a.sql"), e("3_c.sql")],
    [e("01_b.sql"), e("1_a.sql"), e("4_d.sql")],
  );
  assert.deepEqual(
    r.findings.filter((f) => f.code === "DUPLICATE_LEDGER").map((f) => f.name),
    ["01_b.sql", "1_a.sql"],
  );
  assert.deepEqual(r.localGaps, [{ after: 1, before: 3 }]);
  assert.deepEqual(r.ledgerGaps, [{ after: 1, before: 4 }]);
  assert.equal(r.writes, false);
});
