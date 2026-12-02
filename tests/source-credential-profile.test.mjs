import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { credentialProfile } from "../dist/packages/adapters/src/source-credential-profile.js";
import {
  parseSourceProfile,
  postgresCredentialKey,
} from "../dist/packages/adapters/src/postgres-source.js";
import {
  parseServerSource,
  serverCredentialKey,
} from "../dist/packages/adapters/src/server-source.js";
test("offline credential management uses the same scoped keys as source capture", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-credential-")),
  );
  try {
    const common = {
      schemaVersion: 1,
      host: "localhost",
      ip: "127.0.0.1",
      port: 5432,
      role: "metadata_reader",
      caFile: "root.pem",
      caSha256: "a".repeat(64),
      clientSha256: "b".repeat(64),
    };
    const pg = {
      ...common,
      kind: "postgresql-metadata-source",
      version: "16.16",
      database: "sample",
      scope: "public",
    };
    const mysql = {
      ...common,
      kind: "relational-metadata-source",
      engine: "mysql",
      version: "8.4.4",
      port: 3306,
      scope: "sample",
    };
    for (const [input, expected] of [
      [pg, postgresCredentialKey(root, parseSourceProfile(pg))],
      [mysql, serverCredentialKey(root, parseServerSource(mysql))],
    ]) {
      const file = "source.json";
      await writeFile(join(root, file), JSON.stringify(input));
      const profile = await credentialProfile(root, file);
      assert.equal(profile.key, expected);
      assert.doesNotThrow(() => profile.validatePassword("test_secret"));
      assert.throws(() => profile.validatePassword("bad\npassword"));
      await profile.verify();
      await writeFile(
        join(root, file),
        JSON.stringify({ ...input, role: "different" }),
      );
      await assert.rejects(() => profile.verify(), /SOURCE_CHANGED/);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
