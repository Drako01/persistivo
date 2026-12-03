import {
  one,
  record,
  ownsContainer,
  type OwnedTarget,
} from "./docker-inspection.js";
import type { RelationalPlan } from "./relational-plan.js";
export type ServerFamily = "mysql" | "mariadb";
export const serverMounts = {
  "/var/lib/mysql":
    "rw,noexec,nosuid,nodev,size=536870912,uid=999,gid=999,mode=0700",
  "/run/mysqld":
    "rw,noexec,nosuid,nodev,size=16777216,uid=999,gid=999,mode=0700",
  "/tmp": "rw,noexec,nosuid,nodev,size=33554432,uid=999,gid=999,mode=0700",
} as const;
const shared =
  " --no-defaults --datadir=/var/lib/mysql --socket=/run/mysqld/mysqld.sock --pid-file=/run/mysqld/server.pid --skip-networking --skip-log-bin --local-infile=0 --innodb-buffer-pool-size=64M --max-connections=8 --innodb-lock-wait-timeout=2 --lock-wait-timeout=2 --character-set-server=utf8mb4 --collation-server=utf8mb4_bin --log-error=/tmp/server.log";
const mysqlStartup =
  "mysqld --no-defaults --initialize-insecure --datadir=/var/lib/mysql --innodb-buffer-pool-size=64M --innodb-redo-log-capacity=64M --log-error=/tmp/init.log; exec mysqld" +
  shared +
  " --mysqlx=0 --secure-file-priv=NULL --innodb-redo-log-capacity=64M";
const mariaStartup =
  "mariadb-install-db --no-defaults --auth-root-authentication-method=normal --skip-test-db --datadir=/var/lib/mysql --basedir=/usr >/tmp/init.log 2>&1; exec mariadbd" +
  shared +
  " --secure-file-priv=/run/mysqld --innodb-log-file-size=64M";
export function serverPolicy(
  plan: Pick<RelationalPlan, "engine" | "version">,
  digest: string,
) {
  if (!/^sha256:[a-f0-9]{64}$/.test(digest))
    throw Error("SERVER_IMAGE_DIGEST_REQUIRED");
  const family = plan.engine;
  if (family !== "mysql" && family !== "mariadb")
    throw Error("SERVER_ENGINE_UNSUPPORTED");
  if (
    !(family === "mysql" ? /^8\.4\.\d{1,3}$/ : /^11\.4\.\d{1,3}$/).test(
      plan.version,
    )
  )
    throw Error("SERVER_VERSION_UNSUPPORTED");
  return {
    family,
    version: plan.version,
    image: "docker.io/library/" + family + "@" + digest,
    digest,
    client: family === "mysql" ? "mysql" : "mariadb",
    dump: family === "mysql" ? "mysqldump" : "mariadb-dump",
    startup: family === "mysql" ? mysqlStartup : mariaStartup,
  } as const;
}
export type ServerPolicy = ReturnType<typeof serverPolicy>;
export function inspectServerImage(raw: unknown, p: ServerPolicy) {
  const image = one(raw),
    cfg = record(image.Config),
    volumes =
      cfg.Volumes === null || cfg.Volumes === undefined
        ? []
        : Object.keys(record(cfg.Volumes));
  const refs = [
    p.image,
    p.family + "@" + p.digest,
    "library/" + p.family + "@" + p.digest,
  ];
  if (
    typeof image.Id !== "string" ||
    !/^sha256:[a-f0-9]{64}$/.test(image.Id) ||
    image.Os !== "linux" ||
    !["amd64", "arm64"].includes(String(image.Architecture)) ||
    !Array.isArray(image.RepoDigests) ||
    !image.RepoDigests.some((v) => refs.includes(String(v))) ||
    volumes.some((v) => v !== "/var/lib/mysql")
  )
    throw Error("SERVER_IMAGE_UNVERIFIED");
  return image.Id;
}
export function serverCreateArgs(
  p: ServerPolicy,
  imageId: string,
  nonce: string,
) {
  if (!/^sha256:[a-f0-9]{64}$/.test(imageId) || !/^[a-f0-9]{32}$/.test(nonce))
    throw Error("SERVER_TARGET_ID");
  return [
    "container",
    "create",
    "--pull",
    "never",
    "--name",
    "persistivo-" + nonce,
    "--label",
    "com.armotusitio.persistivo.owner=" + nonce,
    "--network",
    "none",
    "--read-only",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "--user",
    "999:999",
    "--ipc",
    "private",
    "--cgroupns",
    "private",
    "--cpus",
    "1",
    "--memory",
    "768m",
    "--memory-swap",
    "768m",
    "--pids-limit",
    "128",
    "--shm-size",
    "16m",
    "--log-driver",
    "none",
    "--restart",
    "no",
    ...Object.entries(serverMounts).flatMap(([path, opts]) => [
      "--tmpfs",
      path + ":" + opts,
    ]),
    "--entrypoint",
    "/bin/sh",
    imageId,
    "-ec",
    p.startup,
  ];
}
const empty = (v: unknown) =>
  v === null ||
  v === undefined ||
  (Array.isArray(v) && v.length === 0) ||
  (!!v && typeof v === "object" && Object.keys(v).length === 0);
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
export function verifyServerTarget(
  raw: unknown,
  t: OwnedTarget,
  p: ServerPolicy,
) {
  const d = one(raw),
    c = record(d.Config),
    h = record(d.HostConfig),
    n = record(d.NetworkSettings),
    tmp = record(h.Tmpfs);
  const mounts =
    Array.isArray(d.Mounts) &&
    d.Mounts.every((v) => {
      const m = record(v);
      return (
        m.Type === "tmpfs" && Object.hasOwn(serverMounts, String(m.Destination))
      );
    });
  const ports =
    n.Ports === null ||
    n.Ports === undefined ||
    Object.values(record(n.Ports)).every((v) => v === null);
  if (
    !ownsContainer(raw, t) ||
    c.User !== "999:999" ||
    !same(c.Entrypoint, ["/bin/sh"]) ||
    !same(c.Cmd, ["-ec", p.startup]) ||
    h.NetworkMode !== "none" ||
    !Object.keys(record(n.Networks)).every((v) => v === "none") ||
    !ports ||
    !empty(h.PortBindings) ||
    h.PublishAllPorts !== false ||
    !empty(h.ExtraHosts) ||
    h.ReadonlyRootfs !== true ||
    h.Privileged !== false ||
    !same(h.CapDrop, ["ALL"]) ||
    !empty(h.CapAdd) ||
    !(
      same(h.SecurityOpt, ["no-new-privileges"]) ||
      same(h.SecurityOpt, ["no-new-privileges=true"])
    ) ||
    h.PidMode !== "" ||
    h.IpcMode !== "private" ||
    h.UTSMode !== "" ||
    h.CgroupnsMode !== "private" ||
    h.UsernsMode !== "" ||
    !mounts ||
    !empty(h.Binds) ||
    !empty(h.Mounts) ||
    !empty(h.VolumesFrom) ||
    Object.keys(tmp).length !== 3 ||
    Object.entries(serverMounts).some(([path, opts]) => tmp[path] !== opts) ||
    !empty(h.Devices) ||
    !empty(h.DeviceRequests) ||
    !empty(h.DeviceCgroupRules) ||
    h.NanoCpus !== 1000000000 ||
    h.Memory !== 805306368 ||
    h.MemorySwap !== 805306368 ||
    h.PidsLimit !== 128 ||
    h.ShmSize !== 16777216 ||
    h.AutoRemove !== false ||
    record(h.RestartPolicy).Name !== "no" ||
    record(h.LogConfig).Type !== "none"
  )
    throw Error("SERVER_TARGET_ISOLATION");
  return record(d.State).Running === true;
}
export function serverClientArgs(
  p: ServerPolicy,
  id: string,
  role: "root" | "persistivo_runner",
  database: boolean,
  sql?: string,
) {
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error("SERVER_TARGET_ID");
  return [
    "container",
    "exec",
    ...(sql === undefined ? ["-i"] : []),
    id,
    p.client,
    "--no-defaults",
    "--protocol=socket",
    "--socket=/run/mysqld/mysqld.sock",
    "--user=" + role,
    "--batch",
    "--raw",
    "--skip-column-names",
    "--binary-mode",
    "--local-infile=0",
    "--skip-reconnect",
    ...(database ? ["persistivo_fixture"] : []),
    ...(sql === undefined ? [] : ["--execute", sql]),
  ];
}
export function verifyServerProfile(raw: string, p: ServerPolicy) {
  const parts = raw.trim().split("\t");
  const expected = p.family === "mysql" ? p.version : p.version + "-MariaDB";
  if (
    parts.length !== 6 ||
    !(p.family === "mysql"
      ? parts[0] === expected
      : parts[0] === expected || parts[0]?.startsWith(expected + "-")) ||
    parts[1] !== "1" ||
    parts[2] !== "0" ||
    parts[3] !== "InnoDB" ||
    parts[4] !== "utf8mb4" ||
    parts[5] !== "utf8mb4_bin"
  )
    throw Error("SERVER_PROFILE_MISMATCH");
}

export function verifyServerLive(mountInfo: string, cgroup: string) {
  const lines = mountInfo
    .trim()
    .split("\n")
    .map((l) => l.split(" "));
  const root = lines.filter((l) => l[4] === "/");
  if (root.length !== 1 || !root[0]![5]?.split(",").includes("ro"))
    throw Error("SERVER_LIVE_ROOT");
  for (const path of Object.keys(serverMounts)) {
    const matches = lines.filter((l) => l[4] === path);
    if (matches.length !== 1) throw Error("SERVER_LIVE_MOUNTS");
    const m = matches[0]!,
      sep = m.indexOf("-");
    if (
      sep < 6 ||
      m[sep + 1] !== "tmpfs" ||
      !["rw", "nosuid", "nodev", "noexec"].every((v) =>
        m[5]?.split(",").includes(v),
      )
    )
      throw Error("SERVER_LIVE_MOUNTS");
  }
  const limits = cgroup.trim().split("\n"),
    cpu = limits[0]?.split(" ").map(Number) ?? [];
  if (
    limits.length !== 4 ||
    cpu.length !== 2 ||
    !cpu.every(Number.isSafeInteger) ||
    cpu[0] !== cpu[1] ||
    !cpu[1] ||
    limits[1] !== "805306368" ||
    limits[2] !== "0" ||
    limits[3] !== "128"
  )
    throw Error("SERVER_LIVE_BUDGETS");
}

export function verifyServerSessionPolicy(raw: string) {
  const [modes, fk, innodb, metadata, autocommit, ...rest] = raw
    .trim()
    .split("\t");
  if (
    rest.length ||
    modes?.split(",").sort().join(",") !==
      "NO_BACKSLASH_ESCAPES,NO_ENGINE_SUBSTITUTION,STRICT_ALL_TABLES" ||
    fk !== "1" ||
    innodb !== "2" ||
    metadata !== "2" ||
    autocommit !== "1"
  )
    throw Error("SERVER_SESSION_POLICY_MISMATCH");
}
// Client/transport failures are not a proven statement rejection, even with HY000.
export function serverSqlRejectionDetails(stderr: string) {
  const match = /^ERROR (\d+) \(([0-9A-Z]{5})\)(?: at line \d+)?:/m.exec(
    stderr,
  );
  if (
    !match ||
    (Number(match[1]) >= 2000 && Number(match[1]) <= 2999) ||
    /^(08|HYT)/.test(match[2]!)
  )
    return undefined;
  return { sqlState: match[2]!, engineCode: match[1]! };
}
export function serverSqlRejection(stderr: string) {
  return serverSqlRejectionDetails(stderr)?.sqlState;
}
