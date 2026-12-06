import { isM9RehearsalVersion } from "./m9-engine-versions.js";
import {
  one,
  record,
  ownsContainer,
  type OwnedTarget,
} from "./docker-inspection.js";
import { imageId, exactContainerId } from "./runtime-contract.js";

export const sqlServerMounts = {
  "/var/opt/mssql":
    "rw,noexec,nosuid,nodev,size=1610612736,uid=10001,gid=0,mode=0700",
  "/tmp": "rw,noexec,nosuid,nodev,size=134217728,uid=10001,gid=0,mode=0700",
} as const;
const startup =
  'i=0; while [ ! -f /tmp/persistivo-start ]; do i=$((i+1)); [ "$i" -le 60 ] || exit 1; sleep 1; done; IFS= read -r MSSQL_SA_PASSWORD < /tmp/persistivo-start; rm /tmp/persistivo-start; export MSSQL_SA_PASSWORD; exec /opt/mssql/bin/sqlservr';
// The official sqlservr binary carries the file capability cap_net_bind_service=ep;
// exec fails with EPERM unless that single capability stays in the bounding set.
const boundCapability = "NET_BIND_SERVICE";
const boundCapabilityMask = "0000000000000400";
const environment = [
  "ACCEPT_EULA=Y",
  "MSSQL_PID=Developer",
  "MSSQL_MEMORY_LIMIT_MB=1024",
  "HOME=/tmp",
];
const empty = (v: unknown) =>
  v == null ||
  (Array.isArray(v)
    ? v.length === 0
    : typeof v === "object" && Object.keys(v).length === 0);
const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
export function sqlServerRuntimePolicy(version: string, digest: string) {
  if (
    !isM9RehearsalVersion("sqlserver", version) ||
    !/^sha256:[a-f0-9]{64}$/.test(digest)
  )
    throw Error("SQLSERVER_RUNTIME_PROFILE");
  return { version, digest, image: "mcr.microsoft.com/mssql/server@" + digest };
}
export type SqlServerRuntimePolicy = ReturnType<typeof sqlServerRuntimePolicy>;
export function inspectSqlServerImage(raw: unknown, p: SqlServerRuntimePolicy) {
  const d = one(raw),
    c = record(d.Config);
  const volumes = c.Volumes == null ? [] : Object.keys(record(c.Volumes));
  if (
    d.Os !== "linux" ||
    d.Architecture !== "amd64" ||
    !Array.isArray(d.RepoDigests) ||
    !d.RepoDigests.includes(p.image) ||
    volumes.some((v) => v !== "/var/opt/mssql") ||
    !empty(c.Healthcheck)
  )
    throw Error("SQLSERVER_IMAGE_UNVERIFIED");
  return imageId(d.Id);
}
export function sqlServerCreateArgs(image: string, nonce: string) {
  imageId(image);
  if (!/^[a-f0-9]{32}$/.test(nonce)) throw Error("SQLSERVER_NONCE");
  return [
    "container",
    "create",
    "--pull",
    "never",
    "--name",
    "persistivo-mssql-" + nonce,
    "--label",
    "com.armotusitio.persistivo.owner=" + nonce,
    "--network",
    "none",
    "--read-only",
    "--cap-drop",
    "ALL",
    "--cap-add",
    boundCapability,
    "--security-opt",
    "no-new-privileges",
    "--user",
    "10001:0",
    "--ipc",
    "private",
    "--cgroupns",
    "private",
    "--cpus",
    "2",
    "--memory",
    "2g",
    "--memory-swap",
    "2g",
    "--pids-limit",
    "512",
    "--shm-size",
    "16m",
    "--log-driver",
    "none",
    "--restart",
    "no",
    "--no-healthcheck",
    ...environment.flatMap((e) => ["--env", e]),
    ...Object.entries(sqlServerMounts).flatMap(([path, options]) => [
      "--tmpfs",
      path + ":" + options,
    ]),
    "--entrypoint",
    "/bin/sh",
    image,
    "-ec",
    startup,
  ];
}
export function verifySqlServerTarget(raw: unknown, t: OwnedTarget) {
  const d = one(raw),
    c = record(d.Config),
    h = record(d.HostConfig),
    n = record(d.NetworkSettings),
    tmp = record(h.Tmpfs);
  const mounts =
    Array.isArray(d.Mounts) &&
    d.Mounts.every((raw) => {
      const m = record(raw);
      return (
        m.Type === "tmpfs" &&
        Object.hasOwn(sqlServerMounts, String(m.Destination))
      );
    });
  if (
    !ownsContainer(raw, t) ||
    c.User !== "10001:0" ||
    !equal(c.Entrypoint, ["/bin/sh"]) ||
    !equal(c.Cmd, ["-ec", startup]) ||
    !Array.isArray(c.Env) ||
    !environment.every((e) => (c.Env as unknown[]).includes(e)) ||
    c.Env.some(
      (e) =>
        typeof e === "string" &&
        /^(?:SA_PASSWORD|MSSQL_SA_PASSWORD|SQLCMDPASSWORD)=/.test(e),
    ) ||
    !(c.Healthcheck == null || equal(record(c.Healthcheck).Test, ["NONE"])) ||
    h.NetworkMode !== "none" ||
    !Object.keys(record(n.Networks)).every((v) => v === "none") ||
    !(
      n.Ports == null || Object.values(record(n.Ports)).every((v) => v === null)
    ) ||
    !empty(h.PortBindings) ||
    h.PublishAllPorts !== false ||
    !empty(h.ExtraHosts) ||
    h.ReadonlyRootfs !== true ||
    h.Privileged !== false ||
    !equal(h.CapDrop, ["ALL"]) ||
    !(
      equal(h.CapAdd, [boundCapability]) ||
      equal(h.CapAdd, ["CAP_" + boundCapability])
    ) ||
    !(
      equal(h.SecurityOpt, ["no-new-privileges"]) ||
      equal(h.SecurityOpt, ["no-new-privileges=true"])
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
    Object.keys(tmp).length !== Object.keys(sqlServerMounts).length ||
    Object.entries(sqlServerMounts).some(
      ([path, opts]) => tmp[path] !== opts,
    ) ||
    !empty(h.Devices) ||
    !empty(h.DeviceRequests) ||
    !empty(h.DeviceCgroupRules) ||
    h.NanoCpus !== 2000000000 ||
    h.Memory !== 2147483648 ||
    h.MemorySwap !== h.Memory ||
    h.PidsLimit !== 512 ||
    h.ShmSize !== 16777216 ||
    h.AutoRemove !== false ||
    record(h.RestartPolicy).Name !== "no" ||
    record(h.LogConfig).Type !== "none"
  )
    throw Error("SQLSERVER_TARGET_ISOLATION");
  return record(d.State).Running === true;
}
const capability = (status: string, key: string) =>
  new RegExp("^" + key + ":\\s+([0-9a-f]{16})$", "m").exec(status)?.[1];
// Bounding set is exactly NET_BIND_SERVICE; the effective/permitted sets hold
// nothing (shell wrapper) or only that capability (sqlservr file capability).
function capabilitiesWithin(status: string) {
  return (
    capability(status, "CapBnd") === boundCapabilityMask &&
    capability(status, "CapAmb") === "0".repeat(16) &&
    ["CapEff", "CapPrm"].every((key) =>
      ["0".repeat(16), boundCapabilityMask].includes(
        capability(status, key) ?? "",
      ),
    )
  );
}
export function verifySqlServerLive(
  mountInfo: string,
  interfaces: string,
  status: string,
  budgets: string,
) {
  const rows = mountInfo
    .trim()
    .split("\n")
    .map((line) => line.split(" "));
  const root = rows.filter((row) => row[4] === "/");
  if (
    root.length !== 1 ||
    !root[0]![5]?.split(",").includes("ro") ||
    Object.keys(sqlServerMounts).some((path) => {
      const matches = rows.filter((row) => row[4] === path),
        row = matches[0];
      return (
        matches.length !== 1 ||
        !row ||
        row[row.indexOf("-") + 1] !== "tmpfs" ||
        !["rw", "nosuid", "nodev", "noexec"].every((option) =>
          row[5]?.split(",").includes(option),
        )
      );
    }) ||
    interfaces.trim() !== "lo" ||
    !/^Uid:\s+10001\s+10001\s+10001\s+10001$/m.test(status) ||
    !capabilitiesWithin(status) ||
    !/^NoNewPrivs:\s+1$/m.test(status) ||
    !/^Seccomp:\s+2$/m.test(status)
  )
    throw Error("SQLSERVER_LIVE_ISOLATION");
  const lines = budgets.trim().split("\n"),
    cpu = lines[0]?.split(" ").map(Number) ?? [];
  if (
    lines.length !== 4 ||
    cpu.length !== 2 ||
    !cpu.every(Number.isSafeInteger) ||
    !cpu[1] ||
    cpu[0] !== 2 * cpu[1] ||
    lines[1] !== "2147483648" ||
    lines[2] !== "0" ||
    lines[3] !== "512"
  )
    throw Error("SQLSERVER_LIVE_BUDGETS");
}
// Credentials and SQL travel only through stdin. The local self-signed
// certificate exception is restricted to an owned network-none container.
export function sqlServerClientArgs(
  id: string,
  role: "sa" | "persistivo_runner",
  database: "master" | "persistivo_fixture",
) {
  if (
    !["sa", "persistivo_runner"].includes(role) ||
    !["master", "persistivo_fixture"].includes(database)
  )
    throw Error("SQLSERVER_CLIENT_SCOPE");
  return [
    "container",
    "exec",
    "-i",
    exactContainerId(id),
    "/bin/sh",
    "-ec",
    "IFS= read -r SQLCMDPASSWORD; export SQLCMDPASSWORD; exec /opt/mssql-tools18/bin/sqlcmd -S 127.0.0.1,1433 -U " +
      role +
      " -d " +
      database +
      " -N -C -b -r1 -l 3 -t 20 -h -1 -W -x",
  ];
}
export function sqlServerPasswordArgs(id: string) {
  return [
    "container",
    "exec",
    "-i",
    exactContainerId(id),
    "/bin/sh",
    "-ec",
    "umask 077; set -C; cat > /tmp/persistivo-start.tmp; mv /tmp/persistivo-start.tmp /tmp/persistivo-start",
  ];
}
