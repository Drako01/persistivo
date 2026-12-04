import type { RelationalEvent } from "./relational-journal.js";
import { publishRuntimeArtifact } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import type { WorkspacePlan } from "./workspace-runtime.js";

type Binding = { runId: string; planSha256: string; targetSha256: string };
function name(id: string, check: string, phase: string) {
  runtimeRunId(id);
  if (
    !/^[a-z][a-z0-9_]{0,63}$/.test(check) ||
    !["intent", "observed"].includes(phase)
  )
    throw Error("M4_PG_CHECKPOINT_SHAPE");
  return "m4-workspace-check-" + id + "-" + check + "-" + phase + ".json";
}
async function journalAt(
  root: string,
  binding: Binding,
  plan: WorkspacePlan,
  after: number,
) {
  if (binding.planSha256 !== plan.planSha256)
    throw Error("M4_PG_CHECKPOINT_PLAN");
  const ordinal =
    plan.checkpointOrdinals?.find((x) => x.after === after)?.ordinal ??
    (after === plan.operations.length ? plan.steps.length : undefined);
  if (ordinal === undefined) throw Error("M4_PG_CHECKPOINT_POSITION");
  if (ordinal === 0) return null;
  const file =
    "workspace-" +
    binding.runId +
    "-" +
    String(ordinal * 2).padStart(3, "0") +
    ".json";
  const raw = await readLocalJson(root, file, 8192);
  const record = raw.value as {
    runId: string;
    planSha256: string;
    seq: number;
    event: { ordinal: number; phase: string; result: string };
  };
  if (
    record.runId !== binding.runId ||
    record.planSha256 !== binding.planSha256 ||
    record.seq !== ordinal * 2 ||
    record.event.ordinal !== ordinal ||
    record.event.phase !== "observed" ||
    record.event.result !== "OK"
  )
    throw Error("M4_PG_CHECKPOINT_JOURNAL");
  return hash(raw.bytes);
}
export async function persistM4WorkspaceCheck(
  root: string,
  binding: Binding,
  event: RelationalEvent,
  plan: WorkspacePlan,
) {
  if (
    !event.check ||
    !["intent", "observed"].includes(event.phase) ||
    event.targetSha256 !== binding.targetSha256
  )
    throw Error("M4_PG_CHECKPOINT_SHAPE");
  const intentSha256 =
    event.phase === "observed"
      ? hash(
          (
            await readLocalJson(
              root,
              name(binding.runId, event.check.id, "intent"),
              8192,
            )
          ).bytes,
        )
      : null;
  const journalSha256 = await journalAt(root, binding, plan, event.check.after);
  await publishRuntimeArtifact(
    root,
    name(binding.runId, event.check.id, event.phase),
    JSON.stringify({
      schemaVersion: 1,
      ...binding,
      intentSha256,
      journalSha256,
      event,
    }) + "\n",
  );
}
export async function reviewM4WorkspaceChecks(
  root: string,
  binding: Binding,
  plan: WorkspacePlan,
  requirePass = true,
) {
  const checks = [];
  const points = [
    ...(plan.m4?.checkpoints ?? []),
    ...(plan.invariants
      ? [
          {
            id: "final",
            stage: plan.manifest.stage,
            after: plan.operations.length,
            checks: plan.invariants,
            comparison: undefined,
          },
        ]
      : []),
  ];
  for (const point of points) {
    const specs = [
      ...point.checks.map((check) => ({
        ...check,
        checkpoint: { id: point.id, after: point.after },
      })),
      ...(point.comparison
        ? [
            {
              id: point.comparison.id,
              expected: 0,
              sql: "m4-idempotence-snapshot-comparison",
              checkpoint: {
                id: point.id,
                after: point.after,
                baseline: point.comparison.baseline,
              },
            },
          ]
        : []),
    ];
    for (const spec of specs) {
      const read = async (phase: string) => {
        try {
          return await readLocalJson(
            root,
            name(binding.runId, spec.id, phase),
            8192,
          );
        } catch (error) {
          if (
            !requirePass &&
            error instanceof Error &&
            "code" in error &&
            error.code === "ENOENT"
          )
            return null;
          throw error;
        }
      };
      const i = await read("intent");
      if (!i) return checks;
      const o = await read("observed");
      if (!o) {
        if (requirePass) throw Error("M4_PG_CHECKPOINT_UNBOUND");
        return checks;
      }
      const a = i.value as {
        schemaVersion: number;
        runId: string;
        planSha256: string;
        targetSha256: string;
        intentSha256: string | null;
        journalSha256: string | null;
        event: RelationalEvent;
      };
      const b = o.value as typeof a;
      const journalSha256 = await journalAt(root, binding, plan, point.after);
      if (
        a.journalSha256 !== journalSha256 ||
        b.journalSha256 !== journalSha256
      )
        throw Error("M4_PG_CHECKPOINT_JOURNAL");
      if (
        [a, b].some(
          (r) =>
            r.schemaVersion !== 1 ||
            r.runId !== binding.runId ||
            r.planSha256 !== binding.planSha256 ||
            r.targetSha256 !== binding.targetSha256 ||
            r.event.targetSha256 !== binding.targetSha256 ||
            r.event.stage !== plan.manifest.stage ||
            r.event.statementSha256 !== hash(JSON.stringify(spec)) ||
            r.event.check?.id !== spec.id ||
            r.event.check?.after !== point.after ||
            r.event.check?.expected !== spec.expected,
        ) ||
        a.intentSha256 !== null ||
        b.intentSha256 !== hash(i.bytes) ||
        a.event.phase !== "intent" ||
        a.event.result !== null ||
        b.event.phase !== "observed" ||
        !b.event.check ||
        !(
          b.event.check.actual === null ||
          Number.isSafeInteger(b.event.check.actual)
        ) ||
        b.event.result !==
          (b.event.check.actual === null
            ? "UNKNOWN"
            : b.event.check.actual === spec.expected
              ? "OK"
              : "FAIL") ||
        (requirePass && b.event.result !== "OK")
      )
        throw Error("M4_PG_CHECKPOINT_UNBOUND");
      const result =
        b.event.result === "OK"
          ? ("PASS" as const)
          : b.event.result === "FAIL"
            ? ("FAIL" as const)
            : ("INCONCLUSIVE" as const);
      checks.push({
        id: spec.id,
        expected: spec.expected,
        actual: b.event.check.actual ?? null,
        result,
      });
      if (result !== "PASS") return checks;
    }
  }
  return checks;
}
