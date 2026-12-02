import { randomBytes } from "node:crypto";
import { opendir } from "node:fs/promises";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import {
  inspectTypedJournal,
  parseTypedBinding,
  parseTypedJournalEntry,
  typedJournalLimit,
  type TypedCheckpoint,
  type TypedJournalBinding,
} from "../../core/src/typed-execution-journal.js";
import {
  rootGuard,
  publishRuntimeArtifact,
  readRuntimeJournal,
} from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
const name = (id: string, seq: number) =>
  "typed-" + id + "-" + String(seq).padStart(3, "0") + ".json";
export async function createTypedExecutionJournal(
  root: string,
  binding: TypedJournalBinding,
) {
  const b = parseTypedBinding(binding),
    { selected, verify } = await rootGuard(root),
    runId = randomBytes(16).toString("hex");
  const records: { entry: unknown; sha256: string }[] = [];
  let busy = false,
    failed = false;
  return {
    runId,
    append: async (checkpoint: TypedCheckpoint) => {
      if (busy || failed) throw new Error("TYPED_JOURNAL_BLOCKED");
      busy = true;
      try {
        const seq = records.length + 1,
          entry = parseTypedJournalEntry({
            schemaVersion: 1,
            kind: "typed-execution-checkpoint",
            runId,
            seq,
            previousSha256: records.at(-1)?.sha256 ?? null,
            binding: b,
            checkpoint,
          });
        const bytes = JSON.stringify(entry) + "\n",
          digest = hash(bytes);
        inspectTypedJournal([...records, { entry, sha256: digest }]);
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
export async function readTypedExecutionJournal(root: string, input: string) {
  const runId = runtimeRunId(input),
    { selected, verify } = await rootGuard(root),
    matches: string[] = [];
  let scanned = 0;
  for await (const item of await opendir(selected)) {
    if (++scanned > 10000) throw new Error("TYPED_ROOT_LIMIT");
    if (!item.name.startsWith("typed-" + runId + "-")) continue;
    if (
      !item.isFile() ||
      item.isSymbolicLink() ||
      !/^typed-[a-f0-9]{32}-\d{3}\.json$/.test(item.name)
    )
      throw new Error("INVALID_TYPED_ENTRY");
    matches.push(item.name);
    if (matches.length > typedJournalLimit)
      throw new Error("TYPED_JOURNAL_LIMIT");
  }
  matches.sort();
  const records = [];
  for (const [i, file] of matches.entries()) {
    if (file !== name(runId, i + 1)) throw new Error("TYPED_JOURNAL_GAP");
    await verify();
    const raw = await readLocalJson(selected, file, 8192),
      entry = parseTypedJournalEntry(raw.value);
    if (entry.runId !== runId) throw new Error("TYPED_RUN_MISMATCH");
    records.push({ entry, sha256: hash(raw.bytes) });
  }
  const review = inspectTypedJournal(records);
  let parent: "NOT_APPLICABLE" | "MATCHED" | "UNVERIFIED" = "NOT_APPLICABLE";
  if (review.binding.parentRunId) {
    parent = "UNVERIFIED";
    try {
      const p = await readRuntimeJournal(selected, review.binding.parentRunId);
      if (
        p.configSha256 === review.binding.configSha256 &&
        p.executionSha256 === review.binding.executionSha256 &&
        p.targetSha256 === review.binding.targetSha256 &&
        !p.interrupted &&
        p.claimedCleanup === "CLEANED" &&
        p.claimedResult === "PASS"
      )
        parent = "MATCHED";
    } catch {}
  }
  await verify();
  return { ...review, parent };
}
