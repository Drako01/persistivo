import {
  parseWaiverPolicy,
  evaluateWaiverPolicy,
} from "../../core/src/waiver-contract.js";
import { buildOfflineEvidence } from "../../core/src/offline-evidence.js";
import { readLocalJson } from "./local-file.js";
import { analyzeProject } from "./metadata-analysis.js";
import { rootGuard } from "./runtime-journal-store.js";
import { hash } from "./runtime-preflight.js";
export async function reviewProjectPolicy(
  root: string,
  config: string,
  file: string,
) {
  const { selected, verify } = await rootGuard(root),
    raw = await readLocalJson(selected, file, 1024 * 1024),
    policy = parseWaiverPolicy(raw.value);
  const { project, report } = await analyzeProject(selected, config);
  const review = evaluateWaiverPolicy(
    report.migrations.flatMap((m) => m.findings),
    policy,
  );
  if (
    hash((await readLocalJson(selected, file, 1024 * 1024)).bytes) !==
    hash(raw.bytes)
  )
    throw Error("POLICY_CHANGED");
  await verify();
  return {
    ...review,
    configSha256: project.configSha256,
    policySha256: hash(raw.bytes),
    reportSha256: hash(JSON.stringify(buildOfflineEvidence(report))),
    unknownFiles: report.analysis.unknownFiles,
    duplicateOrdinals: report.duplicates.length,
    orderingGaps: report.gaps.length,
  };
}
