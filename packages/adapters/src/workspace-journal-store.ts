import { randomBytes } from "node:crypto";
import { opendir } from "node:fs/promises";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import { workspaceLimits } from "../../core/src/workspace-sql.js";
import {
  inspectWorkspaceJournal,
  parseWorkspaceJournalRecord,
  type WorkspaceEvent,
  type WorkspaceStep,
} from "../../core/src/workspace-journal.js";
import { rootGuard, publishRuntimeArtifact } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
const name = (id: string, seq: number) =>
  "workspace-" + id + "-" + String(seq).padStart(3, "0") + ".json";
export async function createWorkspaceJournal(
  root: string,
  planSha256: string,
  steps: readonly WorkspaceStep[],
) {
  const { selected, verify } = await rootGuard(root),
    runId = randomBytes(16).toString("hex"),
    records: { entry: unknown; sha256: string }[] = [];
  const specs = steps.map((s) => ({
    ordinal: s.ordinal,
    compiledSha256: s.compiledSha256,
  }));
  let busy = false,
    failed = false;
  return {
    runId,
    append: async (event: WorkspaceEvent) => {
      if (busy || failed) throw Error("WORKSPACE_JOURNAL_WRITE_BLOCKED");
      busy = true;
      try {
        const seq = records.length + 1,
          entry = parseWorkspaceJournalRecord({
            schemaVersion: 1,
            kind: "workspace-checkpoint",
            runId,
            planSha256,
            seq,
            previousSha256: records.at(-1)?.sha256 ?? null,
            event,
          });
        const bytes = JSON.stringify(entry) + "\n",
          digest = hash(bytes);
        inspectWorkspaceJournal(planSha256, specs, [
          ...records,
          { entry, sha256: digest },
        ]);
        await verify();
        await publishRuntimeArtifact(selected, name(runId, seq), bytes);
        await verify();
        records.push({ entry, sha256: digest });
      } catch (e) {
        failed = true;
        throw e;
      } finally {
        busy = false;
      }
    },
  };
}
export async function readWorkspaceJournal(
  root: string,
  run: string,
  planSha256: string,
  steps: readonly WorkspaceStep[],
) {
  const runId = runtimeRunId(run),
    { selected, verify } = await rootGuard(root),
    matches: string[] = [];
  let scanned = 0;
  for await (const e of await opendir(selected)) {
    if (++scanned > 10000) throw Error("WORKSPACE_JOURNAL_ROOT_LIMIT");
    if (!e.name.startsWith("workspace-" + runId + "-")) continue;
    if (
      !e.isFile() ||
      e.isSymbolicLink() ||
      !/^workspace-[a-f0-9]{32}-\d{3}\.json$/.test(e.name)
    )
      throw Error("WORKSPACE_JOURNAL_ENTRY");
    matches.push(e.name);
    if (matches.length > workspaceLimits.statements * 2)
      throw Error("WORKSPACE_JOURNAL_LIMIT");
  }
  const records = [];
  for (const [i, p] of matches.sort().entries()) {
    if (p !== name(runId, i + 1)) throw Error("WORKSPACE_JOURNAL_GAP");
    await verify();
    const raw = await readLocalJson(selected, p, 8192),
      entry = parseWorkspaceJournalRecord(raw.value);
    if (entry.runId !== runId) throw Error("WORKSPACE_RUN_MISMATCH");
    records.push({ entry, sha256: hash(raw.bytes) });
  }
  await verify();
  return inspectWorkspaceJournal(planSha256, steps, records);
}
