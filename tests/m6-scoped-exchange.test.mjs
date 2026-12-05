import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { parseScopedExchange } from "../dist/packages/core/src/m6-exchange.js";

const hash = (value) => createHash("sha256").update(value).digest("hex");

test("scoped exchange binds four engine profiles and detects tampering", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-exchange-")),
  );
  try {
    const sql = "CREATE TABLE sample (id INTEGER PRIMARY KEY);";
    await writeFile(join(root, "V1__sample.sql"), sql);
    for (const [engine, version] of [
      ["postgresql", "16.16"],
      ["mysql", "8.4.4"],
      ["mariadb", "11.4.5"],
      ["sqlite", "3.49.1"],
    ]) {
      await writeFile(
        join(root, "manifest.json"),
        JSON.stringify({
          schemaVersion: 1,
          kind: "framework-sql-export",
          framework: "flyway",
          engine,
          version,
          entries: [
            {
              id: "1",
              path: "V1__sample.sql",
              sha256: hash(sql),
              dependsOn: [],
            },
          ],
        }),
      );
      const result = await dispatch([
        "exchange-scoped-export",
        root,
        "manifest.json",
        "probato-pr",
      ]);
      assert.equal(result.code, 4);
      assert.equal(result.stderr, "");
      const envelope = parseScopedExchange(JSON.parse(result.stdout));
      assert.equal(envelope.payload.engine, engine);
      assert.equal(envelope.payload.engineVersion, version);
      assert.equal(envelope.payload.evidence.executable, false);
      await writeFile(join(root, "exchange.json"), result.stdout);
      const imported = await dispatch([
        "exchange-scoped-import",
        root,
        "exchange.json",
        hash(result.stdout),
      ]);
      assert.equal(imported.stderr, "");
      assert.equal(
        JSON.parse(imported.stdout).provenance,
        "external-unverified",
      );
      const native = await dispatch([
        "exchange-vinculivo",
        root,
        "manifest.json",
      ]);
      assert.equal(native.stderr, "");
      const projected = JSON.parse(native.stdout);
      assert.deepEqual(Object.keys(projected), [
        "schema",
        "provider",
        "title",
        "summary",
      ]);
      assert.equal(projected.schema, "vinculivo-evidence-v1");
      assert.match(projected.summary, /external-unverified/);
      assert.match(projected.summary, /No execution or release authority/);
      assert.ok(!projected.summary.includes(sql));
      assert.ok(!projected.summary.includes(root));
      const changed = {
        ...envelope,
        payload: { ...envelope.payload, producerVersion: "9.9.9" },
      };
      await writeFile(join(root, "exchange.json"), JSON.stringify(changed));
      const blocked = await dispatch([
        "exchange-scoped-import",
        root,
        "exchange.json",
      ]);
      assert.equal(blocked.code, 4);
      assert.equal(blocked.stdout, "");
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("scoped exchange rejects bad arguments and authority claims", async () => {
  assert.equal((await dispatch(["--help"])).code, 0);
  assert.equal(
    (await dispatch(["exchange-scoped-import", ".", "x.json", "bad"])).code,
    2,
  );
  assert.equal(
    (await dispatch(["exchange-scoped-export", ".", "x.json"])).code,
    2,
  );
  assert.equal(
    (await dispatch(["exchange-export", ".", "x.json", "vivativo", "extra"]))
      .code,
    2,
  );
  assert.throws(() =>
    parseScopedExchange({ schemaVersion: 2, executable: true }),
  );
});
