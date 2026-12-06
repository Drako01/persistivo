import test from "node:test";
import assert from "node:assert/strict";
import {
  sqlServerCreateArgs,
  sqlServerMounts,
  verifySqlServerTarget,
  verifySqlServerLive,
} from "../dist/packages/core/src/sqlserver-runtime-policy.js";

const image = "sha256:" + "b".repeat(64);
const target = { id: "c".repeat(64), imageId: image, nonce: "d".repeat(32) };
const args = sqlServerCreateArgs(image, target.nonce);
const env = args.flatMap((value, i) =>
  args[i - 1] === "--env" ? [value] : [],
);
const inspect = () => [
  {
    Id: target.id,
    Image: image,
    Config: {
      User: "10001:0",
      Entrypoint: ["/bin/sh"],
      Cmd: args.slice(args.indexOf(image) + 1),
      Env: [...env],
      Labels: { "com.armotusitio.persistivo.owner": target.nonce },
      Healthcheck: { Test: ["NONE"] },
    },
    HostConfig: {
      NetworkMode: "none",
      PortBindings: null,
      PublishAllPorts: false,
      ExtraHosts: null,
      ReadonlyRootfs: true,
      Privileged: false,
      CapDrop: ["ALL"],
      CapAdd: ["NET_BIND_SERVICE"],
      SecurityOpt: ["no-new-privileges"],
      PidMode: "",
      IpcMode: "private",
      UTSMode: "",
      CgroupnsMode: "private",
      UsernsMode: "",
      Binds: null,
      Mounts: [],
      VolumesFrom: null,
      Tmpfs: { ...sqlServerMounts },
      Devices: [],
      DeviceRequests: null,
      DeviceCgroupRules: null,
      NanoCpus: 2000000000,
      Memory: 2147483648,
      MemorySwap: 2147483648,
      PidsLimit: 512,
      ShmSize: 16777216,
      AutoRemove: false,
      RestartPolicy: { Name: "no" },
      LogConfig: { Type: "none" },
    },
    NetworkSettings: { Networks: { none: {} }, Ports: null },
    Mounts: Object.keys(sqlServerMounts).map((Destination) => ({
      Type: "tmpfs",
      Destination,
    })),
    State: { Running: true },
  },
];

test("SQL Server keeps only the bind capability its official binary requires", () => {
  const drop = args.indexOf("--cap-drop"),
    add = args.indexOf("--cap-add");
  assert.equal(args[drop + 1], "ALL");
  assert.equal(args[add + 1], "NET_BIND_SERVICE");
  assert.equal(args.filter((a) => a === "--cap-add").length, 1);
  assert.ok(args.includes("no-new-privileges"));
  assert.ok(!args.includes("--publish") && !args.includes("--privileged"));
  assert.equal(verifySqlServerTarget(inspect(), target), true);
  const cap = inspect();
  cap[0].HostConfig.CapAdd = ["CAP_NET_BIND_SERVICE"];
  assert.equal(verifySqlServerTarget(cap, target), true);
  for (const mutate of [
    (r) => {
      r[0].HostConfig.CapAdd = null;
    },
    (r) => {
      r[0].HostConfig.CapAdd = ["NET_BIND_SERVICE", "SYS_ADMIN"];
    },
    (r) => {
      r[0].HostConfig.CapAdd = ["NET_RAW"];
    },
    (r) => {
      r[0].HostConfig.CapDrop = [];
    },
    (r) => {
      r[0].HostConfig.NetworkMode = "bridge";
    },
    (r) => {
      r[0].HostConfig.Privileged = true;
    },
    (r) => {
      r[0].Config.Env.push("MSSQL_SA_PASSWORD=leak");
    },
    (r) => {
      r[0].Mounts.push({ Type: "bind", Destination: "/host" });
    },
  ]) {
    const value = inspect();
    mutate(value);
    assert.throws(() => verifySqlServerTarget(value, target), /ISOLATION/);
  }
});

test("SQL Server live policy accepts only an exact NET_BIND_SERVICE capability set", () => {
  const mounts = [
    "1 0 0:1 / / ro - overlay overlay ro",
    ...Object.keys(sqlServerMounts).map(
      (path, i) =>
        i + 2 + " 1 0:1 / " + path + " rw,nosuid,nodev,noexec - tmpfs tmpfs rw",
    ),
  ].join("\n");
  const zero = "0".repeat(16),
    bind = "0000000000000400";
  const status = (eff, prm, bnd = bind, amb = zero) =>
    `Uid:\t10001\t10001\t10001\t10001\nCapEff:\t${eff}\nCapPrm:\t${prm}\nCapBnd:\t${bnd}\nCapAmb:\t${amb}\nNoNewPrivs:\t1\nSeccomp:\t2`;
  const budgets = "200000 100000\n2147483648\n0\n512";
  // Startup shell before exec, then sqlservr with its file capability.
  verifySqlServerLive(mounts, "lo", status(zero, zero), budgets);
  verifySqlServerLive(mounts, "lo", status(bind, bind), budgets);
  for (const bad of [
    status(zero, zero, zero),
    status(zero, zero, "0000000000000c00"),
    status("0000000000000401", bind),
    status(bind, bind, bind, bind),
    status("0", "0", "0", "0"),
  ])
    assert.throws(
      () => verifySqlServerLive(mounts, "lo", bad, budgets),
      /SQLSERVER_LIVE_ISOLATION/,
    );
  assert.throws(
    () => verifySqlServerLive(mounts, "lo\neth0", status(zero, zero), budgets),
    /SQLSERVER_LIVE_ISOLATION/,
  );
});
