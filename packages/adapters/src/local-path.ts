import { resolve } from "node:path";

/** Absolute local path in the spelling `realpath` returns. On Windows,
 * VS Code `Uri.fsPath`, shells and `import.meta.url` may lowercase the drive
 * letter while `realpath` uppercases it; only that spelling is normalized.
 * Links and every other noncanonical form are still rejected by the guards. */
export function localPath(path: string) {
  const absolute = resolve(path);
  return process.platform === "win32"
    ? absolute.replace(/^[a-z]:/, (drive) => drive.toUpperCase())
    : absolute;
}
