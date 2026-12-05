import { randomBytes } from "node:crypto";
import { opendir } from "node:fs/promises";
import {
  exactRecord,
  sha256,
  boundedInteger,
} from "../../core/src/rehearsal-contract.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import { hash } from "./runtime-preflight.js";
import { publishRuntimeArtifact, rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { progressCounter, type RuntimeObserver } from "./operation-progress.js";
import { localPath } from "./local-path.js";

type Binding = {
  runId: string;
  receiptSha256: string;
  parentChainSha256: string;
  approvalSha256: string;
};
type Action = "container" | "file" | "directory";
type Event = {
  phase: "approved" | "intent" | "observed" | "completed";
  targetSha256: string | null;
  action: Action | null;
  outcome: "ABSENT" | "UNKNOWN" | "CLEANED" | "PARTIAL" | null;
};
const filename = (runId: string, attempt: string, n: number) =>
  "cleanup-" +
  runtimeRunId(runId) +
  "-" +
  runtimeRunId(attempt) +
  "-" +
  String(n).padStart(2, "0") +
  ".json";
function binding(input: Binding) {
  return {
    runId: runtimeRunId(input.runId),
    receiptSha256: sha256(input.receiptSha256),
    parentChainSha256: sha256(input.parentChainSha256),
    approvalSha256: sha256(input.approvalSha256),
  };
}
function validate(e: Event) {
  if (e.phase === "approved") {
    if (e.targetSha256 !== null || e.action !== null || e.outcome !== null)
      throw Error("CLEANUP_JOURNAL_EVENT");
  } else if (e.phase === "completed") {
    if (
      e.targetSha256 !== null ||
      e.action !== null ||
      (e.outcome !== "CLEANED" && e.outcome !== "PARTIAL")
    )
      throw Error("CLEANUP_JOURNAL_EVENT");
  } else if (e.phase === "intent" || e.phase === "observed") {
    sha256(e.targetSha256);
    if (
      typeof e.action !== "string" ||
      !["container", "file", "directory"].includes(e.action) ||
      (e.phase === "intent"
        ? e.outcome !== null
        : e.outcome !== "ABSENT" && e.outcome !== "UNKNOWN")
    )
      throw Error("CLEANUP_JOURNAL_EVENT");
  } else throw Error("CLEANUP_JOURNAL_EVENT");
}
export async function createCleanupAttempt(
  root: string,
  input: Binding,
  observer?: RuntimeObserver,
) {
  const b = binding(input),
    guard = await rootGuard(root),
    attemptId = randomBytes(16).toString("hex");
  const notify = progressCounter(observer);
  let seq = 0,
    previous: string | null = null,
    blocked = false,
    complete = false,
    removing = false;
  const targets = new Set<string>();
  const append = async (e: Event) => {
    if (blocked || complete || seq >= 12)
      throw Error("CLEANUP_JOURNAL_BLOCKED");
    validate(e);
    blocked = true;
    const raw = {
      schemaVersion: 1,
      kind: "owned-cleanup-checkpoint",
      ...b,
      attemptId,
      sequence: seq + 1,
      previousSha256: previous,
      event: e,
    };
    previous = await publishRuntimeArtifact(
      guard.selected,
      filename(b.runId, attemptId, seq + 1),
      JSON.stringify(raw) + "\n",
      guard,
    );
    seq++;
    blocked = false;
    notify("cleanup:" + e.phase);
  };
  await append({
    phase: "approved",
    targetSha256: null,
    action: null,
    outcome: null,
  });
  return {
    attemptId,
    async remove(
      action: Action,
      targetSha256: string,
      operation: () => Promise<void>,
      absent: () => Promise<boolean>,
    ) {
      sha256(targetSha256);
      if (removing || blocked || complete || targets.has(targetSha256))
        throw Error("CLEANUP_JOURNAL_BLOCKED");
      removing = true;
      targets.add(targetSha256);
      await append({ phase: "intent", targetSha256, action, outcome: null });
      try {
        await operation();
        if (!(await absent())) throw Error("CLEANUP_RESIDUAL");
      } catch (error) {
        await append({
          phase: "observed",
          targetSha256,
          action,
          outcome: "UNKNOWN",
        });
        blocked = true;
        throw error;
      }
      await append({
        phase: "observed",
        targetSha256,
        action,
        outcome: "ABSENT",
      });
      removing = false;
    },
    async finish(outcome: "CLEANED" | "PARTIAL") {
      if (removing || blocked || complete)
        throw Error("CLEANUP_JOURNAL_BLOCKED");
      await append({
        phase: "completed",
        targetSha256: null,
        action: null,
        outcome,
      });
      complete = true;
      return { cleanupAttemptId: attemptId, cleanupChainSha256: previous! };
    },
  };
}
export async function reviewCleanupAttempt(
  root: string,
  runId: string,
  attemptId: string,
  current: () => boolean = () => true,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root)) throw Error("CLEANUP_ROOT_CHANGED");
  const active = async () => {
    if (!current()) throw Error("CLEANUP_REVIEW_CANCELLED");
    await guard.verify();
  };
  await active();
  const prefix =
    "cleanup-" + runtimeRunId(runId) + "-" + runtimeRunId(attemptId) + "-";
  const inventory = async () => {
    await active();
    const names: string[] = [];
    let count = 0;
    for await (const item of await opendir(guard.selected)) {
      if (!current()) throw Error("CLEANUP_REVIEW_CANCELLED");
      if (++count > 10000) throw Error("CLEANUP_JOURNAL_LIMIT");
      if (!item.name.startsWith(prefix)) continue;
      if (!item.isFile() || item.isSymbolicLink() || names.length >= 12)
        throw Error("CLEANUP_JOURNAL_INVALID");
      names.push(item.name);
    }
    return names.sort();
  };
  const names = await inventory();
  if (!names.length) throw Error("CLEANUP_JOURNAL_MISSING");
  const digests = new Map<string, string>();
  let previous: string | null = null,
    pending: Event | null = null,
    completed = false,
    uncertain = false,
    removed = 0,
    identity: string | null = null;
  let parentChainSha256: string | null = null;
  let receiptSha256: string | null = null,
    approvalSha256: string | null = null;
  const targets = new Set<string>();
  const observations: {
    targetSha256: string;
    action: Action;
    outcome: "ABSENT" | "UNKNOWN";
  }[] = [];
  for (const [i, name] of names.entries()) {
    if (name !== filename(runId, attemptId, i + 1) || completed || uncertain)
      throw Error("CLEANUP_JOURNAL_CHAIN");
    await active();
    const raw = await readLocalJson(guard.selected, name, 8192),
      r = exactRecord(raw.value, [
        "schemaVersion",
        "kind",
        "runId",
        "receiptSha256",
        "parentChainSha256",
        "approvalSha256",
        "attemptId",
        "sequence",
        "previousSha256",
        "event",
      ]);
    if (
      r.schemaVersion !== 1 ||
      r.kind !== "owned-cleanup-checkpoint" ||
      r.runId !== runId ||
      r.attemptId !== attemptId ||
      boundedInteger(r.sequence, 1, 12) !== i + 1 ||
      r.previousSha256 !== previous
    )
      throw Error("CLEANUP_JOURNAL_CHAIN");
    const current = JSON.stringify([
      sha256(r.receiptSha256),
      sha256(r.parentChainSha256),
      sha256(r.approvalSha256),
    ]);
    if (identity !== null && current !== identity)
      throw Error("CLEANUP_JOURNAL_CHAIN");
    identity = current;
    parentChainSha256 = sha256(r.parentChainSha256);
    receiptSha256 = sha256(r.receiptSha256);
    approvalSha256 = sha256(r.approvalSha256);
    const event = exactRecord(r.event, [
      "phase",
      "targetSha256",
      "action",
      "outcome",
    ]) as Event;
    validate(event);
    if (i === 0 ? event.phase !== "approved" : event.phase === "approved")
      throw Error("CLEANUP_JOURNAL_CHAIN");
    if (event.phase === "intent") {
      if (pending || targets.has(event.targetSha256!))
        throw Error("CLEANUP_JOURNAL_CHAIN");
      targets.add(event.targetSha256!);
      pending = event;
    } else if (event.phase === "observed") {
      if (
        !pending ||
        pending.action !== event.action ||
        pending.targetSha256 !== event.targetSha256
      )
        throw Error("CLEANUP_JOURNAL_CHAIN");
      pending = null;
      observations.push({
        targetSha256: event.targetSha256!,
        action: event.action!,
        outcome: event.outcome as "ABSENT" | "UNKNOWN",
      });
      if (event.outcome === "UNKNOWN") uncertain = true;
      else removed++;
    } else if (event.phase === "completed") {
      if (pending) throw Error("CLEANUP_JOURNAL_CHAIN");
      completed = true;
      uncertain = event.outcome === "PARTIAL";
    }
    previous = hash(raw.bytes);
    digests.set(name, previous);
  }
  for (const [name, digest] of digests) {
    await active();
    if (
      hash((await readLocalJson(guard.selected, name, 8192)).bytes) !== digest
    )
      throw Error("CLEANUP_JOURNAL_CHANGED");
  }
  if (JSON.stringify(await inventory()) !== JSON.stringify(names))
    throw Error("CLEANUP_JOURNAL_CHANGED");
  await active();
  return {
    runId,
    attemptId,
    parentChainSha256,
    receiptSha256,
    approvalSha256,
    observations,
    chainSha256: previous,
    removed,
    completed,
    pending: !!pending,
    uncertain,
    provenance: "local-unverified" as const,
    release: "INCONCLUSIVE" as const,
    resumeAuthorized: false as const,
    cleanupAuthorized: false as const,
  };
}

/** Offline review only: no imported attempt can authorize any deletion. */
export async function reviewCleanupAttempts(
  root: string,
  runId: string,
  current: () => boolean = () => true,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root)) throw Error("CLEANUP_ROOT_CHANGED");
  const prefix = "cleanup-" + runtimeRunId(runId) + "-";
  const inventory = async () => {
    if (!current()) throw Error("CLEANUP_REVIEW_CANCELLED");
    await guard.verify();
    const attempts = new Set<string>();
    let count = 0;
    for await (const item of await opendir(guard.selected)) {
      if (!current()) throw Error("CLEANUP_REVIEW_CANCELLED");
      if (++count > 10000) throw Error("CLEANUP_JOURNAL_LIMIT");
      if (!item.name.startsWith(prefix)) continue;
      const match = /^([a-f0-9]{32})-\d{2}\.json$/.exec(
        item.name.slice(prefix.length),
      );
      if (!match || !item.isFile() || item.isSymbolicLink())
        throw Error("CLEANUP_JOURNAL_INVALID");
      attempts.add(match[1]!);
      if (attempts.size > 32) throw Error("CLEANUP_JOURNAL_LIMIT");
    }
    return [...attempts].sort();
  };
  const ids = await inventory();
  const result = [];
  for (const id of ids)
    result.push(
      await reviewCleanupAttempt(guard.selected, runId, id, current, guard),
    );
  for (const review of result) {
    const again = await reviewCleanupAttempt(
      guard.selected,
      runId,
      review.attemptId,
      current,
      guard,
    );
    if (again.chainSha256 !== review.chainSha256)
      throw Error("CLEANUP_JOURNAL_CHANGED");
  }
  if (JSON.stringify(await inventory()) !== JSON.stringify(ids))
    throw Error("CLEANUP_JOURNAL_CHANGED");
  await guard.verify();
  return result;
}
