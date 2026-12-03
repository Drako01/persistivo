import assert from "node:assert/strict";
import test from "node:test";
import { selectLocalDockerBinary } from "../dist/packages/adapters/src/docker-binary.js";

const native = "/usr/bin/docker";
const desktop = "/mnt/wsl/docker-desktop/cli-tools/usr/bin/docker";
const installed = "/usr/local/lib/persistivo/docker";
function fixture(useDesktop = false) {
  let inode = 0;
  const info = (kind, mode) => ({
    isFile: () => kind === "file",
    isDirectory: () => kind === "directory",
    isSymbolicLink: () => kind === "link",
    uid: 0,
    gid: 0,
    mode,
    dev: 1,
    ino: ++inode,
    size: 100,
    mtimeMs: 100,
    ctimeMs: 100,
  });
  const files = new Map(
    [
      "/",
      "/usr",
      "/usr/bin",
      "/usr/local",
      "/usr/local/lib",
      "/usr/local/lib/persistivo",
    ].map((path) => [path, info("directory", 0o755)]),
  );
  files.set(
    native,
    info(useDesktop ? "link" : "file", useDesktop ? 0o777 : 0o755),
  );
  files.set(installed, info("file", 0o755));
  let target = desktop;
  const fs = {
    async lstat(path) {
      if (!files.has(path))
        throw Object.assign(Error("missing"), { code: "ENOENT" });
      return { ...files.get(path) };
    },
    async readlink() {
      return target;
    },
    async realpath(path) {
      return path === native && useDesktop ? target : path;
    },
  };
  return { fs, files, target: (v) => (target = v), info };
}

test("native Docker uses only the verified canonical CLI", async () => {
  const { fs, files } = fixture();
  const selected = await selectLocalDockerBinary(fs);
  assert.equal(selected.path, native);
  await selected.verify();
  files.get(native).ino++;
  await assert.rejects(selected.verify(), /DOCKER_BINARY_CHANGED/);
});

test("Desktop link selects a separately installed trusted Linux CLI", async () => {
  const { fs, files } = fixture(true);
  const selected = await selectLocalDockerBinary(fs);
  assert.equal(selected.path, installed);
  await selected.verify();
  files.get(installed).mtimeMs++;
  await assert.rejects(selected.verify(), /DOCKER_BINARY_CHANGED/);
});

test("missing Desktop CLI and unapproved symlinks fail closed", async () => {
  const f = fixture(true);
  f.files.delete(installed);
  await assert.rejects(
    selectLocalDockerBinary(f.fs),
    /LOCAL_DOCKER_DESKTOP_CLI_REQUIRED/,
  );
  f.target("/tmp/docker");
  await assert.rejects(
    selectLocalDockerBinary(f.fs),
    /LOCAL_DOCKER_UNVERIFIED/,
  );
});

test("untrusted files and ancestors cannot be used", async () => {
  for (const [path, patch] of [
    [installed, { mode: 0o775 }],
    [installed, { uid: 1000 }],
    [installed, { mode: 0o4755 }],
    ["/usr/local/lib/persistivo", { mode: 0o777 }],
    [native, { uid: 1000 }],
  ]) {
    const { fs, files } = fixture(true);
    Object.assign(files.get(path), patch);
    await assert.rejects(
      selectLocalDockerBinary(fs),
      /LOCAL_DOCKER_UNVERIFIED/,
    );
  }
  const { fs, files } = fixture();
  files.get(native).mode = 0o775;
  await assert.rejects(selectLocalDockerBinary(fs), /LOCAL_DOCKER_UNVERIFIED/);
});

test("Desktop selection rejects changes to the integration link and trusted parents", async () => {
  const f = fixture(true);
  const selected = await selectLocalDockerBinary(f.fs);
  f.target("/tmp/docker");
  await assert.rejects(selected.verify(), /DOCKER_BINARY_CHANGED/);
  f.target(desktop);
  f.files.get("/usr/local/lib/persistivo").mode = 0o777;
  await assert.rejects(selected.verify(), /LOCAL_DOCKER_UNVERIFIED/);
});
