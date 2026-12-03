import { test } from "node:test";
import assert from "node:assert/strict";
import {
  serverPolicy,
  serverCreateArgs,
  inspectServerImage,
  serverClientArgs,
  verifyServerProfile,
} from "../dist/packages/core/src/server-runtime-policy.js";
const digest = "sha256:" + "a".repeat(64),
  imageId = "sha256:" + "b".repeat(64),
  id = "c".repeat(64),
  nonce = "d".repeat(32);
test("MySQL and MariaDB have separate versions, images, clients and startup programs", () => {
  const mysql = serverPolicy({ engine: "mysql", version: "8.4.4" }, digest),
    maria = serverPolicy({ engine: "mariadb", version: "11.4.5" }, digest);
  assert.equal(mysql.client, "mysql");
  assert.equal(maria.client, "mariadb");
  assert.match(mysql.startup, /initialize-insecure/);
  assert.match(maria.startup, /mariadb-install-db/);
  assert.notEqual(mysql.image, maria.image);
  assert.notEqual(mysql.dump, maria.dump);
  assert.throws(
    () => serverPolicy({ engine: "mysql", version: "11.4.5" }, digest),
    /VERSION/,
  );
  assert.throws(
    () => serverPolicy({ engine: "sqlite", version: "3.49.1" }, digest),
    /ENGINE/,
  );
  assert.throws(
    () => serverPolicy({ engine: "mysql", version: "8.4.4" }, "latest"),
    /DIGEST/,
  );
  const args = serverCreateArgs(mysql, imageId, nonce);
  assert.ok(args.includes("--read-only"));
  assert.equal(args[args.indexOf("--pull") + 1], "never");
  assert.ok(args.includes("--cap-drop"));
  assert.ok(args.includes("none"));
  assert.ok(args.includes("999:999"));
  assert.ok(args.includes(imageId));
  assert.ok(!args.includes("--publish"));
  assert.ok(!args.includes("--privileged"));
  assert.throws(() => serverCreateArgs(mysql, "mysql:latest", nonce), /ID/);
  const sql = serverClientArgs(
    maria,
    id,
    "persistivo_runner",
    true,
    "SELECT 1",
  );
  assert.ok(sql.includes("--protocol=socket"));
  assert.ok(sql.includes("--local-infile=0"));
  assert.ok(sql.includes("--skip-reconnect"));
  assert.ok(sql.includes("persistivo_fixture"));
  assert.throws(
    () => serverClientArgs(maria, "name", "root", false, "SELECT 1"),
    /ID/,
  );
});
test("image manifests, engine fingerprints and local-only capabilities fail closed", () => {
  const mysql = serverPolicy({ engine: "mysql", version: "8.4.4" }, digest),
    maria = serverPolicy({ engine: "mariadb", version: "11.4.5" }, digest);
  const raw = [
    {
      Id: imageId,
      Os: "linux",
      Architecture: "amd64",
      RepoDigests: [mysql.image],
      Config: { Volumes: { "/var/lib/mysql": {} } },
    },
  ];
  assert.equal(inspectServerImage(raw, mysql), imageId);
  assert.throws(() => inspectServerImage(raw, maria), /UNVERIFIED/);
  assert.throws(
    () =>
      inspectServerImage(
        [{ ...raw[0], Config: { Volumes: { "/host": {} } } }],
        mysql,
      ),
    /UNVERIFIED/,
  );
  verifyServerProfile("8.4.4\t1\t0\tInnoDB\tutf8mb4\tutf8mb4_bin\n", mysql);
  verifyServerProfile(
    "11.4.5-MariaDB-ubu2404\t1\t0\tInnoDB\tutf8mb4\tutf8mb4_bin\n",
    maria,
  );
  assert.throws(
    () =>
      verifyServerProfile("8.4.4\t0\t0\tInnoDB\tutf8mb4\tutf8mb4_bin", mysql),
    /MISMATCH/,
  );
  assert.throws(
    () =>
      verifyServerProfile("8.4.4\t1\t0\tInnoDB\tutf8mb4\tutf8mb4_bin", maria),
    /MISMATCH/,
  );
});

test("strict session policy and ambiguous disconnects fail closed", async () => {
  const { verifyServerSessionPolicy, serverSqlRejection } = await import(
    "../dist/packages/core/src/server-runtime-policy.js"
  );
  assert.doesNotThrow(() =>
    verifyServerSessionPolicy(
      "STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION,NO_BACKSLASH_ESCAPES\t1\t2\t2\t1",
    ),
  );
  assert.throws(
    () => verifyServerSessionPolicy("STRICT_ALL_TABLES\t0\t2\t2\t1"),
    /SERVER_SESSION_POLICY_MISMATCH/,
  );
  assert.equal(
    serverSqlRejection("ERROR 1062 (23000) at line 3: duplicate"),
    "23000",
  );
  assert.equal(
    serverSqlRejection("ERROR 2013 (HY000) at line 3: lost connection"),
    undefined,
  );
  assert.equal(
    serverSqlRejection("ERROR 2006 (HY000): server has gone away"),
    undefined,
  );
  assert.equal(
    serverSqlRejection("ERROR 1000 (08S01): disconnected"),
    undefined,
  );
});

test("server error evidence distinguishes native constraint classes with a shared SQLSTATE", async () => {
  const { serverSqlRejectionDetails } = await import(
    "../dist/packages/core/src/server-runtime-policy.js"
  );
  for (const code of ["1062", "1452", "1048"]) {
    assert.deepEqual(
      serverSqlRejectionDetails("ERROR " + code + " (23000): rejected"),
      { sqlState: "23000", engineCode: code },
    );
  }
  assert.equal(
    serverSqlRejectionDetails("ERROR 2013 (HY000): lost connection"),
    undefined,
  );
});
