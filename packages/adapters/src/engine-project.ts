import { parseEngineProjectConfig } from "../../core/src/engine-project-config.js";
import { createHash } from "node:crypto";
import { exactRecord } from "../../core/src/rehearsal-contract.js";
import { resolveEngine } from "../../core/src/engine-registry.js";
import {
  parseWaiverPolicy,
  evaluateWaiverPolicy,
} from "../../core/src/waiver-contract.js";
import { analyzeEngineDirectory } from "./engine-analysis.js";
import { readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
const hash = (v: Buffer) => createHash("sha256").update(v).digest("hex");
export async function analyzeEngineProject(
  root: string,
  file: string,
  waiver?: string,
) {
  const guard = await rootGuard(root),
    raw = await readLocalJson(guard.selected, file, 16384),
    r = parseEngineProjectConfig(raw.value);
  const profile = resolveEngine(r.engine).describe(r.version);
  const report = await analyzeEngineDirectory(
    guard.selected,
    r.engine,
    r.version,
    r.directory,
  );
  if (
    hash((await readLocalJson(guard.selected, file, 16384)).bytes) !==
    hash(raw.bytes)
  )
    throw Error("ENGINE_CONFIG_CHANGED");
  let policy = null;
  if (waiver !== undefined) {
    const data = await readLocalJson(guard.selected, waiver, 1024 * 1024),
      v = exactRecord(data.value, [
        "schemaVersion",
        "engine",
        "version",
        "policy",
      ]);
    if (
      v.schemaVersion !== 1 ||
      v.engine !== profile.family ||
      v.version !== profile.version
    )
      throw Error("ENGINE_POLICY_BINDING");
    policy = {
      ...evaluateWaiverPolicy(
        report.migrations.flatMap((m) => m.findings),
        parseWaiverPolicy(v.policy),
      ),
      policySha256: hash(data.bytes),
    };
    if (
      hash((await readLocalJson(guard.selected, waiver, 1024 * 1024)).bytes) !==
      hash(data.bytes)
    )
      throw Error("ENGINE_POLICY_CHANGED");
  }
  await guard.verify();
  return {
    configSha256: hash(raw.bytes),
    report,
    policy,
    release: "INCONCLUSIVE" as const,
    executable: false as const,
  };
}
