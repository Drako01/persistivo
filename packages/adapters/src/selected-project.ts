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
  describeProductEngine,
  type ProductEngineFamily,
} from "../../core/src/product-engine-registry.js";
import { compileRelationalPlan } from "../../core/src/relational-plan.js";
import { parseMongoFixturePlan } from "../../core/src/mongodb-plan.js";
import { parseSqlServerFixturePlan } from "../../core/src/sqlserver-fixture-plan.js";
import { engineConfigFilename } from "./engine-config-publication.js";
import { localPath } from "./local-path.js";
export type ProjectSelection =
  | { status: "missing" | "invalid" | "conflict" }
  | {
      status: "configured";
      file: string;
      engine: ProductEngineFamily;
      fixture?: true;
      workspacePlan?: true;
      version: string;
      candidate: boolean;
      sha256: string;
    };
function missing(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
export async function inspectSelectedProject(
  root: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
): Promise<ProjectSelection> {
  try {
    const guard = binding ?? (await rootGuard(root));
    if (guard.selected !== localPath(root)) throw Error("PROJECT_ROOT_CHANGED");
    await guard.verify();
    const names = [
      engineConfigFilename,
      "persistivo.json",
      "relational.json",
      "mongo-plan.json",
      "sqlserver-plan.json",
    ];
    const files = [];
    for (const file of names) {
      await guard.verify();
      try {
        await lstat(join(guard.selected, file));
      } catch (error) {
        if (missing(error)) continue;
        throw error;
      }
      const raw = await readLocalJson(
        guard.selected,
        file,
        file === "relational.json" ? 262144 : 16384,
      );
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
        : file === "persistivo.json"
          ? parseProjectConfig(raw.value)
          : file === "relational.json"
            ? compileRelationalPlan(raw.value)
            : file === "mongo-plan.json"
              ? {
                  ...parseMongoFixturePlan(raw.value),
                  engine: "mongodb" as const,
                }
              : {
                  ...parseSqlServerFixturePlan(raw.value),
                  engine: "sqlserver" as const,
                };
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
      const latest = await readLocalJson(
        guard.selected,
        f.file,
        f.file === "relational.json" ? 262144 : 16384,
      );
      if (createHash("sha256").update(latest.bytes).digest("hex") !== f.sha256)
        return { status: "invalid" };
    }
    await guard.verify();
    if (!files.length) return { status: "missing" };
    if (
      files.length > 2 ||
      (files.length === 2 &&
        (files.some(
          (f) => ![engineConfigFilename, "persistivo.json"].includes(f.file),
        ) ||
          JSON.stringify(files[0]!.config) !==
            JSON.stringify(files[1]!.config)))
    )
      return { status: "conflict" };
    const selected = files[0]!,
      profile = describeProductEngine(
        selected.config.engine,
        selected.config.version,
      );
    return {
      status: "configured",
      file: selected.file,
      engine: profile.family,
      version: profile.version,
      candidate: profile.versionStatus === "candidate",
      sha256: selected.sha256,
      ...(selected.file === "persistivo.json" &&
      "integrity" in selected.config &&
      selected.config.integrity
        ? { workspacePlan: true as const }
        : {}),
      ...(![engineConfigFilename, "persistivo.json"].includes(selected.file)
        ? { fixture: true as const }
        : {}),
    };
  } catch {
    return { status: "invalid" };
  }
}
