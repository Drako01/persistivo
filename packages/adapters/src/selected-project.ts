import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import {
  parseStaticReviewConfig,
  verifyStaticReviewFiles,
} from "./static-review-evidence.js";
import { parseProjectConfig } from "../../core/src/project-config.js";
import {
  resolveEngine,
  type EngineFamily,
} from "../../core/src/engine-registry.js";
import { engineConfigFilename } from "./engine-config-publication.js";
export type ProjectSelection =
  | { status: "missing" | "invalid" | "conflict" }
  | {
      status: "configured";
      file: string;
      engine: EngineFamily;
      version: string;
      candidate: boolean;
      sha256: string;
    };
function missing(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
export async function inspectSelectedProject(
  root: string,
): Promise<ProjectSelection> {
  try {
    const guard = await rootGuard(root),
      names = [engineConfigFilename, "persistivo.json"];
    const files = [];
    for (const file of names) {
      await guard.verify();
      try {
        await lstat(join(guard.selected, file));
      } catch (error) {
        if (missing(error)) continue;
        throw error;
      }
      const raw = await readLocalJson(guard.selected, file, 16384);
      const staticConfig =
        file === engineConfigFilename
          ? parseStaticReviewConfig(raw.value)
          : null;
      if (staticConfig?.evidence)
        verifyStaticReviewFiles(
          file,
          staticConfig.evidence,
          staticConfig.policy ?? undefined,
        );
      const config = staticConfig
        ? {
            ...staticConfig.project,
            ...(staticConfig.evidence
              ? { evidence: staticConfig.evidence }
              : {}),
            ...(staticConfig.policy ? { policy: staticConfig.policy } : {}),
          }
        : parseProjectConfig(raw.value);
      files.push({
        file,
        config,
        sha256: createHash("sha256").update(raw.bytes).digest("hex"),
      });
    }
    await guard.verify();
    for (const file of names) {
      const f = files.find((x) => x.file === file);
      if (!f) {
        try {
          await lstat(join(guard.selected, file));
          return { status: "invalid" };
        } catch (error) {
          if (!missing(error)) throw error;
        }
        continue;
      }
      const latest = await readLocalJson(guard.selected, f.file, 16384);
      if (createHash("sha256").update(latest.bytes).digest("hex") !== f.sha256)
        return { status: "invalid" };
    }
    await guard.verify();
    if (!files.length) return { status: "missing" };
    if (
      files.length === 2 &&
      JSON.stringify(files[0]!.config) !== JSON.stringify(files[1]!.config)
    )
      return { status: "conflict" };
    const selected = files[0]!,
      profile = resolveEngine(selected.config.engine).describe(
        selected.config.version,
      );
    return {
      status: "configured",
      file: selected.file,
      engine: profile.family,
      version: profile.version,
      candidate: profile.versionStatus === "candidate",
      sha256: selected.sha256,
    };
  } catch {
    return { status: "invalid" };
  }
}
