import {
  dataMount,
  runtimeMounts,
  runtimeTmpfs,
  imageId,
  type RuntimeConfig,
} from "./runtime-contract.js";
export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_RUNTIME_RESPONSE");
  return value as Record<string, unknown>;
}
export function one(value: unknown) {
  if (!Array.isArray(value) || value.length !== 1)
    throw new Error("INVALID_RUNTIME_RESPONSE");
  return record(value[0]);
}
const empty = (v: unknown) =>
  v === null ||
  (Array.isArray(v) && v.length === 0) ||
  (!!v && typeof v === "object" && Object.keys(v).length === 0);
const optionalEmpty = (v: unknown) => v === undefined || empty(v);
const unpublished = (v: unknown) =>
  v === null ||
  (!!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.values(v).every((p) => p === null));
const same = (a: unknown, b: readonly string[]) =>
  Array.isArray(a) && a.length === b.length && a.every((v, i) => v === b[i]);
export function inspectDaemon(value: unknown) {
  const d = record(value);
  const checks = {
    linux: d.OSType === "linux",
    cgroup: d.CgroupVersion === "2",
    cpu: d.CpuCfsQuota === true,
    memory: d.MemoryLimit === true && d.SwapLimit === true,
    pids: d.PidsLimit === true,
    seccomp:
      Array.isArray(d.SecurityOptions) &&
      d.SecurityOptions.some(
        (v) =>
          v === "name=seccomp,profile=builtin" ||
          v === "name=seccomp,profile=default",
      ),
    identity: typeof d.ID === "string" && /^[A-Za-z0-9:-]{8,128}$/.test(d.ID),
  };
  return {
    checks,
    ready: Object.values(checks).every(Boolean),
    id: checks.identity ? (d.ID as string) : "",
  };
}
export function inspectImage(value: unknown, config: RuntimeConfig) {
  const d = one(value),
    c = record(d.Config);
  const allowed = [
    "postgres@" + config.imageDigest,
    "docker.io/library/postgres@" + config.imageDigest,
    "library/postgres@" + config.imageDigest,
  ];
  let id = "";
  try {
    id = imageId(d.Id);
  } catch {}
  const volumes = Object.keys(record(c.Volumes));
  const checks = {
    identity: !!id,
    manifest:
      Array.isArray(d.RepoDigests) &&
      d.RepoDigests.some((v) => typeof v === "string" && allowed.includes(v)),
    linux: d.Os === "linux",
    architecture: d.Architecture === "amd64" || d.Architecture === "arm64",
    postgres: Array.isArray(c.Env) && c.Env.includes("PG_MAJOR=16"),
    volumes: volumes.length === 1 && volumes[0] === dataMount,
  };
  return { checks, ready: Object.values(checks).every(Boolean), id };
}
export type OwnedTarget = { id: string; imageId: string; nonce: string };
export function ownsContainer(value: unknown, target: OwnedTarget) {
  const d = one(value),
    c = record(d.Config),
    labels = record(c.Labels);
  return (
    d.Id === target.id &&
    d.Image === target.imageId &&
    labels["com.armotusitio.persistivo.owner"] === target.nonce
  );
}
export function inspectContainer(
  value: unknown,
  target: OwnedTarget,
  config: RuntimeConfig,
  command: string,
) {
  const d = one(value),
    c = record(d.Config),
    h = record(d.HostConfig),
    n = record(d.NetworkSettings);
  const expected = runtimeTmpfs(config),
    tmp = record(h.Tmpfs),
    networks = record(n.Networks);
  const mounts =
    Array.isArray(d.Mounts) &&
    d.Mounts.every((v) => {
      const m = record(v);
      return (
        m.Type === "tmpfs" &&
        runtimeMounts.some((path) => path === m.Destination)
      );
    });
  const checks = {
    owned: ownsContainer(value, target),
    process:
      c.User === "999:999" &&
      same(c.Entrypoint, ["/bin/sh"]) &&
      same(c.Cmd, ["-ec", command]),
    network:
      h.NetworkMode === "none" &&
      Object.keys(networks).every((v) => v === "none") &&
      empty(h.PortBindings) &&
      unpublished(n.Ports) &&
      h.PublishAllPorts === false &&
      empty(h.ExtraHosts),
    namespaces:
      h.PidMode === "" &&
      h.IpcMode === "private" &&
      h.UTSMode === "" &&
      h.CgroupnsMode === "private" &&
      h.UsernsMode === "",
    root: h.ReadonlyRootfs === true && h.Privileged === false,
    capabilities:
      same(h.CapDrop, ["ALL"]) &&
      empty(h.CapAdd) &&
      (same(h.SecurityOpt, ["no-new-privileges=true"]) ||
        same(h.SecurityOpt, ["no-new-privileges"])),
    mounts:
      mounts &&
      empty(h.Binds) &&
      optionalEmpty(h.Mounts) &&
      empty(h.VolumesFrom) &&
      Object.keys(tmp).length === runtimeMounts.length &&
      runtimeMounts.every((p) => tmp[p] === expected[p]),
    devices:
      empty(h.Devices) &&
      optionalEmpty(h.DeviceRequests) &&
      optionalEmpty(h.DeviceCgroupRules),
    cpu: h.NanoCpus === config.budgets.cpuMillis * 1000000,
    memory:
      h.Memory === config.budgets.memoryMiB * 1048576 &&
      h.MemorySwap === h.Memory,
    pids: h.PidsLimit === 64 && h.ShmSize === 16 * 1048576,
    lifecycle:
      h.AutoRemove === false &&
      record(h.RestartPolicy).Name === "no" &&
      record(h.LogConfig).Type === "none",
  };
  return {
    checks,
    ready: Object.values(checks).every(Boolean),
    running: record(d.State).Running === true,
  };
}
export function inspectLiveIsolation(
  mountInfo: string,
  interfaces: string,
  status: string,
) {
  const lines = mountInfo
    .trim()
    .split("\n")
    .map((l) => l.split(" "));
  const root = lines.filter((l) => l[4] === "/");
  const required = runtimeMounts.every((path) => {
    const matches = lines.filter((l) => l[4] === path);
    if (matches.length !== 1) return false;
    const m = matches[0]!,
      sep = m.indexOf("-");
    const options = m[5]?.split(",") ?? [];
    return (
      sep >= 6 &&
      m[sep + 1] === "tmpfs" &&
      ["rw", "nosuid", "nodev", "noexec"].every((o) => options.includes(o))
    );
  });
  const checks = {
    root: root.length === 1 && root[0]![5]?.split(",").includes("ro") === true,
    tmpfs: required,
    loopback: interfaces.trim() === "lo",
    capabilities: ["CapEff", "CapPrm", "CapBnd", "CapAmb"].every((k) =>
      new RegExp("^" + k + ":\\s+0+$", "m").test(status),
    ),
    user: /^Uid:\s+999\s+999\s+999\s+999$/m.test(status),
    noNewPrivileges: /^NoNewPrivs:\s+1$/m.test(status),
    seccomp: /^Seccomp:\s+2$/m.test(status),
  };
  return { checks, ready: Object.values(checks).every(Boolean) };
}

export function inspectLiveBudgets(raw: string, config: RuntimeConfig) {
  const lines = raw.trim().split("\n"),
    cpu = lines[0]?.split(" ") ?? [];
  const quota = Number(cpu[0]),
    period = Number(cpu[1]);
  const checks = {
    cpu:
      cpu.length === 2 &&
      Number.isSafeInteger(quota) &&
      Number.isSafeInteger(period) &&
      period > 0 &&
      quota * 1000 === period * config.budgets.cpuMillis,
    memory: lines[1] === String(config.budgets.memoryMiB * 1048576),
    swap: lines[2] === "0",
    pids: lines[3] === "64",
    shape: lines.length === 4,
  };
  return { checks, ready: Object.values(checks).every(Boolean) };
}
