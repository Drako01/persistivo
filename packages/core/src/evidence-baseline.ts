import type { OfflineEvidence } from "./offline-evidence.js";
import { findingIdentity, importOfflineEvidence } from "./evidence-import.js";

type Source = OfflineEvidence["sources"][number];
const group = (sources: readonly Source[]) => {
  const map = new Map<number, Source[]>();
  for (const source of sources) {
    const list = map.get(source.ordinal) ?? [];
    list.push(source);
    map.set(source.ordinal, list);
  }
  return map;
};
export function compareOfflineEvidence(
  beforeInput: unknown,
  afterInput: unknown,
) {
  const before = importOfflineEvidence(beforeInput),
    after = importOfflineEvidence(afterInput);
  const comparable =
    before.engine.version === after.engine.version &&
    before.ruleVersion === after.ruleVersion;
  const counts = {
    unchanged: 0,
    added: 0,
    removed: 0,
    modified: 0,
    ambiguous: 0,
    conflicting: 0,
    existingFindings: 0,
    newFindings: 0,
    unknownFindings: 0,
  };
  const sources: {
    ordinal: number;
    status:
      | "unchanged"
      | "added"
      | "removed"
      | "modified"
      | "ambiguous"
      | "conflicting";
    beforeFindings: number;
    afterFindings: number;
  }[] = [];
  const old = group(before.sources),
    next = group(after.sources);
  if (comparable)
    for (const ordinal of [...new Set([...old.keys(), ...next.keys()])].sort(
      (a, b) => a - b,
    )) {
      const left = old.get(ordinal) ?? [],
        right = next.get(ordinal) ?? [];
      const beforeFindings = left.reduce(
        (n, s) => n + s.staticFindings.length,
        0,
      );
      const afterFindings = right.reduce(
        (n, s) => n + s.staticFindings.length,
        0,
      );
      let status: (typeof sources)[number]["status"];
      if (left.length > 1 || right.length > 1) status = "ambiguous";
      else if (!left.length) status = "added";
      else if (!right.length) status = "removed";
      else {
        const a = left[0]!,
          b = right[0]!;
        if (a.sha256 !== b.sha256) status = "modified";
        else {
          const aFindings = a.staticFindings.map(findingIdentity).sort(),
            bFindings = b.staticFindings.map(findingIdentity).sort();
          status =
            a.bytes === b.bytes &&
            a.status === b.status &&
            a.statementCount === b.statementCount &&
            JSON.stringify(aFindings) === JSON.stringify(bFindings)
              ? "unchanged"
              : "conflicting";
        }
      }
      counts[status]++;
      if (status === "unchanged") counts.existingFindings += afterFindings;
      else if (status === "added") counts.newFindings += afterFindings;
      else counts.unknownFindings += beforeFindings + afterFindings;
      sources.push({ ordinal, status, beforeFindings, afterFindings });
    }
  else
    counts.unknownFindings = before.summary.findings + after.summary.findings;
  return {
    kind: "offline-baseline-comparison" as const,
    provenance: "external-unverified" as const,
    comparable,
    verdict: "INCONCLUSIVE" as const,
    executable: false as const,
    counts,
    sources,
    limitations: [
      "STATIC_ONLY",
      "NO_RUNTIME_EVIDENCE",
      "PROJECT_IDENTITY_UNVERIFIED",
      "NO_CAUSALITY_OR_RESOLUTION_CLAIM",
      ...(!comparable ? ["ENGINE_VERSION_MISMATCH"] : []),
    ],
  };
}
