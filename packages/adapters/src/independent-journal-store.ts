import { randomBytes } from "node:crypto";
import { opendir } from "node:fs/promises";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import {
  inspectIndependentJournal,
  parseIndependentEntry,
  type IndependentCheckpoint,
} from "../../core/src/independent-journal.js";
import { rootGuard, publishRuntimeArtifact } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
const filename = (id: string, seq: number) =>
  "independent-" + id + "-" + String(seq).padStart(3, "0") + ".json";
export async function createIndependentJournal(root: string) {
  const { selected, verify } = await rootGuard(root),
    runId = randomBytes(16).toString("hex");
  const records: { entry: unknown; sha256: string }[] = [];
  let writing = false,
    failed = false;
  return {
    runId,
    append: async (checkpoint: IndependentCheckpoint) => {
      if (writing || failed) throw new Error("INDEPENDENT_JOURNAL_BLOCKED");
      writing = true;
      try {
        const seq = records.length + 1,
          entry = parseIndependentEntry({
            schemaVersion: 1,
            kind: "independent-recovery-checkpoint",
            runId,
            seq,
            previousSha256: records.at(-1)?.sha256 ?? null,
            checkpoint,
          });
        const bytes = JSON.stringify(entry) + "\n",
          digest = hash(bytes);
        inspectIndependentJournal([...records, { entry, sha256: digest }]);
        await verify();
        await publishRuntimeArtifact(selected, filename(runId, seq), bytes);
        await verify();
        records.push({ entry, sha256: digest });
      } catch (e) {
        failed = true;
        throw e;
      } finally {
        writing = false;
      }
    },
  };
}
export async function readIndependentJournal(root: string, id: string) {
  const runId = runtimeRunId(id),
    { selected, verify } = await rootGuard(root),
    matches: string[] = [];
  let entries = 0;
  for await (const item of await opendir(selected)) {
    if (++entries > 10000) throw new Error("INDEPENDENT_ROOT_LIMIT");
    if (!item.name.startsWith("independent-" + runId + "-")) continue;
    if (
      !item.isFile() ||
      item.isSymbolicLink() ||
      !/^independent-[a-f0-9]{32}-\d{3}\.json$/.test(item.name)
    )
      throw new Error("INVALID_INDEPENDENT_ENTRY");
    matches.push(item.name);
    if (matches.length > 32) throw new Error("INDEPENDENT_LIMIT");
  }
  matches.sort();
  const records = [];
  for (const [i, file] of matches.entries()) {
    if (file !== filename(runId, i + 1)) throw new Error("INDEPENDENT_GAP");
    await verify();
    const raw = await readLocalJson(selected, file, 8192),
      entry = parseIndependentEntry(raw.value);
    if (entry.runId !== runId) throw new Error("INDEPENDENT_ID_MISMATCH");
    records.push({ entry, sha256: hash(raw.bytes) });
  }
  await verify();
  return inspectIndependentJournal(records);
}
