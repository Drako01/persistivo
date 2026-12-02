import { createHash, randomBytes } from "node:crypto";
import { opendir } from "node:fs/promises";
import type { RelationalFamily } from "../../core/src/relational-plan.js";
import { readLocalJson } from "./local-file.js";
import { publishRuntimeArtifact, rootGuard } from "./runtime-journal-store.js";

const digest = (v: string | Buffer) =>
  createHash("sha256").update(v).digest("hex");
const hex = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const id = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{32}$/.test(v);
type Stage =
  | "provision"
  | "setup"
  | "up"
  | "down"
  | "forward"
  | "backup"
  | "cleanup";
export type RelationalEvent = {
  stage: Stage;
  phase: "start" | "target" | "intent" | "observed" | "terminal";
  targetSha256: string | null;
  statementSha256: string | null;
  result: "OK" | "FAIL" | "UNKNOWN" | "BLOCKED" | null;
};
type Entry = RelationalEvent & {
  schemaVersion: 1;
  runId: string;
  engine: RelationalFamily;
  planSha256: string;
  sequence: number;
  previousSha256: string | null;
};
const filename = (runId: string, sequence: number) =>
  "relational-" + runId + "-" + String(sequence).padStart(3, "0") + ".json";
const stages = [
  "provision",
  "setup",
  "up",
  "down",
  "forward",
  "backup",
  "cleanup",
];
function validate(raw: unknown): Entry {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw Error("RELATIONAL_JOURNAL_INVALID");
  const r = raw as Record<string, unknown>;
  const keys = [
    "schemaVersion",
    "runId",
    "engine",
    "planSha256",
    "sequence",
    "previousSha256",
    "stage",
    "phase",
    "targetSha256",
    "statementSha256",
    "result",
  ];
  if (
    Object.keys(r).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(r, k)) ||
    r.schemaVersion !== 1 ||
    !id(r.runId) ||
    !["mysql", "mariadb", "sqlite"].includes(String(r.engine)) ||
    !hex(r.planSha256) ||
    typeof r.sequence !== "number" ||
    !Number.isInteger(r.sequence) ||
    r.sequence < 1 ||
    r.sequence > 999 ||
    (r.previousSha256 !== null && !hex(r.previousSha256)) ||
    !stages.includes(String(r.stage)) ||
    !["start", "target", "intent", "observed", "terminal"].includes(
      String(r.phase),
    ) ||
    (r.targetSha256 !== null && !hex(r.targetSha256)) ||
    (r.statementSha256 !== null && !hex(r.statementSha256)) ||
    (r.result !== null &&
      !["OK", "FAIL", "UNKNOWN", "BLOCKED"].includes(String(r.result)))
  )
    throw Error("RELATIONAL_JOURNAL_INVALID");
  return raw as Entry;
}
function inspect(records: readonly { entry: Entry; sha256: string }[]) {
  let previous: string | null = null,
    target: string | null = null,
    pending: Entry | null = null,
    terminal = false,
    terminalResult: Entry["result"] = null,
    observed = 0,
    failed = 0,
    unknown = 0;
  const first = records[0]?.entry;
  for (const [index, record] of records.entries()) {
    const e = record.entry;
    if (
      terminal ||
      e.sequence !== index + 1 ||
      e.previousSha256 !== previous ||
      e.runId !== first?.runId ||
      e.engine !== first?.engine ||
      e.planSha256 !== first?.planSha256
    )
      throw Error("RELATIONAL_JOURNAL_CHAIN");
    if (index === 0) {
      if (
        e.phase !== "start" ||
        e.stage !== "provision" ||
        e.targetSha256 !== null ||
        e.statementSha256 !== null ||
        e.result !== null
      )
        throw Error("RELATIONAL_JOURNAL_START");
    } else if (e.phase === "target") {
      if (
        target !== null ||
        pending ||
        e.stage !== "provision" ||
        !e.targetSha256 ||
        e.statementSha256 !== null ||
        e.result !== null
      )
        throw Error("RELATIONAL_JOURNAL_TARGET");
      target = e.targetSha256;
    } else if (e.phase === "intent") {
      if (
        !target ||
        e.targetSha256 !== target ||
        pending ||
        !e.statementSha256 ||
        e.result !== null
      )
        throw Error("RELATIONAL_JOURNAL_INTENT");
      pending = e;
    } else if (e.phase === "observed") {
      if (
        !pending ||
        e.targetSha256 !== target ||
        e.statementSha256 !== pending.statementSha256 ||
        e.stage !== pending.stage ||
        e.result === null ||
        e.result === "BLOCKED"
      )
        throw Error("RELATIONAL_JOURNAL_OBSERVATION");
      observed++;
      if (e.result === "FAIL") failed++;
      if (e.result === "UNKNOWN") unknown++;
      pending = null;
    } else if (e.phase === "terminal") {
      if (
        e.stage !== "cleanup" ||
        e.targetSha256 !== target ||
        e.statementSha256 !== null ||
        e.result === null ||
        (e.result === "OK" && (pending || failed || unknown || !target))
      )
        throw Error("RELATIONAL_JOURNAL_TERMINAL");
      terminal = true;
      terminalResult = e.result;
    } else throw Error("RELATIONAL_JOURNAL_TRANSITION");
    previous = record.sha256;
  }
  return {
    runId: first?.runId ?? null,
    engine: first?.engine ?? null,
    planSha256: first?.planSha256 ?? null,
    records: records.length,
    observed,
    failed,
    unknown,
    pending: pending !== null,
    terminal,
    terminalResult,
    targetSha256: target,
    chainSha256: previous,
    provenance: "local-unverified" as const,
    resumeAllowed: false as const,
    cleanupAuthority: false as const,
    release: "INCONCLUSIVE" as const,
  };
}
export async function createRelationalJournal(
  root: string,
  engine: RelationalFamily,
  planSha256: string,
) {
  const guard = await rootGuard(root),
    runId = randomBytes(16).toString("hex");
  const records: { entry: Entry; sha256: string }[] = [];
  let writing = false,
    broken = false;
  return {
    runId,
    append: async (event: RelationalEvent) => {
      if (writing || broken) throw Error("RELATIONAL_JOURNAL_BLOCKED");
      writing = true;
      try {
        const entry = validate({
          schemaVersion: 1,
          runId,
          engine,
          planSha256,
          sequence: records.length + 1,
          previousSha256: records.at(-1)?.sha256 ?? null,
          ...event,
        });
        const bytes = JSON.stringify(entry) + "\n",
          sha256 = digest(bytes);
        inspect([...records, { entry, sha256 }]);
        await guard.verify();
        await publishRuntimeArtifact(
          guard.selected,
          filename(runId, entry.sequence),
          bytes,
        );
        await guard.verify();
        records.push({ entry, sha256 });
      } catch (e) {
        broken = true;
        throw e;
      } finally {
        writing = false;
      }
    },
  };
}
export async function reviewRelationalJournal(root: string, runId: string) {
  if (!id(runId)) throw Error("RELATIONAL_JOURNAL_ID");
  const guard = await rootGuard(root),
    names: string[] = [];
  let seen = 0;
  for await (const item of await opendir(guard.selected)) {
    if (++seen > 10000) throw Error("RELATIONAL_JOURNAL_LIMIT");
    if (!item.name.startsWith("relational-" + runId + "-")) continue;
    if (!item.isFile() || item.isSymbolicLink())
      throw Error("RELATIONAL_JOURNAL_INVALID");
    names.push(item.name);
    if (names.length > 999) throw Error("RELATIONAL_JOURNAL_LIMIT");
  }
  if (!names.length) throw Error("RELATIONAL_JOURNAL_MISSING");
  names.sort();
  const records = [];
  for (const [index, file] of names.entries()) {
    if (file !== filename(runId, index + 1))
      throw Error("RELATIONAL_JOURNAL_GAP");
    await guard.verify();
    const raw = await readLocalJson(guard.selected, file, 8192);
    const entry = validate(raw.value);
    if (entry.runId !== runId) throw Error("RELATIONAL_JOURNAL_ID");
    records.push({ entry, sha256: digest(raw.bytes) });
  }
  await guard.verify();
  return inspect(records);
}
