import { expectedSnapshot } from "./typed-migration-observation.js";
import { randomBytes } from "node:crypto";
import { opendir } from "node:fs/promises";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import {
  inspectStatementJournal,
  parseStatementRecord,
  statementLimit,
  type StatementEvent,
} from "../../core/src/statement-journal.js";
import { statementProgram } from "./statement-program.js";
import { rootGuard, publishRuntimeArtifact } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
function verifyObservation(event: StatementEvent) {
  if (event.phase !== "observed" || event.result !== "OK") return;
  const step = statementProgram().steps[event.ordinal - 1];
  if (
    step?.snapshot &&
    event.observationSha256 !==
      hash(JSON.stringify(expectedSnapshot(step.snapshot)))
  )
    throw Error("STATEMENT_SNAPSHOT_DIGEST_MISMATCH");
}
const name = (id: string, seq: number) =>
  "statement-" + id + "-" + String(seq).padStart(3, "0") + ".json";
export async function createStatementJournal(root: string) {
  const { selected, verify } = await rootGuard(root),
    runId = randomBytes(16).toString("hex"),
    { specs, planSha256 } = statementProgram();
  const records: { entry: unknown; sha256: string }[] = [];
  let busy = false,
    failed = false;
  return {
    runId,
    planSha256,
    append: async (event: StatementEvent) => {
      if (busy || failed) throw Error("STATEMENT_JOURNAL_WRITE_BLOCKED");
      busy = true;
      try {
        const seq = records.length + 1,
          entry = parseStatementRecord({
            schemaVersion: 1,
            kind: "statement-checkpoint",
            runId,
            planSha256,
            seq,
            previousSha256: records.at(-1)?.sha256 ?? null,
            event,
          });
        verifyObservation(entry.event);
        const bytes = JSON.stringify(entry) + "\n",
          digest = hash(bytes);
        inspectStatementJournal(specs, planSha256, [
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
export async function readStatementJournal(root: string, input: string) {
  const runId = runtimeRunId(input),
    { selected, verify } = await rootGuard(root),
    { specs, planSha256 } = statementProgram(),
    matches: string[] = [];
  let scanned = 0;
  for await (const item of await opendir(selected)) {
    if (++scanned > 10000) throw Error("STATEMENT_ROOT_LIMIT");
    if (!item.name.startsWith("statement-" + runId + "-")) continue;
    if (
      !item.isFile() ||
      item.isSymbolicLink() ||
      !/^statement-[a-f0-9]{32}-\d{3}\.json$/.test(item.name)
    )
      throw Error("INVALID_STATEMENT_ENTRY");
    matches.push(item.name);
    if (matches.length > statementLimit * 2)
      throw Error("STATEMENT_JOURNAL_LIMIT");
  }
  const records = [];
  for (const [i, file] of matches.sort().entries()) {
    if (file !== name(runId, i + 1)) throw Error("STATEMENT_JOURNAL_GAP");
    await verify();
    const raw = await readLocalJson(selected, file, 8192),
      entry = parseStatementRecord(raw.value);
    verifyObservation(entry.event);
    if (entry.runId !== runId) throw Error("STATEMENT_RUN_MISMATCH");
    records.push({ entry, sha256: hash(raw.bytes) });
  }
  await verify();
  return inspectStatementJournal(specs, planSha256, records);
}
