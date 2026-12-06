import { isM9RehearsalVersion } from "./m9-engine-versions.js";
import {
  one,
  record,
  ownsContainer,
  type OwnedTarget,
} from "./docker-inspection.js";
import { imageId, exactContainerId } from "./runtime-contract.js";
import { mongoTopology, type MongoTopology } from "./mongodb-plan.js";

export const mongoMounts = {
  "/data/db":
    "rw,noexec,nosuid,nodev,size=1073741824,uid=999,gid=999,mode=0700",
  "/data/configdb":
    "rw,noexec,nosuid,nodev,size=33554432,uid=999,gid=999,mode=0700",
  "/tmp": "rw,noexec,nosuid,nodev,size=134217728,uid=999,gid=999,mode=0700",
} as const;
const startup = [
  "--dbpath",
  "/data/db",
  "--bind_ip",
  "127.0.0.1",
  "--port",
  "27017",
  "--auth",
  "--wiredTigerCacheSizeGB",
  "0.25",
  "--setParameter",
  "diagnosticDataCollectionEnabled=false",
] as const;
const replicaStartup =
  "umask 077; head -c 48 /dev/urandom | base64 > /tmp/persistivo-replica.key; test -s /tmp/persistivo-replica.key; exec /usr/bin/mongod " +
  startup.join(" ") +
  " --replSet persistivo_rs --keyFile /tmp/persistivo-replica.key";
const processProfile = (topology: MongoTopology) =>
  mongoTopology(topology) === "standalone"
    ? { entrypoint: "/usr/bin/mongod", args: [...startup] }
    : { entrypoint: "/bin/sh", args: ["-ec", replicaStartup] };
const empty = (value: unknown) =>
  value == null ||
  (Array.isArray(value)
    ? value.length === 0
    : typeof value === "object" && Object.keys(value).length === 0);
const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

export function mongoRuntimePolicy(
  version: string,
  digest: string,
  topology: MongoTopology = "standalone",
) {
  mongoTopology(topology);
  if (
    !isM9RehearsalVersion("mongodb", version) ||
    !/^sha256:[a-f0-9]{64}$/.test(digest)
  )
    throw Error("MONGO_RUNTIME_PROFILE");
  return {
    version,
    digest,
    image: "docker.io/library/mongo@" + digest,
    topology,
  };
}
export type MongoRuntimePolicy = ReturnType<typeof mongoRuntimePolicy>;

export function inspectMongoImage(raw: unknown, policy: MongoRuntimePolicy) {
  const image = one(raw),
    config = record(image.Config);
  const volumes = Object.keys(record(config.Volumes)).sort();
  if (
    image.Os !== "linux" ||
    !["amd64", "arm64"].includes(String(image.Architecture)) ||
    !Array.isArray(image.RepoDigests) ||
    !image.RepoDigests.some((ref) =>
      [
        policy.image,
        "mongo@" + policy.digest,
        "library/mongo@" + policy.digest,
      ].includes(String(ref)),
    ) ||
    !equal(volumes, ["/data/configdb", "/data/db"]) ||
    !Array.isArray(config.Env) ||
    !config.Env.includes("MONGO_MAJOR=8.0") ||
    !empty(config.Healthcheck)
  )
    throw Error("MONGO_IMAGE_UNVERIFIED");
  return imageId(image.Id);
}
export function mongoCreateArgs(
  image: string,
  nonce: string,
  topology: MongoTopology = "standalone",
) {
  const process = processProfile(topology);
  imageId(image);
  if (!/^[a-f0-9]{32}$/.test(nonce)) throw Error("MONGO_NONCE");
  return [
    "container",
    "create",
    "--pull",
    "never",
    "--name",
    "persistivo-mongo-" + nonce,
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
    "2",
    "--memory",
    "2g",
    "--memory-swap",
    "2g",
    "--pids-limit",
    "256",
    "--shm-size",
    "16m",
    "--log-driver",
    "none",
    "--restart",
    "no",
    "--no-healthcheck",
    "--env",
    "HOME=/tmp",
    ...Object.entries(mongoMounts).flatMap(([path, options]) => [
      "--tmpfs",
      path + ":" + options,
    ]),
    "--entrypoint",
    process.entrypoint,
    image,
    ...process.args,
  ];
}

export function verifyMongoTarget(
  raw: unknown,
  target: OwnedTarget,
  topology: MongoTopology = "standalone",
) {
  const process = processProfile(topology);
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
        m.Type === "tmpfs" && Object.hasOwn(mongoMounts, String(m.Destination))
      );
    });
  const healthcheck =
    c.Healthcheck == null || equal(record(c.Healthcheck).Test, ["NONE"]);
  if (
    !ownsContainer(raw, target) ||
    c.User !== "999:999" ||
    !equal(c.Entrypoint, [process.entrypoint]) ||
    !equal(c.Cmd, process.args) ||
    !Array.isArray(c.Env) ||
    !c.Env.includes("HOME=/tmp") ||
    !healthcheck ||
    h.NetworkMode !== "none" ||
    !Object.keys(record(n.Networks)).every((x) => x === "none") ||
    !(
      n.Ports == null || Object.values(record(n.Ports)).every((x) => x === null)
    ) ||
    !empty(h.PortBindings) ||
    h.PublishAllPorts !== false ||
    !empty(h.ExtraHosts) ||
    h.ReadonlyRootfs !== true ||
    h.Privileged !== false ||
    !equal(h.CapDrop, ["ALL"]) ||
    !empty(h.CapAdd) ||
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
    Object.keys(tmp).length !== Object.keys(mongoMounts).length ||
    Object.entries(mongoMounts).some(
      ([path, options]) => tmp[path] !== options,
    ) ||
    !empty(h.Devices) ||
    !empty(h.DeviceRequests) ||
    !empty(h.DeviceCgroupRules) ||
    h.NanoCpus !== 2000000000 ||
    h.Memory !== 2147483648 ||
    h.MemorySwap !== h.Memory ||
    h.PidsLimit !== 256 ||
    h.ShmSize !== 16777216 ||
    h.AutoRemove !== false ||
    record(h.RestartPolicy).Name !== "no" ||
    record(h.LogConfig).Type !== "none"
  )
    throw Error("MONGO_TARGET_ISOLATION");
  return record(d.State).Running === true;
}

export function verifyMongoLive(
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
    Object.keys(mongoMounts).some((path) => {
      const matching = rows.filter((row) => row[4] === path);
      const row = matching[0];
      return (
        matching.length !== 1 ||
        !row ||
        row[row.indexOf("-") + 1] !== "tmpfs" ||
        !["rw", "nosuid", "nodev", "noexec"].every((option) =>
          row[5]?.split(",").includes(option),
        )
      );
    }) ||
    interfaces.trim() !== "lo" ||
    !/^Uid:\s+999\s+999\s+999\s+999$/m.test(status) ||
    !["CapEff", "CapPrm", "CapBnd", "CapAmb"].every((key) =>
      new RegExp("^" + key + ":\\s+0+$", "m").test(status),
    ) ||
    !/^NoNewPrivs:\s+1$/m.test(status) ||
    !/^Seccomp:\s+2$/m.test(status)
  )
    throw Error("MONGO_LIVE_ISOLATION");
  const lines = budgets.trim().split("\n");
  const cpu = lines[0]?.split(" ").map(Number) ?? [];
  if (
    lines.length !== 4 ||
    cpu.length !== 2 ||
    !cpu.every(Number.isSafeInteger) ||
    !cpu[1] ||
    cpu[0] !== 2 * cpu[1] ||
    lines[1] !== "2147483648" ||
    lines[2] !== "0" ||
    lines[3] !== "256"
  )
    throw Error("MONGO_LIVE_BUDGETS");
}

/** mongosh rejects top-level `await` in `--file` mode; every internally
 * compiled program runs inside one async function so a rejection still exits
 * nonzero and no output is printed after a failed command. */
export function mongoshFileProgram(body: string) {
  if (!body.trim() || body.includes("\0")) throw Error("MONGO_PROGRAM_INVALID");
  return "(async () => {\n" + body + "\n})();\n";
}

export function mongoShellArgs(id: string) {
  return [
    "container",
    "exec",
    "-i",
    exactContainerId(id),
    "/usr/bin/mongosh",
    "--quiet",
    "--norc",
    "--nodb",
    "--file",
    "/dev/stdin",
  ];
}
