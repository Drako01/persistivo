import type { M5Outcome } from "./m5-evidence.js";

export function classifyM5Execution(input: {
  outcome: M5Outcome;
  terminal: boolean;
  assertionsComplete: boolean;
  cancelled: boolean;
  cleaned: boolean;
}): {
  executionStatus: "COMPLETED" | "PARTIAL" | "CANCELLED" | "NOT_RUN";
  outcome: M5Outcome;
} {
  // Only durable native cancellation markers or observations may set cancelled.
  if (input.cancelled)
    return { executionStatus: "CANCELLED", outcome: "CANCELLED" };
  if (input.outcome === "CANCELLED") throw Error("M5_CANCELLATION_UNBOUND");
  if (input.outcome === "NOT_RUN")
    return { executionStatus: "NOT_RUN", outcome: "NOT_RUN" };
  const complete =
    input.terminal &&
    input.assertionsComplete &&
    (input.outcome === "PASS" || input.outcome === "FAIL");
  return {
    executionStatus: complete ? "COMPLETED" : "PARTIAL",
    outcome:
      input.outcome === "PASS" && (!complete || !input.cleaned)
        ? "INCONCLUSIVE"
        : input.outcome,
  };
}
