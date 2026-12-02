import { createHash } from "node:crypto";
import { readLocalJson } from "./local-file.js";
import { inspectRunJournal } from "../../core/src/run-journal.js";
import { summarizeJournal } from "../../core/src/journal-summary.js";
const digest = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export async function journalSummary(
  root: string,
  file: string,
  expected?: string,
) {
  if (expected !== undefined && !/^[a-f0-9]{64}$/.test(expected))
    throw new Error("INVALID_HASH");
  const raw = await readLocalJson(root, file, 5 * 1024 * 1024);
  const inputSha256 = digest(raw.bytes);
  if (expected !== undefined && expected !== inputSha256)
    throw new Error("JOURNAL_DIGEST_MISMATCH");
  const normalized = inspectRunJournal(raw.value).journal;
  return summarizeJournal(
    normalized,
    inputSha256,
    digest(JSON.stringify(normalized)),
  );
}
