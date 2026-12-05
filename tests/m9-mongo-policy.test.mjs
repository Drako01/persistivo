import test from "node:test";
import assert from "node:assert/strict";
import { Script } from "node:vm";
import {
  mongoRuntimePolicy,
  inspectMongoImage,
  mongoCreateArgs,
  mongoMounts,
  verifyMongoTarget,
  verifyMongoLive,
  mongoShellArgs,
  mongoshFileProgram,
} from "../dist/packages/core/src/mongodb-runtime-policy.js";
const digest = "sha256:" + "a".repeat(64),
  image = "sha256:" + "b".repeat(64);
const policy = mongoRuntimePolicy("8.0.0", digest);
const target = { id: "c".repeat(64), imageId: image, nonce: "d".repeat(32) };
const args = mongoCreateArgs(image, target.nonce);
const inspect = () => [
  {
    Id: target.id,
    Image: image,
    Config: {
      User: "999:999",
      Entrypoint: ["/usr/bin/mongod"],
      Cmd: args.slice(args.indexOf(image) + 1),
      Env: ["HOME=/tmp"],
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
      CapAdd: null,
      SecurityOpt: ["no-new-privileges"],
      PidMode: "",
      IpcMode: "private",
      UTSMode: "",
      CgroupnsMode: "private",
      UsernsMode: "",
      Binds: null,
      Mounts: [],
      VolumesFrom: null,
      Tmpfs: { ...mongoMounts },
      Devices: [],
      DeviceRequests: null,
      DeviceCgroupRules: null,
      NanoCpus: 2000000000,
      Memory: 2147483648,
      MemorySwap: 2147483648,
      PidsLimit: 256,
      ShmSize: 16777216,
      AutoRemove: false,
      RestartPolicy: { Name: "no" },
      LogConfig: { Type: "none" },
    },
    NetworkSettings: { Networks: { none: {} }, Ports: null },
    Mounts: Object.keys(mongoMounts).map((Destination) => ({
      Type: "tmpfs",
      Destination,
    })),
    State: { Running: true },
  },
];
test("MongoDB Docker contract requires exact digest and never mounts host paths or publishes ports", () => {
  assert.equal(
    inspectMongoImage(
      [
        {
          Id: image,
          Os: "linux",
          Architecture: "amd64",
          RepoDigests: [policy.image],
          Config: {
            Volumes: { "/data/db": {}, "/data/configdb": {} },
            Env: ["MONGO_MAJOR=8.0"],
          },
        },
      ],
      policy,
    ),
    image,
  );
  assert.equal(verifyMongoTarget(inspect(), target), true);
  assert.ok(args.includes("--pull"));
  assert.ok(args.includes("never"));
  assert.ok(!args.includes("--publish"));
  assert.equal(mongoShellArgs(target.id)[2], "-i");
  assert.throws(() => mongoRuntimePolicy("8.0.0", "latest"));
  for (const mutate of [
    (r) => {
      r[0].Id = "e".repeat(64);
    },
    (r) => {
      r[0].HostConfig.NetworkMode = "bridge";
    },
    (r) => {
      r[0].HostConfig.Privileged = true;
    },
    (r) => {
      r[0].HostConfig.MemorySwap++;
    },
    (r) => {
      r[0].Mounts.push({ Type: "bind", Destination: "/host" });
    },
    (r) => {
      r[0].Config.Cmd.push("--noauth");
    },
  ]) {
    const value = inspect();
    mutate(value);
    assert.throws(() => verifyMongoTarget(value, target));
  }
});
test("MongoDB live policy rejects missing cgroups, external interfaces and elevated privileges", () => {
  const mounts = [
    "1 0 0:1 / / ro - overlay overlay ro",
    ...Object.keys(mongoMounts).map(
      (path, i) =>
        i + 2 + " 1 0:1 / " + path + " rw,nosuid,nodev,noexec - tmpfs tmpfs rw",
    ),
  ].join("\n");
  const status =
    "Uid:\t999\t999\t999\t999\nCapEff:\t0\nCapPrm:\t0\nCapBnd:\t0\nCapAmb:\t0\nNoNewPrivs:\t1\nSeccomp:\t2";
  const budgets = "200000 100000\n2147483648\n0\n256";
  verifyMongoLive(mounts, "lo", status, budgets);
  assert.throws(() => verifyMongoLive(mounts, "lo\neth0", status, budgets));
  assert.throws(() =>
    verifyMongoLive(
      mounts,
      "lo",
      status.replace("CapEff:\t0", "CapEff:\t1"),
      budgets,
    ),
  );
  assert.throws(() =>
    verifyMongoLive(mounts, "lo", status, budgets.replace("256", "512")),
  );
});

test("single-node replica policy binds keyfile and startup exactly", () => {
  const replica = mongoCreateArgs(image, target.nonce, "single-node-replica");
  const value = inspect();
  value[0].Config.Entrypoint = ["/bin/sh"];
  value[0].Config.Cmd = replica.slice(replica.indexOf(image) + 1);
  assert.match(value[0].Config.Cmd[1], /--replSet persistivo_rs --keyFile/);
  assert.equal(verifyMongoTarget(value, target, "single-node-replica"), true);
  assert.throws(() => verifyMongoTarget(value, target, "standalone"));
  assert.throws(() => mongoCreateArgs(image, target.nonce, "sharded"));
  value[0].Config.Cmd[1] += " --noauth";
  assert.throws(() => verifyMongoTarget(value, target, "single-node-replica"));
});

test("mongosh file programs never use top-level await", () => {
  const body =
    'const conn = new Mongo("mongodb://127.0.0.1:27017/");' +
    'const result = await conn.getDB("admin").runCommand({ ping: 1 });' +
    'if (Number(result.ok) !== 1) throw Error("REJECTED");';
  assert.throws(() => new Script(body), SyntaxError);
  const program = mongoshFileProgram(body);
  assert.doesNotThrow(() => new Script(program));
  assert.match(program, /^\(async \(\) => \{\n/);
  assert.throws(() => mongoshFileProgram("  "), /MONGO_PROGRAM_INVALID/);
  assert.throws(
    () => mongoshFileProgram("print(1)\0"),
    /MONGO_PROGRAM_INVALID/,
  );
});
