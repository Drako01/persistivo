import { constants } from "node:fs";
import { decodeM9NativeOutput } from "./m9-source-output.js";
import { createHash, X509Certificate } from "node:crypto";
import {
  open,
  lstat,
  realpath,
  mkdtemp,
  writeFile,
  rm,
  mkdir,
} from "node:fs/promises";
import { dirname, join, isAbsolute, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { isIP } from "node:net";
import {
  parseM9Source,
  m9SourcePassword,
  type M9Source,
} from "../../core/src/m9-source-contract.js";
import { parseStrictJson } from "../../core/src/strict-json.js";
import { sourceIp } from "./postgres-source.js";
import { sourceReadOnly, readSource } from "./runtime-authority.js";
import { rootGuard } from "./runtime-journal-store.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import {
  M9_MONGO_PASSWORD_ENV,
  mongoMetadataProgram,
  sqlServerMetadataProgram,
  sqlServerMetadataArgs,
} from "./m9-source-program.js";
import {
  normalizeM9Mongo,
  normalizeM9SqlServer,
} from "./m9-source-normalize.js";
import { analyzeMongoDocuments } from "./mongo-document-analysis.js";

export function m9CredentialKey(root: string, p: M9Source) {
  return (
    "persistivo.m9." +
    hash(
      JSON.stringify([
        root,
        p.engine,
        p.ip,
        p.port,
        p.database,
        p.scope,
        p.role,
        p.certificateSha256,
      ]),
    )
  );
}
async function trustedClient(path: string, expected: string) {
  if (
    process.platform !== "linux" ||
    !isAbsolute(path) ||
    resolve(path) !== path ||
    (await realpath(path)) !== path
  )
    throw Error("M9_SOURCE_CLIENT");
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    const s = await lstat(dir);
    if (
      !s.isDirectory() ||
      s.isSymbolicLink() ||
      s.uid !== 0 ||
      (s.mode & 0o022) !== 0
    )
      throw Error("M9_SOURCE_CLIENT_PATH");
    if (dirname(dir) === dir) break;
  }
  const named = await lstat(path);
  if (named.isSymbolicLink() || !named.isFile())
    throw Error("M9_SOURCE_CLIENT");
  const h = await open(
    path,
    constants.O_RDONLY |
      (constants.O_NOFOLLOW ?? 0) |
      (constants.O_NONBLOCK ?? 0),
  );
  try {
    const s = await h.stat({ bigint: true });
    if (
      !s.isFile() ||
      s.uid !== 0n ||
      (s.mode & 0o022n) !== 0n ||
      (s.mode & 0o111n) === 0n ||
      s.size < 1n ||
      s.size > 268435456n
    )
      throw Error("M9_SOURCE_CLIENT");
    const sha = createHash("sha256"),
      buf = Buffer.alloc(65536);
    let size = 0;
    for (;;) {
      const n = await h.read(buf, 0, buf.length, null);
      if (!n.bytesRead) break;
      size += n.bytesRead;
      if (size > 268435456) throw Error("M9_SOURCE_CLIENT");
      sha.update(buf.subarray(0, n.bytesRead));
    }
    const a = await h.stat({ bigint: true }),
      b = await lstat(path, { bigint: true });
    if (
      BigInt(size) !== s.size ||
      a.size !== s.size ||
      a.mtimeNs !== s.mtimeNs ||
      a.ctimeNs !== s.ctimeNs ||
      b.dev !== s.dev ||
      b.ino !== s.ino ||
      b.mode !== s.mode ||
      b.uid !== s.uid ||
      b.ctimeNs !== s.ctimeNs ||
      sha.digest("hex") !== expected
    )
      throw Error("M9_SOURCE_CLIENT_CHANGED");
  } finally {
    await h.close();
  }
}
export function validateM9Certificate(bytes: Buffer, p: M9Source) {
  const pem = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const parts = pem.match(
    /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,
  );
  if (
    !parts?.length ||
    parts.length > 16 ||
    pem
      .replace(
        /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,
        "",
      )
      .trim()
  )
    throw Error("M9_SOURCE_CERTIFICATE");
  const parsed = parts.map((v) => new X509Certificate(v));
  if (
    parsed.some(
      (c) =>
        Date.parse(c.validFrom) > Date.now() ||
        Date.parse(c.validTo) <= Date.now(),
    )
  )
    throw Error("M9_SOURCE_CERTIFICATE_TIME");
  if (p.engine === "mongodb") {
    if (parsed.some((c) => !c.ca)) throw Error("M9_SOURCE_CA");
  } else if (parsed.length !== 1 || !parsed[0]!.checkIP(p.ip))
    throw Error("M9_SOURCE_PIN_IP");
}
type Options = {
  root: string;
  binding?: Awaited<ReturnType<typeof rootGuard>>;
  profileFile: string;
  client: string;
  current: () => boolean;
  signal: AbortSignal;
  approve: (review: {
    phase: "dns" | "connect";
    digest: string;
    details: unknown;
    expiresAt: number;
  }) => Promise<boolean>;
  password: (key: string) => Promise<string | undefined>;
};
export async function captureM9Source(o: Options) {
  const guard = o.binding ?? (await rootGuard(o.root));
  if (guard.selected !== resolve(o.root)) throw Error("SOURCE_ROOT_MISMATCH");
  await guard.verify();
  const deadline = Date.now() + 60000;
  const raw = await readLocalJson(guard.selected, o.profileFile, 8192),
    p = parseM9Source(raw.value);
  sourceIp(p.ip);
  if (!isIP(p.ip) || process.platform !== "linux")
    throw Error("M9_SOURCE_PLATFORM");
  const profileSha256 = hash(raw.bytes),
    certPath = join(guard.selected, p.certificateFile);
  const cert = await readBounded(certPath, 65536);
  if (hash(cert) !== p.certificateSha256)
    throw Error("M9_SOURCE_CERTIFICATE_CHANGED");
  validateM9Certificate(cert, p);
  const active = async () => {
    if (!o.current() || o.signal.aborted || Date.now() >= deadline)
      throw Error("M9_SOURCE_CANCELLED");
    await guard.verify();
    if (
      hash((await readLocalJson(guard.selected, o.profileFile, 8192)).bytes) !==
        profileSha256 ||
      hash(await readBounded(certPath, 65536)) !== p.certificateSha256
    )
      throw Error("M9_SOURCE_CHANGED");
    await guard.verify();
  };
  await trustedClient(o.client, p.clientSha256);
  const details = {
    engine: p.engine,
    version: p.version,
    ip: p.ip,
    port: p.port,
    scope: p.scope,
    database: p.database,
    role: p.role,
    profileSha256,
    certificateSha256: p.certificateSha256,
    clientSha256: p.clientSha256,
    workspaceSha256: guard.identitySha256,
    tls:
      p.engine === "mongodb"
        ? "ca-ip-validation"
        : "strict-exact-certificate-ip-pin",
    metadataOnly: true,
    expiresAt: deadline,
  };
  const binding = hash(JSON.stringify(details));
  if (
    !(await o.approve({
      phase: "connect",
      digest: binding,
      details: structuredClone(details),
      expiresAt: deadline,
    }))
  )
    throw Error("M9_SOURCE_DENIED");
  await active();
  const password = m9SourcePassword(
    await o.password(m9CredentialKey(guard.selected, p)),
  );
  await active();
  const dir = await mkdtemp(join(tmpdir(), "persistivo-m9-source-"));
  try {
    const localCertificate = join(dir, "certificate.pem");
    await writeFile(localCertificate, cert, { mode: 0o600, flag: "wx" });
    // Noninteractive mongosh settings preseeded in a fresh private home.
    const configDir = join(dir, ".mongodb", "mongosh");
    await mkdir(configDir, { recursive: true, mode: 0o700 });
    await writeFile(
      join(configDir, "config"),
      JSON.stringify({
        enableTelemetry: false,
        disableLogging: true,
        updateURL: "",
        disableSchemaSampling: true,
        browser: false,
      }),
      { mode: 0o600, flag: "wx" },
    );
    // mongosh cannot open /dev/stdin when Node hands it a socket, so its
    // credential-free program is a private file; sqlcmd reads stdin.
    const mongoProgram = join(dir, "metadata.js");
    if (p.engine === "mongodb")
      await writeFile(mongoProgram, mongoMetadataProgram(p, localCertificate), {
        mode: 0o600,
        flag: "wx",
      });
    const stdin = p.engine === "mongodb" ? "" : sqlServerMetadataProgram(p);
    const args =
      p.engine === "mongodb"
        ? ["--nodb", "--norc", "--quiet", "--file", mongoProgram]
        : sqlServerMetadataArgs(p, localCertificate);
    const authority = await sourceReadOnly(binding, async () => {
      await active();
      await trustedClient(o.client, p.clientSha256);
      if (
        hash(await readBounded(localCertificate, 65536)) !== p.certificateSha256
      )
        throw Error("M9_SOURCE_CERTIFICATE_CHANGED");
    });
    const output = await readSource(
      authority,
      binding,
      () =>
        new Promise<Buffer>((ok, fail) => {
          const child = execFile(
            o.client,
            args,
            {
              cwd: dir,
              env: {
                PATH: "/usr/bin:/bin",
                HOME: dir,
                XDG_CONFIG_HOME: dir,
                XDG_CACHE_HOME: dir,
                LANG: "C.UTF-8",
                LC_ALL: "C.UTF-8",
                ...(p.engine === "sqlserver"
                  ? { SQLCMDPASSWORD: password }
                  : { [M9_MONGO_PASSWORD_ENV]: password }),
              },
              shell: false,
              signal: o.signal,
              timeout: Math.max(1, Math.min(30000, deadline - Date.now())),
              killSignal: "SIGKILL",
              maxBuffer: 1024 * 1024,
              encoding: "buffer",
            },
            (error, stdout) =>
              error ? fail(Error("M9_SOURCE_NATIVE_BLOCKED")) : ok(stdout),
          );
          child.stdin?.on("error", () => {});
          child.stdin?.end(stdin);
        }),
    );
    await active();
    const value = parseStrictJson(decodeM9NativeOutput(output, p.engine));
    const snapshot =
      p.engine === "mongodb"
        ? normalizeM9Mongo(value, p)
        : normalizeM9SqlServer(value, p, true);
    const report = {
      kind: "m9-source-capture",
      engine: p.engine,
      version: p.version,
      profileSha256,
      snapshot,
      readOnlyVerified: true,
      tls: details.tls,
      coverage: "partial",
      release: "INCONCLUSIVE",
      executable: false,
      ...(p.engine === "mongodb"
        ? {
            documentAnalysis: analyzeMongoDocuments(
              value,
              snapshot.scopeSha256,
            ),
          }
        : {}),
    };
    if (Buffer.byteLength(JSON.stringify(report) + "\n") > 1024 * 1024)
      throw Error("M9_SOURCE_OUTPUT_LIMIT");
    await active();
    return report;
  } finally {
    cert.fill(0);
    await rm(dir, { recursive: true, force: true });
  }
}
