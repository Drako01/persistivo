import { createHash } from "node:crypto";
import {
  checkpointsAt,
  type IntegrityStage,
  type M4Policy,
} from "../../core/src/m4-policy.js";
import type { CompiledCheck } from "../../core/src/relational-plan.js";
import type { RelationalEvent } from "./relational-journal.js";

export type CheckResult = {
  id: string;
  expected: number;
  actual: number | null;
  result: "PASS" | "FAIL" | "INCONCLUSIVE";
  observedAt?: string;
  elapsedMs?: number;
};
const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function checkpointRunner(options: {
  policy: M4Policy | undefined;
  stage: IntegrityStage;
  targetSha256: string;
  active: () => Promise<void>;
  append: (event: RelationalEvent) => Promise<void>;
  metric: (check: CompiledCheck) => number | null | Promise<number | null>;
  snapshot: () => string | Promise<string>;
  observations: CheckResult[];
  includeTiming?: boolean;
}) {
  const snapshots = new Map<string, string>();
  const visited = new Set<string>();
  async function observe(
    id: string,
    expected: number,
    after: number,
    binding: unknown,
    run: () => number | null | Promise<number | null>,
  ) {
    const base = {
      stage: options.stage,
      targetSha256: options.targetSha256,
      statementSha256: digest(binding),
      check: { id, expected, after },
    };
    await options.active();
    await options.append({ ...base, phase: "intent", result: null });
    let actual: number | null = null;
    const observedAt = new Date().toISOString(),
      started = performance.now();
    try {
      await options.active();
      actual = await run();
      await options.active();
      if (actual !== null && !Number.isSafeInteger(actual)) actual = null;
    } catch {
      actual = null;
    }
    const result =
      actual === null ? "INCONCLUSIVE" : actual === expected ? "PASS" : "FAIL";
    const elapsedMs = Math.max(0, Math.round(performance.now() - started));
    options.observations.push({
      id,
      expected,
      actual,
      result,
      ...(options.includeTiming ? { observedAt, elapsedMs } : {}),
    });
    await options.append({
      ...base,
      phase: "observed",
      check: { ...base.check, actual, observedAt, elapsedMs },
      result: result === "PASS" ? "OK" : result === "FAIL" ? "FAIL" : "UNKNOWN",
    });
    if (result !== "PASS")
      throw Error(
        result === "FAIL" ? "M4_CHECKPOINT_FAILED" : "M4_CHECKPOINT_UNKNOWN",
      );
  }
  const checkpoint = async (after: number) => {
    for (const p of checkpointsAt(options.policy, options.stage, after)) {
      if (visited.has(p.id)) throw Error("M4_CHECKPOINT_REPLAY");
      visited.add(p.id);
      for (const check of p.checks)
        await observe(
          check.id,
          check.expected,
          p.after,
          { ...check, checkpoint: { id: p.id, after: p.after } },
          () => options.metric(check),
        );
      const isBaseline = options.policy?.checkpoints.some(
        (candidate) => candidate.comparison?.baseline === p.id,
      );
      if (isBaseline || p.comparison) {
        await options.active();
        const current = await options.snapshot();
        snapshots.set(p.id, current);
        if (p.comparison) {
          const baseline = snapshots.get(p.comparison.baseline);
          await observe(
            p.comparison.id,
            0,
            p.after,
            {
              id: p.comparison.id,
              expected: 0,
              sql: "m4-idempotence-snapshot-comparison",
              checkpoint: {
                id: p.id,
                after: p.after,
                baseline: p.comparison.baseline,
              },
            },
            () =>
              baseline === undefined ? null : baseline === current ? 0 : 1,
          );
        }
      }
    }
  };
  const finish = async (checks: readonly CompiledCheck[], after: number) => {
    for (const check of checks)
      await observe(
        check.id,
        check.expected,
        after,
        { ...check, checkpoint: { id: "final", after } },
        () => options.metric(check),
      );
  };
  return { checkpoint, finish };
}
