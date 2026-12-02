import { lstat, realpath, readdir } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

/** Locate only the CLI bundled with the explicitly supplied trusted editor. */
export async function codeCli(binary) {
  const exe = await realpath(resolve(binary)),
    base = dirname(exe);
  const roots = [base];
  const contents =
    basename(base) === "MacOS" && basename(dirname(base)) === "Contents"
      ? dirname(base)
      : undefined;
  if (contents) roots.push(contents);
  const entries = await readdir(base, { withFileTypes: true });
  if (entries.length > 100) throw Error("CODE_CLI_DIRECTORY_LIMIT");
  for (const item of entries) {
    if (
      item.isDirectory() &&
      !item.isSymbolicLink() &&
      /^[a-f0-9]{10,40}$/.test(item.name)
    )
      roots.push(join(base, item.name));
  }
  const found = [];
  for (const root of roots) {
    const resources = join(root, root === contents ? "Resources" : "resources"),
      script = join(resources, "app", "out", "cli.js"),
      executable = exe;
    try {
      for (const path of [
        root,
        resources,
        join(resources, "app"),
        join(resources, "app", "out"),
      ]) {
        const stat = await lstat(path);
        if (
          !stat.isDirectory() ||
          stat.isSymbolicLink() ||
          (await realpath(path)) !== path
        )
          throw Error("UNSAFE_CODE_CLI");
      }
      for (const path of [script, executable]) {
        const stat = await lstat(path);
        if (
          !stat.isFile() ||
          stat.isSymbolicLink() ||
          (await realpath(path)) !== path
        )
          throw Error("UNSAFE_CODE_CLI");
      }
      found.push({ executable, script });
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  if (found.length !== 1) throw Error("CODE_CLI_MISSING_OR_AMBIGUOUS");
  return found[0];
}
