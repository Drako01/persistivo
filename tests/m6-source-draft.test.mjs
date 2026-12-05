import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  realpath,
  writeFile,
  readFile,
  rm,
  mkdir,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { rootCertificates } from "node:tls";
import { X509Certificate } from "node:crypto";
import { dispatch } from "../dist/packages/cli/src/commands.js";

test("offline source draft publication is exact, redacted and create-only", async () => {
  const parent = await realpath(await mkdtemp(join(tmpdir(), "source-draft-")));
  try {
    const ca = rootCertificates.find((pem) => {
      const cert = new X509Certificate(pem);
      return (
        cert.ca &&
        Date.parse(cert.validFrom) <= Date.now() &&
        Date.parse(cert.validTo) > Date.now()
      );
    });
    assert.ok(ca);
    for (const [engine, version, port, file] of [
      ["postgresql", "16.16", 5432, "postgres-source.json"],
      ["mysql", "8.4.4", 3306, "server-source.json"],
      ["mariadb", "11.4.5", 3306, "server-source.json"],
      ["mongodb", "8.0.1", 27017, "m9-source.json"],
    ]) {
      const root = join(parent, engine);
      await mkdir(root);
      const draft = {
        schemaVersion: 1,
        kind: "persistivo-source-draft",
        engine,
        version,
        port,
        ip: "10.0.0.20",
        scope: "fixture",
        role: "metadata",
        clientSha256: "a".repeat(64),
        ...(engine === "mongodb"
          ? { database: "fixture", certificateFile: "ca.pem" }
          : {
              host: "private.example.test",
              caFile: "ca.pem",
              ...(engine === "postgresql" ? { database: "fixture" } : {}),
            }),
      };
      await writeFile(join(root, "ca.pem"), ca);
      const body = JSON.stringify(draft);
      const write = (content) => writeFile(join(root, "draft.json"), content);
      await write(body);
      const preview = () =>
        dispatch(["source-profile-preview", root, "draft.json"]);
      const publish = (approval) =>
        dispatch(["source-profile-publish", root, "draft.json", approval]);
      const initial = await preview();
      assert.equal(initial.code, 3, initial.stderr);
      assert.doesNotMatch(
        initial.stdout,
        /private\.example|10\.0\.0\.20|metadata"/,
      );
      const first = JSON.parse(initial.stdout);
      assert.equal(first.executable, false);
      await assert.rejects(readFile(join(root, file)));
      await write(body + "\n");
      assert.equal((await publish(first.approvalSha256)).code, 4);
      const second = JSON.parse((await preview()).stdout);
      assert.notEqual(first.approvalSha256, second.approvalSha256);
      await writeFile(join(root, "ca.pem"), ca + "\n");
      assert.equal((await publish(second.approvalSha256)).code, 4);
      await writeFile(join(root, "ca.pem"), ca);
      assert.equal((await publish(second.approvalSha256)).code, 0);
      const saved = await readFile(join(root, file));
      assert.equal((await publish(second.approvalSha256)).code, 4);
      assert.deepEqual(await readFile(join(root, file)), saved);
      await write(JSON.stringify({ ...draft, password: "SECRET_CANARY" }));
      const denied = await preview();
      assert.equal(denied.code, 4);
      assert.doesNotMatch(denied.stdout + denied.stderr, /SECRET_CANARY/);
    }
    const root = join(parent, "mongodb");
    const bad = {
      schemaVersion: 1,
      kind: "persistivo-source-draft",
      engine: "sqlserver",
      version: "16.0.1000.6",
      ip: "127.0.0.1",
      port: 1433,
      database: "fixture",
      scope: "dbo",
      role: "metadata",
      certificateFile: "ca.pem",
      clientSha256: "a".repeat(64),
    };
    await writeFile(join(root, "draft.json"), JSON.stringify(bad));
    assert.equal(
      (await dispatch(["source-profile-preview", root, "draft.json"])).code,
      4,
    );
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
