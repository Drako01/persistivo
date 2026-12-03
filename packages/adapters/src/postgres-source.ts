import { sourceReadOnly, readSource } from "./runtime-authority.js";
import { createHash, X509Certificate } from "node:crypto";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { execFile } from "node:child_process";
import { lstat, realpath, mkdtemp, writeFile, rm } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  captureScope,
  importCatalogCapture,
  normalizePostgresReviewSnapshot,
} from "../../core/src/catalog-capture.js";
import {
  exactRecord,
  boundedInteger,
  sha256,
} from "../../core/src/rehearsal-contract.js";
import { parseStrictJson } from "../../core/src/strict-json.js";
import { rootGuard } from "./runtime-journal-store.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { postgresSourceProgram } from "./postgres-source-program.js";
const hash = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
const blocked4 = new BlockList(),
  blocked6 = new BlockList();
for (const [a, n] of [
  ["0.0.0.0", 8],
  ["169.254.0.0", 16],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  blocked4.addSubnet(a, n, "ipv4");
for (const a of ["100.100.100.200", "168.63.129.16"])
  blocked4.addAddress(a, "ipv4");
for (const [a, n] of [
  ["fe80::", 10],
  ["ff00::", 8],
  ["::ffff:0:0", 96],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["2002::", 16],
  ["::", 96],
] as const)
  blocked6.addSubnet(a, n, "ipv6");
blocked6.addAddress("fd00:ec2::254", "ipv6");
function fail(): never {
  throw Error("POSTGRES_SOURCE_BLOCKED");
}
function name(v: unknown) {
  if (typeof v !== "string" || !/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(v))
    return fail();
  return v;
}
export function sourceIp(v: unknown) {
  if (typeof v !== "string" || v.includes("%")) return fail();
  const family = isIP(v);
  if (!family) return fail();
  if (family === 6 && v === "::1") return v;
  if (family === 4 ? blocked4.check(v, "ipv4") : blocked6.check(v, "ipv6"))
    return fail();
  return v;
}
function hostname(v: unknown) {
  if (typeof v !== "string" || v.length > 253) return fail();
  if (isIP(v)) return sourceIp(v);
  if (
    !v
      .split(".")
      .every((x) =>
        /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(x),
      ) ||
    /^[0-9.]+$/.test(v)
  )
    return fail();
  return v.toLowerCase();
}
function leaf(v: unknown) {
  if (typeof v !== "string" || !/^[a-zA-Z0-9_-]{1,80}\.pem$/.test(v))
    return fail();
  return v;
}
export function parseSourceProfile(input: unknown) {
  const p = exactRecord(input, [
    "schemaVersion",
    "kind",
    "host",
    "ip",
    "port",
    "database",
    "role",
    "scope",
    "version",
    "caFile",
    "caSha256",
    "clientSha256",
  ]);
  if (
    p.schemaVersion !== 1 ||
    p.kind !== "postgresql-metadata-source" ||
    typeof p.version !== "string" ||
    !/^16\.(0|[1-9]\d?)$/.test(p.version)
  )
    return fail();
  const host = hostname(p.host),
    ip = sourceIp(p.ip);
  if (isIP(host) && host !== ip) return fail();
  return {
    host,
    ip,
    port: boundedInteger(p.port, 1, 65535),
    database: name(p.database),
    role: name(p.role),
    scope: captureScope(p.scope),
    version: p.version,
    versionNumber: 160000 + Number(p.version.split(".")[1]),
    caFile: leaf(p.caFile),
    caSha256: sha256(p.caSha256),
    clientSha256: sha256(p.clientSha256),
  };
}
export type SourceProfile = ReturnType<typeof parseSourceProfile>;
export function postgresCredentialKey(root: string, p: SourceProfile) {
  return (
    "persistivo.source." +
    hash(
      JSON.stringify({
        root,
        host: p.host,
        ip: p.ip,
        port: p.port,
        database: p.database,
        role: p.role,
        caSha256: p.caSha256,
      }),
    )
  );
}
export type SourceDns = (host: string) => Promise<readonly string[]>;
const dns: SourceDns = async (host) =>
  (await lookup(host, { all: true, verbatim: true })).map((x) => x.address);
export async function resolveSource(
  profile: SourceProfile,
  resolveDns: SourceDns = dns,
) {
  if (isIP(profile.host)) return [sourceIp(profile.host)];
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      resolveDns(profile.host),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error("SOURCE_DNS_TIMEOUT")), 5000);
      }),
    ]);
    if (!Array.isArray(result) || result.length < 1 || result.length > 16)
      return fail();
    const addresses = [...new Set(result.map(sourceIp))].sort();
    if (!addresses.includes(profile.ip)) return fail();
    return addresses;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
export function sourcePasswordLine(profile: SourceProfile, password: string) {
  if (
    typeof password !== "string" ||
    !password.length ||
    password.length > 1024 ||
    /[\r\n\0]/.test(password)
  )
    return fail();
  const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/:/g, "\\:");
  return (
    [
      profile.host,
      String(profile.port),
      profile.database,
      profile.role,
      password,
    ]
      .map(esc)
      .join(":") + "\n"
  );
}
export function sourceArguments(profile: SourceProfile) {
  return [
    "-X",
    "-w",
    "-q",
    "-A",
    "-t",
    "-v",
    "ON_ERROR_STOP=1",
    "-v",
    "scope=" + profile.scope,
    "-v",
    "role=" + profile.role,
    "-v",
    "database=" + profile.database,
    "-v",
    "address=" + profile.ip,
    "-v",
    "port=" + profile.port,
    "-v",
    "version=" + profile.versionNumber,
    "-f",
    "-",
  ];
}
export function sourceEnvironment(profile: SourceProfile, dir: string) {
  return {
    PATH: "",
    HOME: dir,
    USERPROFILE: dir,
    APPDATA: dir,
    LANG: "C",
    LC_ALL: "C",
    PGHOST: profile.host,
    PGHOSTADDR: profile.ip,
    PGPORT: String(profile.port),
    PGDATABASE: profile.database,
    PGUSER: profile.role,
    PGPASSFILE: join(dir, "pgpass"),
    PGSSLMODE: "verify-full",
    PGSSLROOTCERT: join(dir, "root.pem"),
    PGSSLMINPROTOCOLVERSION: "TLSv1.2",
    PGGSSENCMODE: "disable",
    PGCONNECT_TIMEOUT: "5",
    PGAPPNAME: "persistivo-metadata",
    PGOPTIONS:
      "-c default_transaction_read_only=on -c statement_timeout=10000 -c lock_timeout=2000 -c search_path=pg_catalog",
    ...(process.platform === "win32" && process.env.SystemRoot
      ? { SystemRoot: process.env.SystemRoot }
      : {}),
  };
}
function caBundle(bytes: Buffer) {
  const pem = new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    certs = pem.match(
      /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,
    );
  if (
    !certs?.length ||
    certs.length > 16 ||
    pem
      .replace(
        /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,
        "",
      )
      .trim()
  )
    return fail();
  for (const cert of certs) {
    const parsed = new X509Certificate(cert);
    if (!parsed.ca) return fail();
  }
}
export function sourceCaptureResult(raw: string, profile: SourceProfile) {
  if (Buffer.byteLength(raw) > 5 * 1024 * 1024) return fail();
  const input = parseStrictJson(raw.trim());
  if (
    !input ||
    typeof input !== "object" ||
    (input as { schemaVersion?: unknown }).schemaVersion !== 1
  )
    return fail();
  const parsed = importCatalogCapture(input);
  if (
    parsed.serverVersionNum !== profile.versionNumber ||
    parsed.snapshot.scope.length !== 1 ||
    parsed.snapshot.scope[0] !== profile.scope
  )
    return fail();
  // Derived from the exact profile approved for the read-only TLS connection.
  // It identifies the connection scope, not a cryptographic server attestation.
  const sourceSha256 = hash(
    JSON.stringify([
      "postgresql-source-v2",
      profile.host,
      profile.ip,
      profile.port,
      profile.database,
      profile.role,
      profile.scope,
      profile.caSha256,
    ]),
  );
  const capture = { ...input, schemaVersion: 2, sourceSha256 };
  if (Buffer.byteLength(JSON.stringify(capture)) > 5 * 1024 * 1024)
    return fail();
  const snapshot = normalizePostgresReviewSnapshot(capture);
  return {
    capture,
    summary: {
      kind: "live-postgresql-metadata" as const,
      version: parsed.snapshot.engine.version,
      objects: parsed.objects,
      tables: parsed.snapshot.tables.length,
      columns: parsed.snapshot.tables.reduce((n, t) => n + t.columns.length, 0),
      indexes: parsed.snapshot.tables.reduce((n, t) => n + t.indexes.length, 0),
      constraints: parsed.snapshot.tables.reduce(
        (n, t) => n + t.constraints.length,
        0,
      ),
      omitted: parsed.omitted,
      normalizedSha256: hash(JSON.stringify(snapshot)),
      sourceSha256,
      readOnlyVerified: true,
      tls: "verify-full" as const,
      release: "INCONCLUSIVE" as const,
      executable: false as const,
    },
  };
}
type Review = {
  phase: "dns" | "connect";
  digest: string;
  details: unknown;
  expiresAt: number;
};
type SourceOptions = {
  root: string;
  profileFile: string;
  client: string;
  current: () => boolean;
  signal: AbortSignal;
  approve: (review: Review) => Promise<boolean>;
  password: (key: string) => Promise<string | undefined>;
};
export async function capturePostgresSource(options: SourceOptions) {
  const { selected, verify } = await rootGuard(options.root);
  const checked = async () => {
    await verify();
    const raw = await readLocalJson(selected, options.profileFile, 8192),
      profile = parseSourceProfile(raw.value),
      path = join(selected, profile.caFile);
    if ((await realpath(path)) !== path) return fail();
    const ca = await readBounded(path, 65536);
    if (hash(ca) !== profile.caSha256) return fail();
    caBundle(ca);
    if (
      !isAbsolute(options.client) ||
      resolve(options.client) !== options.client ||
      (await realpath(options.client)) !== options.client
    )
      return fail();
    const rel = relative(selected, options.client);
    if (!rel.startsWith("..") && !isAbsolute(rel)) return fail();
    const st = await lstat(options.client);
    if (
      !st.isFile() ||
      st.isSymbolicLink() ||
      (process.platform !== "win32" &&
        (st.uid !== 0 || (st.mode & 0o022) !== 0))
    )
      return fail();
    if (
      hash(await readBounded(options.client, 5 * 1024 * 1024)) !==
      profile.clientSha256
    )
      return fail();
    return { profile, ca, profileSha256: hash(raw.bytes) };
  };
  const start = await checked(),
    deadline = Date.now() + 60000,
    programSha256 = hash(postgresSourceProgram);
  const current = () =>
    options.current() && !options.signal.aborted && Date.now() < deadline;
  const review = async (phase: Review["phase"], details: unknown) => {
    const digest = hash(JSON.stringify(details));
    if (
      !current() ||
      !(await options.approve({
        phase,
        digest,
        details,
        expiresAt: deadline,
      })) ||
      !current()
    )
      return fail();
  };
  const p = start.profile;
  await review("dns", {
    host: p.host,
    ip: p.ip,
    profileSha256: start.profileSha256,
    expiresAt: deadline,
  });
  const addresses = await resolveSource(p);
  await review("connect", {
    host: p.host,
    ip: p.ip,
    port: p.port,
    database: p.database,
    role: p.role,
    scope: p.scope,
    version: p.version,
    addresses,
    caSha256: p.caSha256,
    clientSha256: p.clientSha256,
    profileSha256: start.profileSha256,
    programSha256,
    tls: "verify-full",
    expiresAt: deadline,
  });
  const key = postgresCredentialKey(selected, p);
  let password = await options.password(key);
  if (!current() || !password) return fail();
  let dir: string | undefined;
  try {
    const again = await checked();
    if (
      !current() ||
      again.profileSha256 !== start.profileSha256 ||
      JSON.stringify(await resolveSource(p)) !== JSON.stringify(addresses) ||
      !current()
    )
      return fail();
    dir = await mkdtemp(join(tmpdir(), "persistivo-source-"));
    await writeFile(join(dir, "root.pem"), start.ca, {
      mode: 0o600,
      flag: "wx",
    });
    await writeFile(join(dir, "pgpass"), sourcePasswordLine(p, password), {
      mode: 0o600,
      flag: "wx",
    });
    password = undefined;
    if (!current() || (await checked()).profileSha256 !== start.profileSha256)
      return fail();
    const work = dir,
      signal = AbortSignal.any([
        options.signal,
        AbortSignal.timeout(
          Math.max(1, Math.min(20000, deadline - Date.now())),
        ),
      ]);
    const binding = hash(
      JSON.stringify([start.profileSha256, programSha256, addresses]),
    );
    const authority = await sourceReadOnly(binding, async () => {
      if (
        !current() ||
        (await checked()).profileSha256 !== start.profileSha256 ||
        JSON.stringify(await resolveSource(p)) !== JSON.stringify(addresses) ||
        !current()
      )
        return fail();
    });
    const stdout = await readSource(
      authority,
      binding,
      () =>
        new Promise<string>((ok, no) => {
          const child = execFile(
            options.client,
            sourceArguments(p),
            {
              cwd: work,
              env: sourceEnvironment(p, work),
              shell: false,
              windowsHide: true,
              timeout: 20000,
              killSignal: "SIGKILL",
              maxBuffer: 5 * 1024 * 1024,
              encoding: "utf8",
              signal,
            },
            (error, out, stderr) =>
              error || stderr.trim()
                ? no(Error("POSTGRES_SOURCE_BLOCKED"))
                : ok(out),
          );
          child.stdin?.on("error", () => {});
          child.stdin?.end(postgresSourceProgram);
        }),
    );
    if (
      !current() ||
      (await checked()).profileSha256 !== start.profileSha256 ||
      JSON.stringify(await resolveSource(p)) !== JSON.stringify(addresses)
    )
      return fail();
    return sourceCaptureResult(stdout, p);
  } finally {
    password = undefined;
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}
