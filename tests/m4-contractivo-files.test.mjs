import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm, readdir, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { verifyContractivoCompatibility } from "../dist/packages/adapters/src/m4-contractivo.js";
const sha = (v) => createHash("sha256").update(v).digest("hex");
test("M4 external consumer reports require exact files, both scopes and compatible results", async () => {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "persistivo-contractivo-"),
  );
  try {
    const providerSha256 = "b".repeat(64);
    async function report(file, consumerSha256, check, outcome = "PASS") {
      const body = {
        schemaVersion: 1,
        kind: "consumer-wire-compatibility",
        consumerSha256,
        providerSha256,
        rows: [
          { index: 1, outcome, reason: "explicitWireRequirementsMatched" },
        ],
        exitCode: outcome === "PASS" ? 0 : 1,
        limitations: [
          "explicit wire declarations only; no schema subtyping, no provider observation",
          "use consumer-plan/run with explicit independent data assertions",
        ],
      };
      const raw = JSON.stringify({
        ...body,
        digest: sha(JSON.stringify(body)),
      });
      await writeFile(join(root, file), raw);
      return {
        file,
        sha256: sha(raw),
        consumerSha256,
        providerSha256,
        checks: [check],
      };
    }
    const legacy = await report("legacy.json", "a".repeat(64), "legacy");
    const modern = await report("modern.json", "c".repeat(64), "modern");
    const manifest = {
      schemaVersion: 1,
      producer: "contractivo",
      kind: "consumer-compatibility",
      legacy,
      modern,
    };
    async function verify(value = manifest, expected) {
      const raw = JSON.stringify(value);
      await writeFile(join(root, "consumer.json"), raw);
      return verifyContractivoCompatibility(
        root,
        "consumer.json",
        expected ?? sha(raw),
        ["legacy"],
        ["modern"],
      );
    }
    const evidence = await verify();
    assert.equal(evidence.provenance, "external-unverified");
    assert.equal(evidence.execution, "NOT_RUN");
    assert.deepEqual((await readdir(root)).sort(), [
      "consumer.json",
      "legacy.json",
      "modern.json",
    ]);
    await assert.rejects(
      verify(manifest, "0".repeat(64)),
      /M4_CONTRACTIVO_CHANGED/,
    );
    await assert.rejects(
      verify({ ...manifest, modern: { ...modern, checks: ["wrong"] } }),
      /M4_CONTRACTIVO_SCOPE/,
    );
    await assert.rejects(
      verify({ ...manifest, modern: { ...modern, file: "../modern.json" } }),
      /M4_CONTRACTIVO_SCOPE/,
    );
    await writeFile(join(root, "modern.json"), "{}");
    await assert.rejects(verify(), /M4_CONTRACTIVO_CHANGED/);
    const failed = await report(
      "modern.json",
      "c".repeat(64),
      "modern",
      "FAIL",
    );
    await assert.rejects(
      verify({ ...manifest, modern: failed }),
      /M4_CONTRACTIVO_INCOMPATIBLE/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
