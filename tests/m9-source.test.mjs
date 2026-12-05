import test from "node:test";
import assert from "node:assert/strict";
import { Script } from "node:vm";
import { parseM9Source } from "../dist/packages/core/src/m9-source-contract.js";
import {
  sqlServerMetadataProgram,
  sqlServerMetadataArgs,
  M9_MONGO_PASSWORD_ENV,
  mongoMetadataProgram,
} from "../dist/packages/adapters/src/m9-source-program.js";
import {
  normalizeM9Mongo,
  normalizeM9SqlServer,
} from "../dist/packages/adapters/src/m9-source-normalize.js";
const d = (c) => c.repeat(64);
const base = {
  schemaVersion: 1,
  kind: "persistivo-m9-metadata-source",
  engine: "sqlserver",
  version: "16.0.1000.6",
  ip: "127.0.0.1",
  port: 1433,
  database: "fixturedb",
  scope: "dbo",
  role: "metadata_reader",
  certificateFile: "certificate.pem",
  certificateSha256: d("a"),
  clientSha256: d("b"),
};
test("source profiles and fixed catalog programs reject injected SQL and never opt out of TLS", () => {
  const p = parseM9Source(base),
    sql = sqlServerMetadataProgram(p),
    args = sqlServerMetadataArgs(p, "/tmp/certificate.pem");
  assert.match(sql, /sys\.fn_my_permissions/);
  assert.match(sql, /sys\.foreign_key_columns/);
  assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|DROP|ALTER|EXEC)\s/i);
  assert.ok(args.includes("-Ns"));
  assert.ok(args.includes("-J"));
  assert.ok(!args.includes("-C"));
  assert.throws(() => parseM9Source({ ...base, role: "x'; DROP TABLE a" }));
  assert.throws(() => parseM9Source({ ...base, role: "sa" }));
  const m = parseM9Source({
    ...base,
    engine: "mongodb",
    version: "8.0.1",
    port: 27017,
    scope: "fixturedb",
  });
  const program = mongoMetadataProgram(m, "/tmp/root.pem");
  // The credential travels only through the child environment, never the file.
  assert.ok(program.includes("=process.env." + M9_MONGO_PASSWORD_ENV + ";"));
  assert.ok(
    program.includes("delete process.env." + M9_MONGO_PASSWORD_ENV + ";"),
  );
  assert.match(program, /showPrivileges:true/);
  assert.match(program, /directConnection=true/);
  assert.match(program, /listCollections/);
  assert.match(program, /listIndexes/);
  assert.doesNotMatch(
    program,
    /tlsAllowInvalid|\.find\(|insertOne|dropDatabase/,
  );
  // mongosh --file rejects top-level await; the program must be a classic script.
  assert.doesNotThrow(() => new Script(program));
});
test("native metadata normalization hashes identities, validators and dependencies", () => {
  const p = parseM9Source(base);
  const s = normalizeM9SqlServer(
    {
      version: p.version,
      tables: [{ name: "private_orders" }],
      columns: [{ tableName: "private_orders", name: "secret_column" }],
      indexes: [],
      constraints: [],
      foreignKeys: [
        {
          tableName: "private_orders",
          targetSchema: "dbo",
          targetTable: "private_customer",
        },
      ],
    },
    p,
  );
  assert.equal(s.objects.length, 1);
  assert.equal(s.objects[0].dependencies.length, 1);
  assert.doesNotMatch(JSON.stringify(s), /private_|secret_column/);
  const m = parseM9Source({
    ...base,
    engine: "mongodb",
    version: "8.0.1",
    port: 27017,
    scope: "fixturedb",
  });
  const projection = normalizeM9Mongo(
    {
      version: m.version,
      collections: [
        {
          name: "private",
          options: { validator: { secret: "canary" } },
          indexes: [{ name: "_id_", key: { _id: 1 } }],
        },
      ],
    },
    m,
  );
  assert.equal(projection.coverage, "partial");
  assert.equal(projection.collections.length, 1);
  assert.doesNotMatch(JSON.stringify(projection), /private|canary/);
  assert.throws(() =>
    normalizeM9Mongo({ version: "8.0.2", collections: [] }, m),
  );
});

test("source capture rejects a replaced selected workspace before approval or credentials", async () => {
  const { mkdtemp, realpath, mkdir, rename, rm } = await import(
    "node:fs/promises"
  );
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { rootGuard } = await import(
    "../dist/packages/adapters/src/runtime-journal-store.js"
  );
  const { captureM9Source } = await import(
    "../dist/packages/adapters/src/m9-source.js"
  );
  const { captureServerSource } = await import(
    "../dist/packages/adapters/src/server-source.js"
  );
  const parent = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-source-binding-")),
  );
  const root = join(parent, "workspace");
  try {
    await mkdir(root);
    const binding = await rootGuard(root);
    await rename(root, join(parent, "original"));
    await mkdir(root);
    let callbacks = 0;
    for (const capture of [captureM9Source, captureServerSource]) {
      await assert.rejects(
        capture({
          root,
          binding,
          profileFile: "source.json",
          client: "/invalid-client",
          current: () => true,
          signal: new AbortController().signal,
          approve: async () => {
            callbacks++;
            return true;
          },
          password: async () => {
            callbacks++;
            return "unused";
          },
        }),
      );
    }
    assert.equal(callbacks, 0);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
