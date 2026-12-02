import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  exportExchangeBundle,
  importExchangeBundle,
} from "../dist/packages/adapters/src/ecosystem-bundle-analysis.js";
import { parseExchangeBundle } from "../dist/packages/core/src/ecosystem-bundle.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const root = await realpath("fixtures"),
  manifest = "framework-flyway.json";
test("six ecosystem envelopes share a single report and manifest, never execution authority", async () => {
  const r = await exportExchangeBundle(root, manifest, "all");
  assert.equal(r.bundle.envelopes.length, 6);
  assert.equal(new Set(r.bundle.envelopes.map((e) => e.reportSha256)).size, 1);
  assert.equal(r.bundle.executable, false);
  assert.deepEqual(await exportExchangeBundle(root, manifest, "all"), r);
  assert.doesNotMatch(JSON.stringify(r), /CREATE TABLE|frameworks\//);
  assert.equal(
    (await dispatch(["exchange-bundle", root, manifest, "all"])).code,
    4,
  );
});
test("bundle rejects duplicate consumers, mismatched metrics, digests and forged gate", async () => {
  const { bundle } = await exportExchangeBundle(
    root,
    manifest,
    "contractivo,vivativo",
  );
  const [a, b] = bundle.envelopes;
  for (const patch of [
    { verdict: "PASS" },
    { envelopes: [a, a] },
    { envelopes: [a, { ...b, reportSha256: "f".repeat(64) }] },
    {
      envelopes: [
        a,
        {
          ...b,
          metrics: { ...b.metrics, statements: b.metrics.statements + 1 },
        },
      ],
    },
  ])
    assert.throws(() => parseExchangeBundle({ ...bundle, ...patch }));
  await assert.rejects(
    exportExchangeBundle(root, manifest, "vivativo,vivativo"),
  );
  await assert.rejects(exportExchangeBundle(root, manifest, "other"));
});
test("bundle review is redacted and external-unverified", async () => {
  const d = await realpath(await mkdtemp(join(tmpdir(), "persistivo-bundle-")));
  try {
    const { bundle } = await exportExchangeBundle(root, manifest, "all");
    await writeFile(join(d, "bundle.json"), JSON.stringify(bundle));
    const r = await importExchangeBundle(d, "bundle.json");
    assert.equal(r.consumers, 6);
    assert.equal(r.provenance, "external-unverified");
    assert.equal(r.executable, false);
  } finally {
    await rm(d, { recursive: true, force: true });
  }
});
