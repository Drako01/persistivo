import type { TypeTransition } from "./type-transition.js";

// Review priority is a static triage hint, not observed data loss or downtime.
export function driftReviewPriority(change: {
  kind: string;
  certainty?: string;
  component?: string;
  typeTransition?: TypeTransition;
  fields?: readonly string[];
}): "high" | "medium" | "low" {
  if (
    change.certainty === "unknown" ||
    change.kind === "removed" ||
    change.kind === "only-before" ||
    change.typeTransition === "narrowing" ||
    change.typeTransition === "mixed" ||
    change.typeTransition === "conversion-unknown"
  )
    return "high";
  if (
    change.component === "constraint" ||
    change.component === "foreign-key" ||
    change.component === "rule" ||
    change.fields?.some((f) =>
      [
        "nullable",
        "validated",
        "unique",
        "valid",
        "references",
        "ready",
        "live",
        "deferrable",
        "initiallyDeferred",
        "nullsNotDistinct",
        "collation",
      ].includes(f),
    )
  )
    return "high";
  if (
    change.typeTransition === "widening" ||
    change.kind === "changed" ||
    change.kind === "metadata-changed"
  )
    return "medium";
  return "low";
}
