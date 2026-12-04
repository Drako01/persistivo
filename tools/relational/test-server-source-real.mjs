// Dedicated CI-only TLS fixture. Synthetic credentials and schema; loopback bind only.
// The product connector runs the real host client, never an executable workspace wrapper.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  mkdtemp,
  writeFile,
  readFile,
  rm,
  realpath,
  chmod,
  mkdir,
  stat,
} from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  captureServerSource,
  parseServerSource,
  serverSourceArguments,
  serverSourceOptions,
  serverClientFailure,
} from "../../dist/packages/adapters/src/server-source.js";
import { waitForServerSource } from "./server-source-readiness.mjs";
const exec = promisify(execFile),
  hash = (b) => createHash("sha256").update(b).digest("hex");
const [engine, version, digest, clientPath] = process.argv.slice(2);
assert.ok(["mysql", "mariadb"].includes(engine));
assert.match(digest, /^sha256:[a-f0-9]{64}$/);
const client = await realpath(clientPath);
const root = await mkdtemp(
    join(await realpath(tmpdir()), "persistivo-source-tls-"),
  ),
  tls = join(root, "tls");
const nonce = randomBytes(8).toString("hex"),
  name = "persistivo-source-" + nonce,
  secret = randomBytes(24).toString("hex");
let id;
const run = async (bin, args, timeout = 30000) => {
  try {
    return (
      await exec(bin, args, { timeout, maxBuffer: 5 * 1024 * 1024 })
    ).stdout.trim();
  } catch (error) {
    // Never surface the original child-process command (contains fixture credentials).
    const stderr = String(error.stderr ?? "").replaceAll(secret, "[REDACTED]");
    throw Object.assign(Error("TLS_FIXTURE_COMMAND_FAILED: " + bin), {
      code: error.code,
      stderr,
    });
  }
};
const docker = (args, timeout) => run("docker", args, timeout);
const port = await new Promise((resolve, reject) => {
  const s = createServer();
  s.on("error", reject);
  s.listen(0, "127.0.0.1", () => {
    const p = s.address().port;
    s.close(() => resolve(p));
  });
});
const openssl = (args) => run("openssl", args);
try {
  await mkdir(tls, { mode: 0o755 });
  await openssl([
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "1",
    "-subj",
    "/CN=Persistivo CI CA",
    "-addext",
    "basicConstraints=critical,CA:TRUE",
    "-addext",
    "keyUsage=critical,keyCertSign,cRLSign",
    "-addext",
    "subjectKeyIdentifier=hash",
    "-sha256",
    "-keyout",
    join(root, "ca.key"),
    "-out",
    join(tls, "ca.pem"),
  ]);
  await openssl([
    "req",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-subj",
    "/CN=127.0.0.1",
    "-keyout",
    join(tls, "server.key"),
    "-out",
    join(root, "server.csr"),
  ]);
  await writeFile(
    join(root, "extensions.cnf"),
    "basicConstraints=critical,CA:FALSE\n" +
      "keyUsage=critical,digitalSignature,keyEncipherment\n" +
      "subjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid,issuer\n" +
      "subjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\n",
  );
  await openssl([
    "x509",
    "-req",
    "-in",
    join(root, "server.csr"),
    "-CA",
    join(tls, "ca.pem"),
    "-CAkey",
    join(root, "ca.key"),
    "-CAcreateserial",
    "-sha256",
    "-days",
    "1",
    "-extfile",
    join(root, "extensions.cnf"),
    "-out",
    join(tls, "server.pem"),
  ]);
  // Qualify the generated certificate before connecting, never lower client policy.
  console.log("TLS_FIXTURE_OPENSSL " + (await openssl(["version"])));
  await openssl([
    "verify", "-x509_strict", "-purpose", "sslserver",
    "-verify_ip", "127.0.0.1", "-CAfile", join(tls, "ca.pem"),
    join(tls, "server.pem"),
  ]);
  await assert.rejects(openssl([
    "verify", "-x509_strict", "-purpose", "sslserver",
    "-verify_ip", "127.0.0.2", "-CAfile", join(tls, "ca.pem"),
    join(tls, "server.pem"),
  ]), /TLS_FIXTURE_COMMAND_FAILED/);
  console.log("TLS_FIXTURE_CERTIFICATE_CHAIN_AND_IP=PASS");
  // The qualification logger deliberately sets umask 077. mkdir(mode) and
  // OpenSSL certificate output inherit it, otherwise the server's mysql user
  // cannot traverse the directory or read the CA and leaf certificate.
  // Only the isolated fixture is affected; its host parent remains private.
  await chmod(root, 0o700);
  await chmod(tls, 0o755);
  for (const file of ["ca.pem", "server.pem", "server.key"]) {
    await chmod(join(tls, file), 0o644);
    assert.equal((await stat(join(tls, file))).mode & 0o777, 0o644);
  }
  assert.equal((await stat(root)).mode & 0o777, 0o700);
  assert.equal((await stat(tls)).mode & 0o777, 0o755);
  console.log("TLS_FIXTURE_EXPLICIT_PERMISSIONS=PASS");
  await writeFile(join(root, "root.pem"), await readFile(join(tls, "ca.pem")));
  const env =
    engine === "mysql" ? "MYSQL_ROOT_PASSWORD" : "MARIADB_ROOT_PASSWORD";
  const serverTls = "/tmp/persistivo-tls";
  id = await docker([
    "create",
    "--name",
    name,
    "--label",
    "persistivo.tls-test=" + nonce,
    "--pull=never",
    "-p",
    "127.0.0.1:" + port + ":" + port,
    "-e",
    env + "=" + secret,
    "docker.io/library/" + engine + "@" + digest,
    "--port=" + port,
    "--bind-address=0.0.0.0",
    "--ssl-ca=" + serverTls + "/ca.pem",
    "--ssl-cert=" + serverTls + "/server.pem",
    "--ssl-key=" + serverTls + "/server.key",
    "--require-secure-transport=ON",
    "--tls-version=TLSv1.2,TLSv1.3",
  ]);
  assert.match(id, /^[a-f0-9]{64}$/);
  // Copy fixture certificates into the exact newly owned container before start.
  // Avoid Docker Desktop/WSL bind-mount translation and stale mounted bytes.
  await docker(["cp", tls, id + ":" + serverTls]);
  await docker(["start", id]);
  const admin = (sql, timeout) =>
    docker(
      [
        "exec",
        "-e",
        "MYSQL_PWD=" + secret,
        id,
        engine,
        "--protocol=socket",
        "-uroot",
        "--batch",
        "--skip-column-names",
        "-e",
        sql,
      ],
      timeout,
    );
  await waitForServerSource(
    (timeout) =>
      admin("SELECT @@GLOBAL.skip_networking,@@GLOBAL.port", timeout),
    port,
  );
  console.log("TLS_FIXTURE_FINAL_SERVER_READY " + engine + " " + version);
  for (const file of ["ca.pem", "server.pem", "server.key"]) {
    const inside = await docker(["exec", "--user", "mysql", id, "sha256sum", serverTls + "/" + file]);
    assert.equal(inside.split(/\s+/)[0], hash(await readFile(join(tls, file))), "container TLS file identity");
  }
  assert.equal(
    await admin("SELECT @@GLOBAL.ssl_ca,@@GLOBAL.ssl_cert,@@GLOBAL.ssl_key,@@GLOBAL.require_secure_transport"),
    [serverTls+"/ca.pem",serverTls+"/server.pem",serverTls+"/server.key","1"].join("\t"),
  );
  console.log("TLS_FIXTURE_CONTAINER_CERTIFICATES_AND_POLICY=PASS");
  await admin(
    "CREATE DATABASE fixture; CREATE TABLE fixture.parent(id BIGINT PRIMARY KEY); CREATE TABLE fixture.child(id BIGINT PRIMARY KEY,parent_id BIGINT, CONSTRAINT fk FOREIGN KEY(parent_id) REFERENCES fixture.parent(id)); INSERT INTO fixture.parent VALUES(1); CREATE USER 'metadata'@'%' IDENTIFIED BY '" +
      secret +
      "'; GRANT REFERENCES ON fixture.* TO 'metadata'@'%';",
  );
  // Two native sessions: demonstrate real InnoDB contention, bounded timeout and no lost row.
  const holder = admin(
    "SELECT GET_LOCK('persistivo_lock_" +
      nonce +
      "',0); START TRANSACTION; SELECT id FROM fixture.parent WHERE id=1 FOR UPDATE; SELECT SLEEP(4); ROLLBACK; SELECT RELEASE_LOCK('persistivo_lock_" +
      nonce +
      "');",
  );
  try {
    let held = false;
    for (let i = 0; i < 40 && !held; i++) {
      const observation = await admin(
        "SELECT COUNT(*) FROM information_schema.INNODB_TRX WHERE TRX_STATE='RUNNING' AND TRX_ROWS_LOCKED>0",
      );
      held = Number(observation) > 0;
      if (!held) await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(held, true, "expected real row lock");
    await assert.rejects(
      admin(
        "SET SESSION innodb_lock_wait_timeout=1; UPDATE fixture.parent SET id=2 WHERE id=1;",
      ),
      (e) => String(e.stderr).includes("ERROR 1205"),
    );
  } finally {
    await holder;
  }
  assert.equal(
    await admin("SELECT COUNT(*) FROM fixture.parent WHERE id=1"),
    "1",
  );
  await assert.rejects(admin("INSERT INTO fixture.child VALUES(1,999);"), (e) =>
    String(e.stderr).includes("ERROR 1452"),
  );
  await admin("INSERT INTO fixture.child VALUES(1,1);");
  await assert.rejects(admin("INSERT INTO fixture.child VALUES(1,1);"), (e) =>
    String(e.stderr).includes("ERROR 1062"),
  );
  await admin(
    "CREATE DATABASE m2_fixture; CREATE TABLE m2_fixture.entry(id INT PRIMARY KEY, tenant INT NOT NULL, external VARCHAR(2), amount DECIMAL(5,2) NOT NULL CHECK(amount >= 0), UNIQUE KEY uq_entry(tenant,external)) ENGINE=InnoDB;",
  );
  const m2 = (sql) =>
    admin(
      "SET SESSION sql_mode='STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION'; " + sql,
    );
  const rejected = (sql, code) =>
    assert.rejects(m2(sql), (e) => String(e.stderr).includes("ERROR " + code));
  await m2(
    "INSERT INTO m2_fixture.entry VALUES(1,1,'A',1.235),(2,2,'A',0),(3,1,NULL,0),(4,1,NULL,0)",
  );
  assert.equal(
    await m2("SELECT amount FROM m2_fixture.entry WHERE id=1"),
    "1.24",
  );
  await rejected("INSERT INTO m2_fixture.entry VALUES(5,1,'A',0)", 1062);
  await rejected("INSERT INTO m2_fixture.entry VALUES(5,1,'B',1000)", 1264);
  await rejected("INSERT INTO m2_fixture.entry VALUES(5,1,'long',0)", 1406);
  await rejected("INSERT INTO m2_fixture.entry VALUES(5,1,'B',NULL)", 1048);
  await rejected(
    "INSERT INTO m2_fixture.entry VALUES(5,1,'B',-1)",
    engine === "mysql" ? 3819 : 4025,
  );
  await m2(
    "CREATE TABLE m2_fixture.parent(id INT PRIMARY KEY) ENGINE=InnoDB; CREATE TABLE m2_fixture.child(id INT PRIMARY KEY,parent_id INT,FOREIGN KEY(parent_id) REFERENCES m2_fixture.parent(id) ON DELETE CASCADE ON UPDATE CASCADE) ENGINE=InnoDB;",
  );
  await rejected("INSERT INTO m2_fixture.child VALUES(1,7)", 1452);
  await m2(
    "INSERT INTO m2_fixture.parent VALUES(7); INSERT INTO m2_fixture.child VALUES(1,7); UPDATE m2_fixture.parent SET id=8 WHERE id=7",
  );
  assert.equal(await m2("SELECT parent_id FROM m2_fixture.child"), "8");
  await m2("DELETE FROM m2_fixture.parent WHERE id=8");
  assert.equal(await m2("SELECT COUNT(*) FROM m2_fixture.child"), "0");
  await m2(
    "CREATE TABLE m2_fixture.duplicates(id INT PRIMARY KEY,v INT) ENGINE=InnoDB; INSERT INTO m2_fixture.duplicates VALUES(1,1)",
  );
  await rejected(
    "START TRANSACTION; INSERT INTO m2_fixture.duplicates VALUES(2,1); CREATE UNIQUE INDEX uq_v ON m2_fixture.duplicates(v); ROLLBACK",
    1062,
  );
  assert.equal(await m2("SELECT COUNT(*) FROM m2_fixture.duplicates"), "2");
  assert.equal(
    await m2(
      "SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA='m2_fixture' AND TABLE_NAME='duplicates' AND INDEX_NAME='uq_v'",
    ),
    "0",
  );
  await m2(
    "DELETE FROM m2_fixture.duplicates WHERE id=2; CREATE UNIQUE INDEX uq_v ON m2_fixture.duplicates(v)",
  );
  await rejected("INSERT INTO m2_fixture.duplicates VALUES(3,1)", 1062);
  await m2("DROP DATABASE m2_fixture");
  console.log(
    "M2 native constraints, precision and failed index implicit commit PASS " +
      engine +
      " " +
      version,
  );
  const profile = {
    schemaVersion: 1,
    kind: "relational-metadata-source",
    engine,
    version,
    host: "127.0.0.1",
    ip: "127.0.0.1",
    port,
    scope: "fixture",
    role: "metadata",
    caFile: "root.pem",
    caSha256: hash(await readFile(join(root, "root.pem"))),
    clientSha256: hash(await readFile(client)),
  };
  const path = join(root, "source.json");
  await writeFile(path, JSON.stringify(profile));
  const phases = [];
  const opts = {
    root,
    profileFile: "source.json",
    client,
    current: () => true,
    signal: new AbortController().signal,
    approve: async (r) => {
      phases.push(r.phase);
      return true;
    },
    password: async () => secret,
  };
  // The production adapter intentionally redacts native stderr. On failure only,
  // diagnose the synthetic fixture with the same client, options and pinned CA.
  // This is not a retry that can turn a failed acceptance into PASS.
  let result;
  try {
    result = await captureServerSource(opts);
  } catch (error) {
    if (error?.message === "SERVER_METADATA_BLOCKED_TLS") {
      const diagnostic = join(root, "diagnostic");
      await mkdir(diagnostic, { mode: 0o700 });
      try {
        const parsed = parseServerSource(profile);
        await writeFile(join(diagnostic, "root.pem"), await readFile(join(root, "root.pem")), {flag:"wx", mode:0o600});
        await writeFile(join(diagnostic, "client.cnf"), serverSourceOptions(parsed, secret), {flag:"wx", mode:0o600});
        try {
          const probe = await exec(client, [
            ...serverSourceArguments(parsed, diagnostic),
            "-e", "SHOW SESSION STATUS WHERE Variable_name IN ('Ssl_cipher','Ssl_version');",
          ], {
            cwd: diagnostic,
            env: {PATH:"",HOME:diagnostic,USERPROFILE:diagnostic,APPDATA:diagnostic,
              MYSQL_TEST_LOGIN_FILE:join(diagnostic,"absent-login.cnf"),LANG:"C",LC_ALL:"C"},
            timeout: 10000, maxBuffer: 65536,
          });
          if (probe.stderr.trim()) throw Object.assign(Error("TLS_PROBE_STDERR"), {stderr:probe.stderr});
          console.log("TLS_FIXTURE_NATIVE_PROBE=PASS_ORIGINAL_FAILURE_PRESERVED");
        } catch (native) {
          const stderr = String(native?.stderr ?? "").slice(0,65536);
          const code = /^ERROR (\d{4})\b/m.exec(stderr)?.[1] ?? "UNKNOWN";
          const reason =
            /not yet valid|not valid yet/i.test(stderr) ? "CERTIFICATE_NOT_YET_VALID" :
            /expired/i.test(stderr) ? "CERTIFICATE_EXPIRED" :
            /ip address mismatch|hostname mismatch|identity|does not match/i.test(stderr) ? "CERTIFICATE_IDENTITY" :
            /unable to get.*issuer|self.signed|unknown ca|not trusted/i.test(stderr) ? "CERTIFICATE_CHAIN" :
            /certificate verify|certificate verification|certificate validation/i.test(stderr) ? "CERTIFICATE_VERIFY" :
            /protocol version|wrong version number|no shared cipher|handshake failure/i.test(stderr) ? "TLS_PROTOCOL_OR_CIPHER" :
            /secure connection|authentication plugin/i.test(stderr) ? "TLS_AUTHENTICATION" :
            "TLS_REASON_UNCLASSIFIED";
          // Only this disposable fixture owns the input and account. Preserve the
          // native TLS error line, not argv, full environment, credentials or SQL.
          const detail = (stderr.split(/\r?\n/).find(line=>/^ERROR (2026|2061)\b/.test(line)) ?? "")
            .replaceAll(secret,"[REDACTED]").replaceAll(root,"[FIXTURE]")
            .replaceAll(diagnostic,"[FIXTURE]").replace(/[\x00-\x1f\x7f]/g," ").slice(0,768);
          console.log(JSON.stringify({kind:"TLS_FIXTURE_NATIVE_DIAGNOSTIC",engine,version,code,reason,detail,category:serverClientFailure(stderr,native?.code)}));
          // Compare native TCP inside the container to the published loopback
          // connection. This never substitutes for the production host client.
          const tlsFlags=engine==="mysql"
            ? ["--ssl-mode=VERIFY_IDENTITY"]
            : ["--ssl","--ssl-verify-server-cert"];
          try {
            const inside=await docker(["exec","-e","MYSQL_PWD="+secret,id,engine,
              "--protocol=TCP","--host=127.0.0.1","--port="+port,
              "--ssl-ca="+serverTls+"/ca.pem",...tlsFlags,
              "--tls-version=TLSv1.2,TLSv1.3","--user=metadata","--batch","--skip-column-names",
              "-e","SHOW SESSION STATUS WHERE Variable_name IN ('Ssl_cipher','Ssl_version');"],10000);
            console.log("TLS_FIXTURE_CONTAINER_NATIVE_PROBE="+(/Ssl_cipher\t[^\r\n]+/.test(inside)&&/Ssl_version\tTLSv1\.[23]/.test(inside)?"PASS":"UNVERIFIED"));
          } catch (inside) {
            const detail=String(inside?.stderr??"").split(/\r?\n/).find(line=>/^ERROR (2026|2061)\b/.test(line))??"";
            console.log(JSON.stringify({kind:"TLS_FIXTURE_CONTAINER_NATIVE_PROBE",result:"FAIL",detail:detail.replaceAll(secret,"[REDACTED]").slice(0,768)}));
          }
          // OpenSSL negotiates the actual MySQL protocol TLS upgrade with IP/CA
          // verification. No credentials or SQL are sent by this probe.
          try {
            const peer=await new Promise((ok,no)=>{
              const child=execFile("openssl",["s_client","-starttls","mysql","-connect","127.0.0.1:"+port,
                "-verify_ip","127.0.0.1","-verify_return_error","-CAfile",join(root,"root.pem"),"-brief"],
                {timeout:10000,maxBuffer:65536},(err,stdout,stderr)=>err?no(Object.assign(Error("PEER_TLS_FAILED"),{stderr})):ok(stdout+"\n"+stderr));
              child.stdin?.on("error",()=>{});
              child.stdin?.end();
            });
            console.log("TLS_FIXTURE_PEER_OPENSSL="+(/Verification: OK/.test(peer)?"PASS":"UNVERIFIED"));
          } catch (peer) {
            const detail=String(peer?.stderr??"").split(/\r?\n/).filter(line=>/error:|verify error:|Verification error:/.test(line)).slice(0,3).join(" | ");
            console.log(JSON.stringify({kind:"TLS_FIXTURE_PEER_OPENSSL",result:"FAIL",detail:detail.replaceAll(secret,"[REDACTED]").replaceAll(root,"[FIXTURE]").slice(0,768)}));
          }
        }
      } finally {
        await rm(diagnostic, {recursive:true,force:true});
      }
    }
    throw error;
  }
  assert.equal(result.readOnlyVerified, true);
  assert.equal(result.tls, "ip-identity-verified");
  assert.deepEqual(phases, ["dns", "connect"]);
  assert.ok(!JSON.stringify(result).includes(secret));
  await assert.rejects(
    captureServerSource({
      ...opts,
      approve: async () => false,
      password: async () => {
        throw Error("PASSWORD_MUST_NOT_BE_REQUESTED");
      },
    }),
    /SERVER_METADATA_BLOCKED/,
  );
  await admin("GRANT SELECT ON fixture.* TO 'metadata'@'%';");
  await assert.rejects(captureServerSource(opts), /SERVER_METADATA_BLOCKED/);
  await admin("REVOKE SELECT ON fixture.* FROM 'metadata'@'%';");
  await writeFile(
    path,
    JSON.stringify({ ...profile, caSha256: "0".repeat(64) }),
  );
  await assert.rejects(captureServerSource(opts), /SERVER_METADATA_BLOCKED/);
  console.log(
    "REAL_TLS_SOURCE_PASS " +
      engine +
      " " +
      version +
      " pinned IP/CA/client, least privileges, denied approval and digest mismatch",
  );
} finally {
  if (id) {
    const inspect = JSON.parse(await docker(["inspect", id]));
    assert.equal(inspect[0].Config.Labels["persistivo.tls-test"], nonce);
    await docker(["rm", "-f", "-v", id]);
  }
  await rm(root, { recursive: true, force: true });
}
