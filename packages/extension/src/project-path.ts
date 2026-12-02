import type { Uri } from "vscode";

// Uri.fsPath lowercases Windows drive letters. Normalize only that spelling;
// filesystem guards still reject links and other noncanonical paths.
export const projectPath = (uri: Uri) =>
  process.platform === "win32"
    ? uri.fsPath.replace(/^[a-z]:/, (drive) => drive.toUpperCase())
    : uri.fsPath;
