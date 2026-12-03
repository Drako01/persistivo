import { lstat, readlink, realpath } from "node:fs/promises";
import type { Stats } from "node:fs";

const native = "/usr/bin/docker";
const desktop = "/mnt/wsl/docker-desktop/cli-tools/usr/bin/docker";
const installed = "/usr/local/lib/persistivo/docker";
const parents = [
  "/",
  "/usr",
  "/usr/local",
  "/usr/local/lib",
  "/usr/local/lib/persistivo",
];
type FileInfo = Pick<
  Stats,
  | "isFile"
  | "isDirectory"
  | "isSymbolicLink"
  | "uid"
  | "gid"
  | "mode"
  | "dev"
  | "ino"
  | "size"
  | "mtimeMs"
  | "ctimeMs"
>;
type FileSystem = {
  lstat(path: string): Promise<FileInfo>;
  readlink(path: string): Promise<string>;
  realpath(path: string): Promise<string>;
};
const system: FileSystem = { lstat, readlink, realpath };
const trusted = (s: FileInfo) => s.uid === 0 && (s.mode & 0o022) === 0;
const same = (a: FileInfo, b: FileInfo) =>
  a.dev === b.dev &&
  a.ino === b.ino &&
  a.uid === b.uid &&
  a.gid === b.gid &&
  a.mode === b.mode &&
  a.size === b.size &&
  a.mtimeMs === b.mtimeMs &&
  a.ctimeMs === b.ctimeMs;

export async function selectLocalDockerBinary(fs: FileSystem = system) {
  const entry = await fs.lstat(native);
  let path = native;
  const compatible = entry.isSymbolicLink();
  if (compatible) {
    // Never execute a symlink or an executable on the Desktop shared mount.
    // Only an administrator-installed regular copy at a fixed Linux path
    // is eligible, and only for the exact Docker Desktop integration link.
    if (
      entry.uid !== 0 ||
      (await fs.readlink(native)) !== desktop ||
      (await fs.realpath(native)) !== desktop
    )
      throw Error("LOCAL_DOCKER_UNVERIFIED");
    path = installed;
  }
  const directories = compatible
    ? [...parents, "/usr/bin"]
    : ["/", "/usr", "/usr/bin"];
  const checkParents = async () => {
    for (const dir of directories) {
      const stat = await fs.lstat(dir);
      if (
        !stat.isDirectory() ||
        !trusted(stat) ||
        (await fs.realpath(dir)) !== dir
      )
        throw Error("LOCAL_DOCKER_UNVERIFIED");
    }
  };
  let original: FileInfo;
  try {
    await checkParents();
    original = await fs.lstat(path);
    if (
      !original.isFile() ||
      !trusted(original) ||
      (original.mode & 0o111) === 0 ||
      (original.mode & 0o7000) !== 0 ||
      (await fs.realpath(path)) !== path
    )
      throw Error("LOCAL_DOCKER_UNVERIFIED");
  } catch (error) {
    if (compatible && (error as NodeJS.ErrnoException).code === "ENOENT")
      throw Error("LOCAL_DOCKER_DESKTOP_CLI_REQUIRED");
    throw error;
  }
  const verify = async () => {
    await checkParents();
    const current = await fs.lstat(path);
    if (
      !current.isFile() ||
      !trusted(current) ||
      !same(original, current) ||
      (await fs.realpath(path)) !== path
    )
      throw Error("DOCKER_BINARY_CHANGED");
    const currentEntry = await fs.lstat(native);
    if (
      (compatible &&
        (!currentEntry.isSymbolicLink() ||
          !same(entry, currentEntry) ||
          (await fs.readlink(native)) !== desktop ||
          (await fs.realpath(native)) !== desktop)) ||
      (!compatible && !same(original, currentEntry))
    )
      throw Error("DOCKER_BINARY_CHANGED");
  };
  await verify();
  return { path, verify };
}
