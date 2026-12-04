import { opendir } from "node:fs/promises";
import { readIndependentJournal } from "./independent-journal-store.js";
import { readRuntimeJournal, rootGuard } from "./runtime-journal-store.js";
import { hash } from "./runtime-preflight.js";
import { reviewM5RelationalRun } from "./m5-evidence-review.js";

type Family = "relational" | "runtime" | "independent" | "workspace";
type Status = "REVIEWED" | "SELECTION_REQUIRED" | "CORRUPT";
const pattern =
  /^(relational|runtime|independent|workspace)-([a-f0-9]{32})-\d{3}\.json$/;
const bindings = /^workspace-(?:independent-)?binding-([a-f0-9]{32})\.json$/;
export async function m5RunHistory(root: string, prefix?: string) {
  if (prefix !== undefined && !/^[a-f0-9]{1,32}$/.test(prefix))
    throw Error("M5_INVALID_FILTER");
  const guard = await rootGuard(root);
  const runs = new Map<
    string,
    { family: Family; runId: string; unsafe: boolean }
  >();
  let scanned = 0,
    partial = false;
  for await (const entry of await opendir(guard.selected)) {
    if (++scanned > 10000) {
      partial = true;
      break;
    }
    const m = pattern.exec(entry.name),
      b = bindings.exec(entry.name);
    if (!m && !b) continue;
    const family = (m?.[1] ?? "workspace") as Family,
      runId = (m?.[2] ?? b?.[1])!;
    const key = family + ":" + runId;
    if (!runs.has(key) && runs.size >= 100) {
      partial = true;
      continue;
    }
    const unsafe = !entry.isFile() || entry.isSymbolicLink();
    runs.set(key, { family, runId, unsafe: unsafe || !!runs.get(key)?.unsafe });
  }
  const rows = [];
  for (const { family, runId, unsafe } of [...runs.values()].sort((a, b) =>
    (a.family + a.runId).localeCompare(b.family + b.runId),
  )) {
    if (prefix && !runId.startsWith(prefix)) continue;
    let status: Status = unsafe ? "CORRUPT" : "SELECTION_REQUIRED";
    let digest: string | null = null,
      outcome: string | null = null,
      cleanup: string | null = null;
    if (unsafe) partial = true;
    else if (family === "relational") {
      try {
        const review = await reviewM5RelationalRun(guard.selected, runId);
        digest = review.sha256;
        outcome = review.report.outcome;
        cleanup = review.report.cleanup;
        status = "REVIEWED";
      } catch {
        status = "CORRUPT";
        partial = true;
      }
    } else if (family === "runtime" || family === "independent") {
      try {
        const j =
          family === "runtime"
            ? await readRuntimeJournal(guard.selected, runId)
            : await readIndependentJournal(guard.selected, runId);
        digest = j.chainSha256;
        outcome = j.cancelled === true ? "CANCELLED" : j.claimedResult;
        cleanup =
          "claimedCleanup" in j
            ? j.claimedCleanup
            : !j.interrupted && !j.originResidual && !j.destinationResidual
              ? "CLEANED"
              : "UNKNOWN";
      } catch {
        status = "CORRUPT";
        partial = true;
      }
    }
    rows.push({ family, runId, status, digest, outcome, cleanup });
  }
  await guard.verify();
  return {
    kind: "m5-run-history",
    projectSha256: hash(guard.selected),
    rows,
    partial,
    limits: { maxRuns: 100, maxEntries: 10000 },
    provenance: "local-unverified",
    release: "INCONCLUSIVE",
    automaticDeletion: false,
  };
}
