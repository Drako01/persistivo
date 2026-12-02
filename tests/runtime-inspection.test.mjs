import assert from "node:assert/strict";
import { test } from "node:test";
import {
  runtimeConfig,
  runtimeTmpfs,
  versionNumber,
  runtimeImage,
  exactContainerId,
} from "../dist/packages/core/src/runtime-contract.js";
import {
  inspectDaemon,
  inspectImage,
  inspectContainer,
  inspectLiveIsolation,
  inspectLiveBudgets,
} from "../dist/packages/core/src/docker-inspection.js";
import {
  startupCommand,
  createArguments,
  fixtureProgram,
} from "../dist/packages/adapters/src/postgres-runtime-program.js";
import {
  config,
  image,
  id,
  owner,
  daemon,
  imageInfo,
  container,
  liveMounts,
  liveStatus,
  liveBudgets,
} from "./runtime-test-fixtures.mjs";
const inspect = (v) =>
  inspectContainer(
    v,
    { id, imageId: image, nonce: owner },
    config,
    startupCommand(config),
  );
test("runtime supports only explicitly bounded PostgreSQL 16 profile", () => {
  assert.equal(versionNumber(config), 160004);
  assert.match(runtimeImage(config), /^docker\.io\/library\/postgres@sha256:/);
  assert.throws(() =>
    runtimeConfig({
      ...config,
      engine: { family: "postgresql", version: "17.1" },
    }),
  );
  assert.throws(() =>
    runtimeConfig({
      ...config,
      budgets: { ...config.budgets, memoryMiB: 128 },
    }),
  );
  assert.throws(() => exactContainerId("container-name"));
  assert.equal(Object.keys(runtimeTmpfs(config)).length, 3);
});
test("daemon capabilities are individually required", () => {
  assert.equal(inspectDaemon(daemon()).ready, true);
  for (const [key, value] of Object.entries({
    OSType: "windows",
    CgroupVersion: "1",
    CpuCfsQuota: false,
    MemoryLimit: false,
    SwapLimit: false,
    PidsLimit: false,
    SecurityOptions: [],
    ID: "",
  })) {
    assert.equal(
      inspectDaemon({ ...daemon(), [key]: value }).ready,
      false,
      key,
    );
  }
});
test("image manifest, ID, engine family and volume scope are independently checked", () => {
  assert.equal(inspectImage(imageInfo(), config).ready, true);
  for (const mutate of [
    (d) => (d.Id = "latest"),
    (d) => (d.RepoDigests = []),
    (d) => (d.Os = "windows"),
    (d) => (d.Architecture = "386"),
    (d) => (d.Config.Env = ["PG_MAJOR=17"]),
    (d) => (d.Config.Volumes["/host"] = {}),
  ]) {
    const d = imageInfo();
    mutate(d[0]);
    assert.equal(inspectImage(d, config).ready, false);
  }
});
test("stopped and running owned target inspections verify full policy", () => {
  assert.equal(inspect(container()).ready, true);
  assert.equal(inspect(container()).running, false);
  assert.equal(inspect(container(owner, true)).running, true);
});
for (const [key, value] of Object.entries({
  NetworkMode: "host",
  PortBindings: { "5432/tcp": [{ HostPort: "5432" }] },
  PublishAllPorts: true,
  ExtraHosts: ["a:1.2.3.4"],
  PidMode: "host",
  IpcMode: "host",
  UTSMode: "host",
  CgroupnsMode: "host",
  ReadonlyRootfs: false,
  Privileged: true,
  CapAdd: ["SYS_ADMIN"],
  CapDrop: [],
  SecurityOpt: [],
  Binds: ["/host:/host"],
  Mounts: [{}],
  VolumesFrom: ["other"],
  Tmpfs: {},
  Devices: [{}],
  DeviceRequests: [{}],
  NanoCpus: 0,
  Memory: 0,
  MemorySwap: 0,
  PidsLimit: 0,
  ShmSize: 0,
  AutoRemove: true,
  RestartPolicy: { Name: "always" },
  LogConfig: { Type: "json-file" },
})) {
  test("container policy blocks " + key, () => {
    const d = container();
    d[0].HostConfig[key] = value;
    assert.equal(inspect(d).ready, false);
  });
}
test("substitution, unexpected mounted volume and published port are rejected", () => {
  for (const change of [
    (d) => (d.Id = "b".repeat(64)),
    (d) => (d.Config.Labels = {}),
    (d) => (d.Image = "sha256:" + "e".repeat(64)),
    (d) => d.Mounts.push({ Type: "volume", Destination: "/other" }),
    (d) => (d.NetworkSettings.Ports = { "5432/tcp": [{ HostPort: "5432" }] }),
    (d) => (d.Config.Cmd = ["foreign"]),
  ]) {
    const d = container();
    change(d[0]);
    assert.equal(inspect(d).ready, false);
  }
});
test("live observation requires root, tmpfs, loopback and process isolation", () => {
  assert.equal(
    inspectLiveIsolation(liveMounts, "lo\n", liveStatus).ready,
    true,
  );
  for (const [mounts, network, status] of [
    [liveMounts.replace("/ ro", "/ rw"), "lo", liveStatus],
    [liveMounts.replace("noexec", "exec"), "lo", liveStatus],
    [liveMounts, "lo\neth0", liveStatus],
    [liveMounts, "lo", liveStatus.replace("CapEff:\t0000", "CapEff:\t0001")],
    [liveMounts, "lo", liveStatus.replace("Seccomp:\t2", "Seccomp:\t0")],
    [liveMounts, "lo", liveStatus.replace("999", "0")],
  ])
    assert.equal(inspectLiveIsolation(mounts, network, status).ready, false);
});
test("live cgroup ceilings must match exact plan", () => {
  assert.equal(inspectLiveBudgets(liveBudgets, config).ready, true);
  for (const raw of [
    liveBudgets.replace("100000 100000", "max 100000"),
    liveBudgets.replace("536870912", "max"),
    liveBudgets.replace("\n0\n", "\nmax\n"),
    liveBudgets.replace("64", "max"),
  ])
    assert.equal(inspectLiveBudgets(raw, config).ready, false);
});
test("fixed argv pins image and has no pull, external mount or imported SQL", () => {
  const args = createArguments(config, image, owner);
  assert.deepEqual(args.slice(0, 4), [
    "container",
    "create",
    "--pull",
    "never",
  ]);
  assert.ok(args.includes(image));
  assert.ok(args.includes("none"));
  assert.ok(!args.includes("--volume"));
  assert.ok(!args.includes("--privileged"));
  assert.ok(
    fixtureProgram.every((step) => step.sql.includes("persistivo_fixture")),
  );
  assert.throws(() => createArguments(config, "postgres:latest", owner));
});

test("optional absent Docker fields and canonical run socket are handled safely", () => {
  const d = container();
  delete d[0].HostConfig.Mounts;
  delete d[0].HostConfig.DeviceRequests;
  delete d[0].HostConfig.DeviceCgroupRules;
  assert.equal(inspect(d).ready, true);
  assert.ok(Object.hasOwn(runtimeTmpfs(config), "/run/postgresql"));
  d[0].HostConfig.Mounts = [{}];
  assert.equal(inspect(d).ready, false);
});
