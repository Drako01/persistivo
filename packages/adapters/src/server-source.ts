import { sourceReadOnly, readSource } from "./runtime-authority.js";
import { createHash, X509Certificate } from "node:crypto";
import { execFile } from "node:child_process";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import {
  lstat,
  realpath,
  mkdtemp,
  writeFile,
  rm,
  open,
} from "node:fs/promises";
import { join, resolve, isAbsolute, relative } from "node:path";
import { tmpdir } from "node:os";
import {
  exactRecord,
  boundedInteger,
  sha256,
} from "../../core/src/rehearsal-contract.js";
import { sourceIp } from "./postgres-source.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import {
  normalizeServerCatalog,
  type ServerCatalogSections,
} from "./relational-catalog-service.js";
const hash = (v: string | Buffer) =>
  createHash("sha256").update(v).digest("hex");
const fail = (): never => {
  throw Error("SERVER_METADATA_BLOCKED");
};
const name = (v: unknown) =>
  typeof v === "string" && /^[a-zA-Z_][a-zA-Z0-9_]{0,47}$/.test(v) ? v : fail();
export function parseServerSource(input: unknown) {
  const p = exactRecord(input, [
    "schemaVersion",
    "kind",
    "engine",
    "version",
    "host",
    "ip",
    "port",
    "scope",
    "role",
    "caFile",
    "caSha256",
    "clientSha256",
  ]);
  if (
    p.schemaVersion !== 1 ||
    p.kind !== "relational-metadata-source" ||
    (p.engine !== "mysql" && p.engine !== "mariadb") ||
    typeof p.version !== "string" ||
    !(p.engine === "mysql" ? /^8\.4\.\d{1,3}$/ : /^11\.4\.\d{1,3}$/).test(
      p.version,
    )
  )
    return fail();
  if (
    typeof p.host !== "string" ||
    p.host.length > 253 ||
    typeof p.caFile !== "string" ||
    !/^[A-Za-z0-9_-]{1,80}\.pem$/.test(p.caFile)
  )
    return fail();
  const ip = sourceIp(p.ip),
    host = p.host.toLowerCase();
  if (
    isIP(host)
      ? sourceIp(host) !== ip
      : !host
          .split(".")
          .every((v) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(v)) ||
        /^[0-9.]+$/.test(host)
  )
    return fail();
  const scope = name(p.scope),
    role = name(p.role);
  if (
    !/^[A-Za-z][A-Za-z0-9]{0,47}$/.test(scope) ||
    ["mysql", "sys", "information_schema", "performance_schema"].includes(
      scope.toLowerCase(),
    ) ||
    role.toLowerCase() === "root"
  )
    return fail();
  return {
    engine: p.engine,
    version: p.version,
    host,
    ip,
    port: boundedInteger(p.port, 1, 65535),
    scope,
    role,
    caFile: p.caFile,
    caSha256: sha256(p.caSha256),
    clientSha256: sha256(p.clientSha256),
  } as const;
}
export type ServerSource = ReturnType<typeof parseServerSource>;
export function serverCredentialKey(root: string, p: ServerSource) {
  return (
    "persistivo.relational." +
    hash(
      JSON.stringify([
        root,
        p.engine,
        p.ip,
        p.port,
        p.scope,
        p.role,
        p.caSha256,
      ]),
    )
  );
}
type Review = {
  phase: "dns" | "connect";
  digest: string;
  details: unknown;
  expiresAt: number;
};
async function resolveSource(p: ServerSource) {
  if (isIP(p.host)) return [p.ip];
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const entries = await Promise.race([
      lookup(p.host, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error("SOURCE_DNS_TIMEOUT")), 5000);
      }),
    ]);
    if (!entries.length || entries.length > 16) return fail();
    const addresses = [
      ...new Set(entries.map((e) => sourceIp(e.address))),
    ].sort();
    if (!addresses.includes(p.ip)) return fail();
    return addresses;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
function q(s: string) {
  return "'" + s + "'";
}
const quoteOption = (s: string) =>
  '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
export function serverSourceOptions(p: ServerSource, password: string) {
  if (
    typeof password !== "string" ||
    !password.length ||
    password.length > 1024 ||
    /[\r\n\0]/.test(password)
  )
    return fail();
  return (
    "[client]\nuser=" + p.role + "\npassword=" + quoteOption(password) + "\n"
  );
}
export function serverSourceArguments(p: ServerSource, dir: string) {
  // Connect only to the approved numeric IP. Certificate identity must match this IP;
  // DNS is never resolved by the client, and a DNS-only certificate fails closed.
  return [
    "--defaults-file=" + join(dir, "client.cnf"),
    "--protocol=TCP",
    "--host=" + p.ip,
    "--port=" + p.port,
    "--ssl-ca=" + join(dir, "root.pem"),
    ...(p.engine === "mysql"
      ? ["--ssl-mode=VERIFY_IDENTITY", "--tls-version=TLSv1.2,TLSv1.3"]
      : ["--ssl", "--ssl-verify-server-cert", "--tls-version=TLSv1.2,TLSv1.3"]),
    "--connect-timeout=5",
    "--batch",
    "--raw",
    "--skip-column-names",
    "--binary-mode",
    "--local-infile=0",
  ];
}
const sections = [
  "tables",
  "columns",
  "constraints",
  "indexes",
  "foreignKeys",
  "rules",
] as const;
export function serverSourceProgram(p: ServerSource) {
  const scope = q(p.scope),
    where = "TABLE_SCHEMA=" + scope;
  const h = (c: string) =>
    "COALESCE(HEX(CAST(" + c + " AS CHAR CHARACTER SET utf8mb4)),'NULL')";
  const select = (
    fields: string[],
    table: string,
    condition: string,
    order: string,
  ) =>
    "SELECT " +
    fields.map(h).join(",") +
    " FROM information_schema." +
    table +
    " WHERE " +
    condition +
    " ORDER BY " +
    order +
    " LIMIT 10001;";
  const tag = (s: string) => "SELECT 'persistivo_" + s + "';\n";
  return (
    "SET SESSION TRANSACTION READ ONLY;\nSTART TRANSACTION READ ONLY;\n" +
    tag("profile") +
    "SELECT VERSION(),CURRENT_USER(),@@port,@@" +
    (p.engine === "mysql" ? "transaction_read_only" : "tx_read_only") +
    ";\n" +
    tag("tls") +
    "SHOW SESSION STATUS WHERE Variable_name IN ('Ssl_cipher','Ssl_version');\n" +
    tag("grants") +
    "SHOW GRANTS FOR CURRENT_USER();\n" +
    tag("tables") +
    select(
      ["TABLE_NAME", "ENGINE", "TABLE_COLLATION", "TABLE_TYPE"],
      "TABLES",
      where + " AND TABLE_TYPE='BASE TABLE'",
      "TABLE_NAME",
    ) +
    "\n" +
    tag("columns") +
    select(
      [
        "TABLE_NAME",
        "COLUMN_NAME",
        "ORDINAL_POSITION",
        "COLUMN_TYPE",
        "IS_NULLABLE",
        "COLUMN_DEFAULT",
        "COLUMN_KEY",
        "COLLATION_NAME",
        "EXTRA",
        "CHARACTER_SET_NAME",
      ],
      "COLUMNS",
      where +
        " AND TABLE_NAME IN (SELECT TABLE_NAME FROM information_schema.TABLES WHERE " +
        where +
        " AND TABLE_TYPE='BASE TABLE')",
      "TABLE_NAME,ORDINAL_POSITION",
    ) +
    "\n" +
    tag("constraints") +
    select(
      ["TABLE_NAME", "CONSTRAINT_NAME", "CONSTRAINT_TYPE"],
      "TABLE_CONSTRAINTS",
      where,
      "TABLE_NAME,CONSTRAINT_NAME",
    ) +
    "\n" +
    tag("indexes") +
    select(
      [
        "TABLE_NAME",
        "INDEX_NAME",
        "NON_UNIQUE",
        "SEQ_IN_INDEX",
        "COLUMN_NAME",
        "COLLATION",
        "INDEX_TYPE",
        "SUB_PART",
        p.engine === "mysql" ? "IS_VISIBLE" : "IGNORED",
      ],
      "STATISTICS",
      where,
      "TABLE_NAME,INDEX_NAME,SEQ_IN_INDEX",
    ) +
    "\n" +
    tag("foreignKeys") +
    select(
      [
        "TABLE_NAME",
        "CONSTRAINT_NAME",
        "COLUMN_NAME",
        "ORDINAL_POSITION",
        "REFERENCED_TABLE_SCHEMA",
        "REFERENCED_TABLE_NAME",
        "REFERENCED_COLUMN_NAME",
      ],
      "KEY_COLUMN_USAGE",
      where + " AND REFERENCED_TABLE_NAME IS NOT NULL",
      "TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION",
    ) +
    "\n" +
    tag("rules") +
    select(
      ["TABLE_NAME", "CONSTRAINT_NAME", "UPDATE_RULE", "DELETE_RULE"],
      "REFERENTIAL_CONSTRAINTS",
      "CONSTRAINT_SCHEMA=" + scope,
      "TABLE_NAME,CONSTRAINT_NAME",
    ) +
    "\n" +
    tag("end") +
    "ROLLBACK;\n"
  );
}
function decode(v: string) {
  if (v === "NULL") return v;
  if (!/^(?:[A-Fa-f0-9]{2})*$/.test(v) || v.length > 131072) return fail();
  return new TextDecoder("utf-8", { fatal: true }).decode(
    Buffer.from(v, "hex"),
  );
}
export function parseServerSourceResult(raw: string, p: ServerSource) {
  if (Buffer.byteLength(raw) > 5 * 1024 * 1024) return fail();
  const tags = ["profile", "tls", "grants", ...sections, "end"],
    groups = new Map<string, string[]>();
  let index = -1;
  for (const line of raw.trimEnd().split(/\r?\n/)) {
    if (line.startsWith("persistivo_")) {
      if (line !== "persistivo_" + tags[++index]) return fail();
      groups.set(tags[index]!, []);
    } else {
      if (index < 0 || index === tags.length - 1) return fail();
      groups.get(tags[index]!)!.push(line);
    }
  }
  if (index !== tags.length - 1) return fail();
  const profile = groups.get("profile")!;
  if (profile.length !== 1) return fail();
  const [version, account, port, readOnly, ...extra] = profile[0]!.split("\t");
  if (
    extra.length ||
    !version ||
    !account ||
    port !== String(p.port) ||
    readOnly !== "1" ||
    !(p.engine === "mysql"
      ? version === p.version
      : version === p.version + "-MariaDB" ||
        version.startsWith(p.version + "-MariaDB-")) ||
    !account.startsWith(p.role + "@")
  )
    return fail();
  const tls = new Map(
    groups.get("tls")!.map((line) => {
      const v = line.split("\t");
      return [v[0]!, v[1] ?? ""];
    }),
  );
  if (
    !tls.get("Ssl_cipher") ||
    !["TLSv1.2", "TLSv1.3"].includes(tls.get("Ssl_version") ?? "")
  )
    return fail();
  // REFERENCES gives catalog visibility without granting SELECT/INSERT or schema creation.
  // Reject any role, proxy, grant option, global privileges, or scope other than the approved schema.
  const grants = groups.get("grants")!;
  const tick = String.fromCharCode(96),
    accountPattern =
      "[" +
      tick +
      "']?" +
      p.role +
      "[" +
      tick +
      "']?@[" +
      tick +
      "']?[A-Za-z0-9_.:%-]+[" +
      tick +
      "']?";
  const usage = new RegExp(
    "^GRANT USAGE ON \\*\\.\\* TO " +
      accountPattern +
      "(?: IDENTIFIED BY PASSWORD '\\*[A-Fa-f0-9]{40}')?$",
  );
  const references = new RegExp(
    "^GRANT REFERENCES ON [" +
      tick +
      "]?" +
      p.scope +
      "[" +
      tick +
      "]?\\.\\* TO " +
      accountPattern +
      "$",
  );
  if (
    grants.length !== 2 ||
    grants.filter((v) => usage.test(v)).length !== 1 ||
    grants.filter((v) => references.test(v)).length !== 1
  )
    return fail();
  const widths = [4, 10, 3, 9, 7, 4],
    values = {} as ServerCatalogSections;
  for (const [i, section] of sections.entries()) {
    const lines = groups.get(section)!;
    if (lines.length > 10000) return fail();
    values[section] = lines.map((line) => {
      const row = line.split("\t");
      if (row.length !== widths[i]) return fail();
      return row.map(decode);
    });
  }
  if (!values.tables.length) return fail(); // an empty or invisible source cannot establish effective catalog access
  return {
    snapshot: normalizeServerCatalog(
      p.engine,
      p.version,
      p.scope,
      JSON.stringify([p.ip, p.port, p.scope, p.role, p.caSha256]),
      values,
    ),
    readOnlyVerified: true,
    tls: "ip-identity-verified",
    release: "INCONCLUSIVE" as const,
  };
}
type Options = {
  expectedEngine?: "mysql" | "mariadb";
  root: string;
  binding?: Awaited<ReturnType<typeof rootGuard>>;
  profileFile: string;
  client: string;
  current: () => boolean;
  signal: AbortSignal;
  approve: (r: Review) => Promise<boolean>;
  password: (key: string) => Promise<string | undefined>;
};
async function trustedClientDigest(path: string) {
  const before = await lstat(path, { bigint: true });
  if (
    !before.isFile() ||
    before.isSymbolicLink() ||
    before.nlink < 1n ||
    before.size > 67108864n ||
    before.size === 0n ||
    (process.platform !== "win32" &&
      (before.uid !== 0n || (before.mode & 0o022n) !== 0n))
  )
    return fail();
  const h = await open(path, "r");
  try {
    const stat = await h.stat({ bigint: true });
    if (
      stat.dev !== before.dev ||
      stat.ino !== before.ino ||
      stat.size !== before.size ||
      stat.mtimeNs !== before.mtimeNs
    )
      return fail();
    const sha = createHash("sha256"),
      buf = Buffer.alloc(65536);
    let size = 0;
    for (;;) {
      const n = await h.read(buf, 0, buf.length, null);
      if (!n.bytesRead) break;
      size += n.bytesRead;
      if (size > 67108864) return fail();
      sha.update(buf.subarray(0, n.bytesRead));
    }
    const after = await h.stat({ bigint: true }),
      named = await lstat(path, { bigint: true });
    if (
      BigInt(size) !== before.size ||
      after.size !== before.size ||
      after.mtimeNs !== before.mtimeNs ||
      named.dev !== before.dev ||
      named.ino !== before.ino ||
      named.mtimeNs !== before.mtimeNs ||
      named.mode !== before.mode ||
      named.uid !== before.uid ||
      (await realpath(path)) !== path
    )
      return fail();
    return sha.digest("hex");
  } finally {
    await h.close();
  }
}
// Never expose raw client stderr (it may contain a password, account or object name).
export function serverClientFailure(stderr: string, code: unknown) {
  const sql = /^ERROR (\d{4})\b/m.exec(stderr)?.[1];
  if (sql === "2026" || sql === "2061") return "SERVER_METADATA_BLOCKED_TLS";
  if (sql === "1045" || sql === "1698") return "SERVER_METADATA_BLOCKED_AUTH";
  if (sql === "1044" || sql === "1142" || sql === "1227")
    return "SERVER_METADATA_BLOCKED_PRIVILEGES";
  if (sql === "2002" || sql === "2003" || sql === "2013" || sql === "2006")
    return "SERVER_METADATA_BLOCKED_CONNECTION";
  if (sql === "1054" || sql === "1064" || sql === "1193")
    return "SERVER_METADATA_BLOCKED_CATALOG_COMPATIBILITY";
  if (/unknown (?:option|variable)|unrecognized option/i.test(stderr))
    return "SERVER_METADATA_BLOCKED_CLIENT_OPTIONS";
  if (code === "ABORT_ERR") return "SERVER_METADATA_BLOCKED_CANCELLED";
  return "SERVER_METADATA_BLOCKED_CLIENT";
}
export async function captureServerSource(o: Options) {
  const guard = o.binding ?? (await rootGuard(o.root));
  if (guard.selected !== resolve(o.root)) throw Error("SOURCE_ROOT_MISMATCH");
  await guard.verify();
  const deadline = Date.now() + 60000;
  const current = () =>
    o.current() && !o.signal.aborted && Date.now() < deadline;
  const checked = async () => {
    await guard.verify();
    const raw = await readLocalJson(guard.selected, o.profileFile, 8192),
      p = parseServerSource(raw.value);
    if (o.expectedEngine !== undefined && p.engine !== o.expectedEngine)
      return fail();
    const path = join(guard.selected, p.caFile);
    if ((await realpath(path)) !== path) return fail();
    const ca = await readBounded(path, 65536);
    if (hash(ca) !== p.caSha256) return fail();
    const pem = ca.toString("utf8"),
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
        .trim() ||
      certs.some((c) => !new X509Certificate(c).ca)
    )
      return fail();
    if (
      !isAbsolute(o.client) ||
      resolve(o.client) !== o.client ||
      (await realpath(o.client)) !== o.client
    )
      return fail();
    const rel = relative(guard.selected, o.client),
      st = await lstat(o.client);
    if (
      (!rel.startsWith("..") && !isAbsolute(rel)) ||
      !st.isFile() ||
      st.isSymbolicLink() ||
      (process.platform !== "win32" &&
        (st.uid !== 0 || (st.mode & 0o022) !== 0)) ||
      (await trustedClientDigest(o.client)) !== p.clientSha256
    )
      return fail();
    return { p, ca, profileSha256: hash(raw.bytes) };
  };
  const initial = await checked(),
    p = initial.p,
    program = serverSourceProgram(p);
  const review = async (phase: Review["phase"], details: unknown) => {
    const digest = hash(JSON.stringify(details));
    if (
      !current() ||
      !(await o.approve({ phase, digest, details, expiresAt: deadline })) ||
      !current()
    )
      return fail();
  };
  await review("dns", {
    host: p.host,
    ip: p.ip,
    profileSha256: initial.profileSha256,
    workspaceSha256: guard.identitySha256,
    deadline,
  });
  await guard.verify();
  const addresses = await resolveSource(p);
  await guard.verify();
  await review("connect", {
    engine: p.engine,
    version: p.version,
    host: p.host,
    ip: p.ip,
    port: p.port,
    scope: p.scope,
    role: p.role,
    addresses,
    caSha256: p.caSha256,
    clientSha256: p.clientSha256,
    profileSha256: initial.profileSha256,
    programSha256: hash(program),
    workspaceSha256: guard.identitySha256,
    tls: "numeric-ip-certificate-identity",
    deadline,
  });
  await guard.verify();
  let password = await o.password(serverCredentialKey(guard.selected, p));
  if (!current() || !password) return fail();
  let dir: string | undefined;
  try {
    if (
      (await checked()).profileSha256 !== initial.profileSha256 ||
      JSON.stringify(await resolveSource(p)) !== JSON.stringify(addresses) ||
      !current()
    )
      return fail();
    dir = await mkdtemp(join(tmpdir(), "persistivo-relational-source-"));
    await writeFile(join(dir, "root.pem"), initial.ca, {
      flag: "wx",
      mode: 0o600,
    });
    await writeFile(join(dir, "client.cnf"), serverSourceOptions(p, password), {
      flag: "wx",
      mode: 0o600,
    });
    password = undefined;
    if (!current() || (await checked()).profileSha256 !== initial.profileSha256)
      return fail();
    const work = dir,
      signal = AbortSignal.any([
        o.signal,
        AbortSignal.timeout(
          Math.max(1, Math.min(20000, deadline - Date.now())),
        ),
      ]);
    const binding = hash(
      JSON.stringify([
        guard.identitySha256,
        initial.profileSha256,
        hash(program),
        addresses,
      ]),
    );
    const authority = await sourceReadOnly(binding, async () => {
      if (
        !current() ||
        (await checked()).profileSha256 !== initial.profileSha256 ||
        JSON.stringify(await resolveSource(p)) !== JSON.stringify(addresses) ||
        !current()
      )
        return fail();
    });
    const output = await readSource(
      authority,
      binding,
      () =>
        new Promise<string>((ok, no) => {
          const child = execFile(
            o.client,
            serverSourceArguments(p, work),
            {
              cwd: work,
              env: {
                PATH: "",
                HOME: work,
                USERPROFILE: work,
                APPDATA: work,
                MYSQL_TEST_LOGIN_FILE: join(work, "absent-login.cnf"),
                LANG: "C",
                LC_ALL: "C",
                ...(process.platform === "win32" && process.env.SystemRoot
                  ? { SystemRoot: process.env.SystemRoot }
                  : {}),
              },
              shell: false,
              windowsHide: true,
              signal,
              timeout: 20000,
              maxBuffer: 5 * 1024 * 1024,
              encoding: "utf8",
            },
            (err, stdout, stderr) =>
              err || stderr.trim()
                ? no(Error(serverClientFailure(stderr, err?.code)))
                : ok(stdout),
          );
          child.stdin?.on("error", () => {});
          child.stdin?.end(program);
        }),
    );
    if (
      !current() ||
      (await checked()).profileSha256 !== initial.profileSha256 ||
      JSON.stringify(await resolveSource(p)) !== JSON.stringify(addresses)
    )
      return fail();
    return parseServerSourceResult(output, p);
  } finally {
    password = undefined;
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}
