import { opendir } from "node:fs/promises";
import { m9Family, m9Prefix, m9RunId, reviewM9Journal } from "./m9-journal.js";
import { rootGuard } from "./runtime-journal-store.js";
import { hash } from "./runtime-preflight.js";

const pageSize = 20;
/** Bounded, read-only inventory. A corrupt run is visible and never promoted
 * to a verified terminal result. IDs form an opaque deterministic cursor. */
export async function reviewM9History(
  root: string,
  familyInput: unknown,
  afterInput?: unknown,
  current: () => boolean = () => true,
) {
  const family = m9Family(familyInput),
    prefix = m9Prefix(family),
    guard = await rootGuard(root);
  const after = afterInput === undefined ? null : m9RunId(afterInput);
  const active = async () => {
    if (!current()) throw Error("M9_HISTORY_CANCELLED");
    await guard.verify();
  };
  const inventory = async () => {
    await active();
    const groups = new Map<string, string[]>();
    let scanned = 0,
      invalidEntries = 0;
    for await (const item of await opendir(guard.selected)) {
      if (!current()) throw Error("M9_HISTORY_CANCELLED");
      if (++scanned > 10000) throw Error("M9_JOURNAL_ROOT_LIMIT");
      if (!item.name.startsWith(prefix)) continue;
      const match = /^([a-f0-9]{32})-\d{3}\.json$/.exec(
        item.name.slice(prefix.length),
      );
      if (!match) {
        invalidEntries++;
        continue;
      }
      const id = match[1]!,
        entries = groups.get(id) ?? [];
      entries.push(
        item.name +
          ":" +
          (item.isFile() && !item.isSymbolicLink() ? "file" : "unsafe"),
      );
      groups.set(id, entries);
    }
    const items = [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, entries]) => ({ id, entries: entries.sort() }));
    return { items, invalidEntries, digest: hash(JSON.stringify(items)) };
  };
  const first = await inventory();
  const eligible = first.items.filter(
    (item) => after === null || item.id > after,
  );
  const runs = [];
  for (const item of eligible.slice(0, pageSize)) {
    await active();
    try {
      const review = await reviewM9Journal(
        guard.selected,
        family,
        item.id,
        undefined,
        current,
        guard,
      );
      runs.push({
        runId: item.id,
        status: review.complete ? "terminal" : "incomplete",
        claimedResult: review.claimedResult,
        cleanup: review.cleanup,
        records: review.records,
        checks: review.checks,
        failed: review.failed,
        chainSha256: review.chainSha256,
        startedAt: review.trace[0]?.at ?? null,
        finishedAt: review.complete ? (review.trace.at(-1)?.at ?? null) : null,
        pendingStatement: review.pendingStatement,
        transfer: review.transfer,
        reason: review.reason,
      });
    } catch {
      await active();
      runs.push({
        runId: item.id,
        status: "unreadable",
        claimedResult: "INCONCLUSIVE",
        cleanup: "UNKNOWN",
        records: item.entries.length,
        checks: null,
        failed: null,
        chainSha256: null,
        startedAt: null,
        finishedAt: null,
        pendingStatement: null,
        transfer: null,
        reason: "JOURNAL",
      });
    }
  }
  for (const run of runs) {
    await active();
    if (run.chainSha256 === null) {
      const readable = await reviewM9Journal(
        guard.selected,
        family,
        run.runId,
        undefined,
        current,
        guard,
      ).then(
        () => true,
        () => false,
      );
      await active();
      if (readable) throw Error("M9_JOURNAL_CHANGED");
      continue;
    }
    const observed = await reviewM9Journal(
      guard.selected,
      family,
      run.runId,
      undefined,
      current,
      guard,
    );
    if (observed.chainSha256 !== run.chainSha256)
      throw Error("M9_JOURNAL_CHANGED");
  }
  const final = await inventory();
  await active();
  if (
    first.digest !== final.digest ||
    first.invalidEntries !== final.invalidEntries
  )
    throw Error("M9_JOURNAL_CHANGED");
  return {
    kind: "m9-history-review",
    family,
    totalRuns: first.items.length,
    invalidEntries: first.invalidEntries,
    runs,
    cursor: after,
    nextCursor: eligible.length > pageSize ? runs.at(-1)!.runId : null,
    order: "run-id",
    provenance: "local-unverified",
    release: "INCONCLUSIVE",
    executable: false,
  };
}
