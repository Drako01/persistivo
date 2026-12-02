import { opendir } from "node:fs/promises";
import { rootGuard, readRuntimeJournal } from "./runtime-journal-store.js";
import { readRuntimeEvidence } from "./runtime-evidence-store.js";
import { readTypedExecutionJournal } from "./typed-execution-store.js";
import { readIndependentJournal } from "./independent-journal-store.js";
import { readStatementJournal } from "./statement-store.js";
import { readBoundStatementJournal } from "./statement-binding.js";
type Family = "runtime" | "typed" | "independent" | "statement";
type Row = {
  family: Family;
  runId: string;
  status: "TERMINAL" | "INTERRUPTED" | "CORRUPT";
  claim: string;
  chainSha256: string | null;
  residual: boolean | null;
  binding: "MATCHED" | "UNVERIFIED" | "NONE";
  evidence: boolean;
};
const key = (family: Family, id: string) => family + ":" + id;
export async function qualificationHistory(root: string) {
  const { selected, verify } = await rootGuard(root),
    seen = new Map<
      string,
      {
        family: Family;
        id: string;
        unsafe: boolean;
        binding: boolean;
        evidence: boolean;
      }
    >();
  let count = 0;
  for await (const e of await opendir(selected)) {
    if (++count > 10000) throw Error("QUALIFICATION_HISTORY_ROOT_LIMIT");
    const normal =
      /^(runtime|typed|independent|statement)-([a-f0-9]{32})-(\d{3})\.json$/.exec(
        e.name,
      );
    const bound = /^statement-binding-([a-f0-9]{32})\.json$/.exec(e.name),
      evidence = /^runtime-evidence-([a-f0-9]{32})\.json$/.exec(e.name);
    const family =
        (normal?.[1] as Family | undefined) ??
        (bound ? "statement" : evidence ? "runtime" : undefined),
      id = normal?.[2] ?? bound?.[1] ?? evidence?.[1];
    if (!family || !id) continue;
    const k = key(family, id),
      row = seen.get(k) ?? {
        family,
        id,
        unsafe: false,
        binding: false,
        evidence: false,
      };
    row.unsafe ||= !e.isFile() || e.isSymbolicLink();
    row.binding ||= !!bound;
    row.evidence ||= !!evidence;
    seen.set(k, row);
    if (seen.size > 100) throw Error("QUALIFICATION_HISTORY_LIMIT");
  }
  const runs: Row[] = [];
  for (const row of [...seen.values()].sort((a, b) =>
    key(a.family, a.id) < key(b.family, b.id) ? -1 : 1,
  )) {
    await verify();
    const base = { family: row.family, runId: row.id };
    try {
      if (row.unsafe) throw Error("UNSAFE_ENTRY");
      if (row.family === "runtime") {
        const j = await readRuntimeJournal(selected, row.id);
        if (row.evidence) await readRuntimeEvidence(selected, row.id);
        runs.push({
          ...base,
          status: j.interrupted ? "INTERRUPTED" : "TERMINAL",
          claim: j.claimedResult,
          chainSha256: j.chainSha256,
          residual: j.residual,
          binding: "NONE",
          evidence: row.evidence,
        });
      } else if (row.family === "typed") {
        const j = await readTypedExecutionJournal(selected, row.id);
        runs.push({
          ...base,
          status: j.interrupted ? "INTERRUPTED" : "TERMINAL",
          claim: j.claimedResult,
          chainSha256: j.chainSha256,
          residual: null,
          binding:
            j.parent === "MATCHED"
              ? "MATCHED"
              : j.parent === "NOT_APPLICABLE"
                ? "NONE"
                : "UNVERIFIED",
          evidence: false,
        });
      } else if (row.family === "independent") {
        const j = await readIndependentJournal(selected, row.id);
        runs.push({
          ...base,
          status: j.interrupted ? "INTERRUPTED" : "TERMINAL",
          claim: j.claimedResult,
          chainSha256: j.chainSha256,
          residual: j.originResidual || j.destinationResidual,
          binding: "NONE",
          evidence: false,
        });
      } else {
        const j = await readStatementJournal(selected, row.id);
        const b = row.binding
          ? await readBoundStatementJournal(selected, row.id)
          : null;
        runs.push({
          ...base,
          status: j.interrupted ? "INTERRUPTED" : "TERMINAL",
          claim: j.claimedResult,
          chainSha256: j.chainSha256,
          residual: b ? (b.parentClean ? false : null) : null,
          binding: b ? (b.claimsConsistent ? "MATCHED" : "UNVERIFIED") : "NONE",
          evidence: false,
        });
      }
    } catch {
      runs.push({
        ...base,
        status: "CORRUPT",
        claim: "INCONCLUSIVE",
        chainSha256: null,
        residual: null,
        binding: "UNVERIFIED",
        evidence: false,
      });
    }
  }
  await verify();
  return {
    kind: "qualification-history" as const,
    runs,
    counts: {
      total: runs.length,
      terminal: runs.filter((r) => r.status === "TERMINAL").length,
      interrupted: runs.filter((r) => r.status === "INTERRUPTED").length,
      corrupt: runs.filter((r) => r.status === "CORRUPT").length,
      residual: runs.filter((r) => r.residual === true).length,
      unknownResidual: runs.filter((r) => r.residual === null).length,
      matchedBindings: runs.filter((r) => r.binding === "MATCHED").length,
    },
    provenance: "local-unverified" as const,
    verdict: "BLOCKED" as const,
    executable: false as const,
  };
}
