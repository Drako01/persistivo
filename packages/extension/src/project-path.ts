import type { Uri } from "vscode";
import { localPath } from "../../adapters/src/local-path.js";

// Uri.fsPath lowercases Windows drive letters; localPath normalizes only that
// spelling. Filesystem guards still reject links and other noncanonical paths.
export const projectPath = (uri: Uri) => localPath(uri.fsPath);
