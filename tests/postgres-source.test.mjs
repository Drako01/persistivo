import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseSourceProfile,
  sourceIp,
  resolveSource,
  sourceArguments,
  sourceEnvironment,
  sourcePasswordLine,
  sourceCaptureResult,
} from "../dist/packages/adapters/src/postgres-source.js";
import { postgresSourceProgram } from "../dist/packages/adapters/src/postgres-source-program.js";
const base = {
  schemaVersion: 1,
  kind: "postgresql-metadata-source",
  host: "db.example.test",
  ip: "10.0.0.20",
  port: 5432,
  database: "app",
  role: "metadata",
  scope: "app",
  version: "16.16",
  caFile: "ca.pem",
  caSha256: "a".repeat(64),
  clientSha256: "b".repeat(64),
};
test("source profile is exact and never accepts a DSN, arbitrary SQL or special addresses", () => {
  const p = parseSourceProfile(base);
  assert.equal(p.versionNumber, 160016);
  for (const v of [
    { host: "postgresql://user:pass@host" },
    { host: "host,other" },
    { ip: "169.254.169.254" },
    { ip: "::ffff:169.254.169.254" },
    { ip: "fe80::1" },
    { ip: "fd00:ec2::254" },
    { ip: "0.0.0.0" },
    { caFile: "../ca.pem" },
    { scope: "pg_catalog" },
    { role: "x;DROP" },
    { port: 0 },
    { version: "17.0" },
    { password: "CANARY" },
  ])
    assert.throws(() => parseSourceProfile({ ...base, ...v }));
  assert.equal(sourceIp("127.0.0.1"), "127.0.0.1");
  assert.equal(sourceIp("::1"), "::1");
});
test("DNS is bounded, pin required, mixed prohibited addresses fail closed", async () => {
  const p = parseSourceProfile(base);
  assert.deepEqual(
    await resolveSource(p, async () => ["10.0.0.21", "10.0.0.20"]),
    ["10.0.0.20", "10.0.0.21"],
  );
  await assert.rejects(resolveSource(p, async () => ["10.0.0.21"]));
  await assert.rejects(
    resolveSource(p, async () => ["10.0.0.20", "169.254.169.254"]),
  );
});
test("password is not in args or connection environment; exact TLS and pinned IP", () => {
  const p = parseSourceProfile(base),
    args = sourceArguments(p),
    env = sourceEnvironment(p, "/private");
  assert.equal(env.PGSSLMODE, "verify-full");
  assert.equal(env.PGHOSTADDR, p.ip);
  assert.equal(env.PGGSSENCMODE, "disable");
  assert.ok(!("PGPASSWORD" in env));
  assert.doesNotMatch(JSON.stringify({ args, env }), /CANARY/);
  assert.equal(
    sourcePasswordLine(p, "CANARY:a\\b"),
    "db.example.test:5432:app:metadata:CANARY\\:a\\\\b\n",
  );
  assert.throws(() => sourcePasswordLine(p, "x\nbad"));
  assert.match(postgresSourceProgram, /READ ONLY/);
  assert.match(postgresSourceProgram, /pg_stat_ssl/);
  assert.match(postgresSourceProgram, /has_any_column_privilege/);
  assert.match(postgresSourceProgram, /\\if :persistivo_allowed/);
});
test("capture result must match selected scope and exact server version and emits redacted summary", () => {
  const p = parseSourceProfile(base),
    capture = {
      schemaVersion: 1,
      kind: "postgresql-catalog-capture",
      serverVersionNum: 160016,
      transactionReadOnly: true,
      scope: "app",
      truncated: false,
      omitted: {
        otherRelations: 0,
        unsupportedConstraints: 0,
        unsupportedIndexes: 0,
      },
      tables: [],
    };
  assert.equal(
    sourceCaptureResult(JSON.stringify(capture), p).summary.readOnlyVerified,
    true,
  );
  const first = sourceCaptureResult(JSON.stringify(capture), p);
  assert.equal(first.capture.schemaVersion, 2);
  assert.match(first.capture.sourceSha256, /^[a-f0-9]{64}$/);
  assert.equal(first.summary.sourceSha256, first.capture.sourceSha256);
  assert.equal(
    sourceCaptureResult(JSON.stringify(capture), {
      ...p,
      clientSha256: "f".repeat(64),
    }).capture.sourceSha256,
    first.capture.sourceSha256,
  );
  assert.notEqual(
    sourceCaptureResult(JSON.stringify(capture), { ...p, database: "other" })
      .capture.sourceSha256,
    first.capture.sourceSha256,
  );
  assert.throws(() => sourceCaptureResult(JSON.stringify(first.capture), p));
  for (const patch of [
    { scope: "other" },
    { serverVersionNum: 160015 },
    { transactionReadOnly: false },
    { truncated: true },
  ])
    assert.throws(() =>
      sourceCaptureResult(JSON.stringify({ ...capture, ...patch }), p),
    );
});
