import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  orquestivoIntent,
  vivativoAttachManifest,
  parseContractivoReport,
} from "../dist/packages/core/src/m6-native-contracts.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
const hash = (v) => createHash("sha256").update(v).digest("hex");
test("native intent and attach manifest are declarations, never remote observations or managed commands", () => {
  assert.equal(
    orquestivoIntent().criteria.find((c) => c.kind === "min-coverage").percent,
    80,
  );
  for (const family of [
    "postgresql",
    "mysql",
    "mariadb",
    "mongodb",
    "sqlserver",
  ]) {
    const s = vivativoAttachManifest(family, null).services.database;
    assert.equal(s.mode, "attach");
    assert.equal(s.exec, undefined);
    assert.equal(s.health.host, "127.0.0.1");
  }
  assert.throws(() => vivativoAttachManifest("sqlite", null));
  assert.throws(() => vivativoAttachManifest("mongodb", 65536));
});
test("native evidence is digest-bound and redacted", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-native-")),
  );
  try {
    const row = {
      schemaVersion: 1,
      analyzer: "sql",
      rule: "sql.drop-table",
      severity: "breaking",
      confidence: "high",
      file: "migrations/a.sql",
      subject: "private-table",
      location: "statement[1]",
    };
    row.id = hash(
      [row.analyzer, row.rule, row.file, row.subject, row.location].join("\0"),
    ).slice(0, 16);
    await writeFile(join(root, "native.json"), JSON.stringify([row]));
    const output = await dispatch([
      "exchange-native-import",
      root,
      "native.json",
      "noditrivo",
    ]);
    assert.equal(output.code, 3);
    assert.doesNotMatch(output.stdout, /private-table|migrations\/a/);
    assert.equal(JSON.parse(output.stdout).metrics.breaking, 1);
    await writeFile(
      join(root, "native.json"),
      JSON.stringify([{ ...row, subject: "tamper" }]),
    );
    assert.equal(
      (
        await dispatch([
          "exchange-native-import",
          root,
          "native.json",
          "noditrivo",
        ])
      ).code,
      4,
    );
    const results = ["status", "media", "headers", "body", "schema"].map(
      (id) => ({ id: "declared-" + id, verdict: "PASS", reason: "matched" }),
    );
    const body = {
      schemaVersion: 1,
      kind: "single-request",
      runId: "a".repeat(32),
      startedAt: 1,
      finishedAt: 2,
      contractSha256: "b".repeat(64),
      planSha256: "c".repeat(64),
      method: "GET",
      executionStatus: "completed",
      observation: { outcome: "observed", status: 200, bytes: 1 },
      results,
      counts: {
        PASS: 5,
        FAIL: 0,
        INCONCLUSIVE: 0,
        BLOCKED: 0,
        SKIP: 0,
        CANCELLED: 0,
        UNSUPPORTED: 0,
      },
      verdict: "PASS",
      limitations: [
        "single-request-only",
        "no-business-coverage-claim",
        "no-raw-payload-or-credentials",
        "fixture-equivalence-not-verified",
      ],
    };
    const report = { ...body, digest: hash(JSON.stringify(body)) };
    assert.deepEqual(parseContractivoReport(report).body, body);
    await writeFile(join(root, "native.json"), JSON.stringify(report));
    const c = JSON.parse(
      (
        await dispatch([
          "exchange-native-import",
          root,
          "native.json",
          "contractivo",
        ])
      ).stdout,
    );
    assert.equal(c.verdict, "INCONCLUSIVE");
    assert.equal(c.metrics.PASS, 5);
    assert.throws(() => parseContractivoReport({ ...report, verdict: "FAIL" }));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
