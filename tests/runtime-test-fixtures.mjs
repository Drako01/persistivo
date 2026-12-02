import { readFile } from "node:fs/promises";
import {
  runtimeConfig,
  runtimeTmpfs,
  runtimeMounts,
} from "../dist/packages/core/src/runtime-contract.js";
import { backupProgram } from "../dist/packages/adapters/src/postgres-backup-program.js";
import {
  startupCommand,
  fixtureProgram,
} from "../dist/packages/adapters/src/postgres-runtime-program.js";
export const config = runtimeConfig(
  JSON.parse(
    await readFile(
      new URL("../fixtures/rehearsal-draft.json", import.meta.url),
      "utf8",
    ),
  ),
);
export const image = "sha256:" + "b".repeat(64),
  id = "a".repeat(64),
  digest = "c".repeat(64),
  owner = "d".repeat(64);
export const daemon = () => ({
  OSType: "linux",
  CgroupVersion: "2",
  CpuCfsQuota: true,
  MemoryLimit: true,
  SwapLimit: true,
  PidsLimit: true,
  SecurityOptions: ["name=seccomp,profile=builtin"],
  ID: "local-daemon-1234",
});
export const imageInfo = () => [
  {
    Id: image,
    RepoDigests: ["postgres@" + config.imageDigest],
    Os: "linux",
    Architecture: "amd64",
    Config: {
      Env: ["PG_MAJOR=16"],
      Volumes: { "/var/lib/postgresql/data": {} },
    },
  },
];
export const container = (nonce = owner, running = false) => [
  {
    Id: id,
    Image: image,
    Config: {
      User: "999:999",
      Entrypoint: ["/bin/sh"],
      Cmd: ["-ec", startupCommand(config)],
      Labels: { "com.armotusitio.persistivo.owner": nonce },
    },
    HostConfig: {
      NetworkMode: "none",
      PortBindings: null,
      PublishAllPorts: false,
      ExtraHosts: null,
      PidMode: "",
      IpcMode: "private",
      UTSMode: "",
      CgroupnsMode: "private",
      UsernsMode: "",
      ReadonlyRootfs: true,
      Privileged: false,
      CapDrop: ["ALL"],
      CapAdd: null,
      SecurityOpt: ["no-new-privileges=true"],
      Binds: null,
      Mounts: null,
      VolumesFrom: null,
      Tmpfs: runtimeTmpfs(config),
      Devices: [],
      DeviceRequests: null,
      DeviceCgroupRules: null,
      NanoCpus: 1000000000,
      Memory: 536870912,
      MemorySwap: 536870912,
      PidsLimit: 64,
      ShmSize: 16777216,
      AutoRemove: false,
      RestartPolicy: { Name: "no" },
      LogConfig: { Type: "none" },
    },
    NetworkSettings: { Networks: { none: {} }, Ports: { "5432/tcp": null } },
    Mounts: runtimeMounts.map((Destination) => ({
      Type: "tmpfs",
      Destination,
    })),
    State: { Running: running },
  },
];
export const liveMounts = [
  "1 0 0:1 / / ro - overlay overlay rw",
  ...runtimeMounts.map((p, i) =>
    [
      i + 2,
      1,
      "0:2",
      "/",
      p,
      "rw,nosuid,nodev,noexec",
      "-",
      "tmpfs",
      "tmpfs",
      "rw",
    ].join(" "),
  ),
].join("\n");
export const liveStatus =
  "Uid:\t999\t999\t999\t999\nCapEff:\t0000\nCapPrm:\t0000\nCapBnd:\t0000\nCapAmb:\t0000\nNoNewPrivs:\t1\nSeccomp:\t2\n";
export const liveBudgets = "100000 100000\n536870912\n0\n64\n";
export function mockDocker(options = {}) {
  const calls = [],
    reviews = [];
  let nonce = owner,
    running = false,
    created = false,
    removed = false,
    infoCount = 0,
    sqlCount = 0;
  const run = async (args, timeout) => {
    calls.push([...args]);
    if (timeout < 1 || timeout > 60000) throw Error("INVALID_TIMEOUT");
    if (args[0] === "info") {
      infoCount++;
      const d = daemon();
      if (options.daemonChangeAt && infoCount >= options.daemonChangeAt)
        d.ID = "other-daemon-5678";
      return JSON.stringify(d);
    }
    if (args[0] === "image") {
      const r = imageInfo();
      if (options.badImage) r[0].RepoDigests = [];
      return JSON.stringify(r);
    }
    if (args[1] === "create") {
      if (options.createError) throw Error("CANARY");
      created = true;
      nonce = args[args.indexOf("--label") + 1].split("=")[1];
      return id + "\n";
    }
    if (args[1] === "inspect") {
      if (!created || removed) throw Error("not found");
      const d = container(options.wrongOwner ? owner : nonce, running);
      if (options.unsafeMount)
        d[0].Mounts.push({ Type: "bind", Destination: "/host" });
      return JSON.stringify(d);
    }
    if (args[1] === "start") {
      running = true;
      return id;
    }
    if (args[1] === "rm") {
      if (options.cleanupError) throw Error("CANARY");
      removed = true;
      return id;
    }
    if (args[1] === "ls") return options.residual ? id : "";
    if (args[1] === "exec") {
      if (args[3] === "pg_isready") return "";
      if (args[4] === "/proc/self/mountinfo") return liveMounts;
      if (args[3] === "ls") return options.badNetwork ? "eth0\nlo" : "lo";
      if (args[4] === "/proc/self/status") return liveStatus;
      if (args[4] === "/sys/fs/cgroup/cpu.max")
        return options.badBudget
          ? liveBudgets.replace("536870912", "max")
          : liveBudgets;
      const backup = backupProgram.find(
        (s) => JSON.stringify(s.argv) === JSON.stringify(args.slice(3)),
      );
      if (backup) {
        if (options.backupError === backup.id) throw Error("CANARY_BACKUP");
        if (options.backupMismatch === backup.id) return "unexpected";
        return backup.expected;
      }
      if (args[3] === "psql") {
        sqlCount++;
        if (sqlCount === 1) return "160004||20000|3000";
        if (options.badSql && sqlCount === 3) return "unexpected";
        if (options.sqlError && sqlCount === 3) throw Error("CANARY");
        const sql = args.at(-1),
          step = fixtureProgram.find((s) => s.sql === sql);
        if (!step) throw Error("UNEXPECTED_SQL");
        return step.expected;
      }
    }
    throw Error("UNEXPECTED_COMMAND");
  };
  const approve = async (review) => {
    reviews.push(review);
    return options.deny !== review.phase;
  };
  return {
    run,
    approve,
    calls,
    reviews,
    guard: { current: async () => !options.stale, cancelled: () => false },
  };
}
