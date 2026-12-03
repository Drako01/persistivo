import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile, readFile, chmod, realpath } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { capturePostgresSource } from "../../dist/packages/adapters/src/postgres-source.js";
const hash = (x) => createHash("sha256").update(x).digest("hex");
export async function runSourceTlsSmoke({ bin, env, root, clusters }) {
  const path = join(root, "source-tls"),
    data = join(path, "data"),
    socket = join(path, "socket"),
    port = "55433";
  await mkdir(path, { mode: 0o700 });
  await mkdir(socket, { mode: 0o700 });
  const call = (exe, args, timeout = 20000) =>
    execFileSync(exe, args, {
      env,
      encoding: "utf8",
      timeout,
      maxBuffer: 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const ca = join(path, "ca.pem"),
    cakey = join(path, "ca.key"),
    key = join(path, "server.key"),
    csr = join(path, "server.csr"),
    cert = join(path, "server.pem"),
    ext = join(path, "extensions");
  call("/usr/bin/openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "1",
    "-subj",
    "/CN=Persistivo private test CA",
    "-addext",
    "basicConstraints=critical,CA:TRUE",
    "-addext",
    "keyUsage=critical,keyCertSign,cRLSign",
    "-keyout",
    cakey,
    "-out",
    ca,
  ]);
  call("/usr/bin/openssl", [
    "req",
    "-new",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-subj",
    "/CN=127.0.0.1",
    "-keyout",
    key,
    "-out",
    csr,
  ]);
  await writeFile(
    ext,
    "basicConstraints=critical,CA:FALSE\nsubjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\n",
  );
  call("/usr/bin/openssl", [
    "x509",
    "-req",
    "-in",
    csr,
    "-CA",
    ca,
    "-CAkey",
    cakey,
    "-CAcreateserial",
    "-days",
    "1",
    "-extfile",
    ext,
    "-out",
    cert,
  ]);
  await chmod(key, 0o600);
  clusters.push({ data, socket });
  call(
    bin + "/initdb",
    [
      "-D",
      data,
      "-U",
      "postgres",
      "--auth-local=trust",
      "--auth-host=scram-sha-256",
      "--no-locale",
      "--encoding=UTF8",
    ],
    60000,
  );
  call(
    bin + "/pg_ctl",
    [
      "-D",
      data,
      "-l",
      join(path, "server.log"),
      "-o",
      "-c listen_addresses=127.0.0.1 -c unix_socket_directories=" +
        socket +
        " -c port=" +
        port +
        " -c ssl=on -c ssl_cert_file=" +
        cert +
        " -c ssl_key_file=" +
        key,
      "-w",
      "start",
    ],
    30000,
  );
  const sql = (statement) =>
    call(bin + "/psql", [
      "-h",
      socket,
      "-p",
      port,
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-w",
      "-X",
      "-q",
      "-A",
      "-t",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      statement,
    ]);
  const password = "persistivo-source-test-canary";
  sql(
    "REVOKE TEMPORARY ON DATABASE postgres FROM PUBLIC; CREATE SCHEMA source_scope; CREATE TABLE source_scope.synthetic (id integer PRIMARY KEY, secret text); INSERT INTO source_scope.synthetic VALUES (1,'business-row-canary'); CREATE ROLE source_metadata LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '" +
      password +
      "'; GRANT USAGE ON SCHEMA source_scope TO source_metadata;",
  );
  const n = Number(sql("SHOW server_version_num")),
    client = await realpath(bin + "/psql"),
    profile = {
      schemaVersion: 1,
      kind: "postgresql-metadata-source",
      host: "127.0.0.1",
      ip: "127.0.0.1",
      port: Number(port),
      database: "postgres",
      role: "source_metadata",
      scope: "source_scope",
      version: "16." + String(n - 160000),
      caFile: "ca.pem",
      caSha256: hash(await readFile(ca)),
      clientSha256: hash(await readFile(client)),
    };
  await writeFile(join(path, "source.json"), JSON.stringify(profile));
  const phases = [],
    opts = {
      root: path,
      profileFile: "source.json",
      client,
      current: () => true,
      signal: new AbortController().signal,
      approve: async (r) => {
        phases.push(r.phase);
        return true;
      },
      password: async () => password,
    };
  const result = await capturePostgresSource(opts);
  assert.deepEqual(phases, ["dns", "connect"]);
  assert.equal(result.summary.readOnlyVerified, true);
  assert.equal(result.summary.tables, 1);
  assert.ok(!JSON.stringify(result).includes("business-row-canary"));
  assert.ok(!JSON.stringify(result).includes(password));
  sql("GRANT SELECT ON source_scope.synthetic TO source_metadata");
  await assert.rejects(capturePostgresSource(opts));
  sql("REVOKE SELECT ON source_scope.synthetic FROM source_metadata");
  await assert.rejects(
    capturePostgresSource({ ...opts, approve: async (r) => r.phase === "dns" }),
  );
  await assert.rejects(
    capturePostgresSource({ ...opts, password: async () => "incorrect" }),
  );
  await writeFile(
    join(path, "source.json"),
    JSON.stringify({ ...profile, caSha256: "0".repeat(64) }),
  );
  await assert.rejects(capturePostgresSource(opts));
  console.log(
    "PASS live TLS metadata-only capture and denied role, approval, authentication and CA changes (private loopback cluster)",
  );
}
