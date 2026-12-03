import { createHash } from "node:crypto";
import type { compareSchemas, Difference } from "../../core/src/schema-diff.js";
import { driftReviewPriority } from "../../core/src/drift-priority.js";

const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function projectPostgresDrift(diff: ReturnType<typeof compareSchemas>) {
  const kind = (d: Difference) =>
    d.certainty === "unknown" ? "unknown" : "changed";
  return {
    comparable: diff.comparable,
    limitations: diff.limitations,
    changes: diff.differences
      .filter((d) => d.object === "table")
      .map((d) => ({
        key: hash(d.identity),
        kind: kind(d),
        difference: d.kind,
        certainty: d.certainty,
        priority: driftReviewPriority(d),
      })),
    componentChanges: diff.differences
      .filter((d) => d.object !== "table")
      .map((d) => ({
        object: hash(d.identity.slice(0, 2)),
        key: hash([hash(d.identity.slice(0, 2)), d.object, d.identity[2]]),
        component: d.object,
        kind: kind(d),
        ...(d.typeTransition ? { typeTransition: d.typeTransition } : {}),
        difference: d.kind,
        certainty: d.certainty,
        fields: d.fields,
        priority: driftReviewPriority({ ...d, component: d.object }),
      })),
  };
}
