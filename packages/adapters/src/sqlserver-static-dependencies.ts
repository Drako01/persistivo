import type { SqlServerReference } from "../../core/src/sqlserver-static.js";
import { hash } from "./runtime-preflight.js";

type Position = { file: number; batch: number; statement: number };
type Reference = Position & {
  operation: SqlServerReference["operation"];
  identitySha256: string | null;
};

/** Never retain raw identifiers in a report. Resolution is exact, lexical and
 * case-preserving; it is not evidence that an object exists on a live server. */
export function sqlServerDependencyCollector() {
  const references: Reference[] = [];
  return {
    capture(file: number, ref: SqlServerReference) {
      if (references.length >= 10000) throw Error("TSQL_DEPENDENCY_LIMIT");
      references.push({
        file,
        batch: ref.batch,
        statement: ref.statement,
        operation: ref.operation,
        identitySha256: ref.identity
          ? hash(JSON.stringify(ref.identity))
          : null,
      });
    },
    review() {
      const active = new Map<string, Position>();
      const ambiguous = new Set<string>();
      const future = new Map<string, Position[]>();
      const consumed = new Map<string, number>();
      const edges: {
        from: Position;
        to: Position;
        operation: Reference["operation"];
        identitySha256: string;
      }[] = [];
      const unresolved: Reference[] = [];
      const position = (ref: Reference): Position => ({
        file: ref.file,
        batch: ref.batch,
        statement: ref.statement,
      });
      for (const ref of references) {
        if (ref.identitySha256 && ref.operation === "create") {
          const list = future.get(ref.identitySha256) ?? [];
          list.push(position(ref));
          future.set(ref.identitySha256, list);
        }
      }
      const candidates: {
        from: Position;
        to: Position;
        identitySha256: string;
        status: "forward";
      }[] = [];
      const uncertain: {
        at: Position;
        identitySha256: string;
        reason: "duplicate-definition" | "ambiguous-definition";
      }[] = [];
      for (const ref of references) {
        const key = ref.identitySha256;
        if (!key) {
          unresolved.push(ref);
          continue;
        }
        const previous = active.get(key);
        if (ref.operation === "create") {
          consumed.set(key, (consumed.get(key) ?? 0) + 1);
          if (previous || ambiguous.has(key)) {
            unresolved.push(ref);
            active.delete(key);
            ambiguous.add(key);
            uncertain.push({
              at: position(ref),
              identitySha256: key,
              reason: "duplicate-definition",
            });
          } else active.set(key, position(ref));
        } else {
          if (previous)
            edges.push({
              from: position(ref),
              to: previous,
              operation: ref.operation,
              identitySha256: key,
            });
          else {
            unresolved.push(ref);
            if (ambiguous.has(key))
              uncertain.push({
                at: position(ref),
                identitySha256: key,
                reason: "ambiguous-definition",
              });
            else {
              const remaining = future.get(key) ?? [];
              const offset = consumed.get(key) ?? 0;
              if (remaining.length - offset === 1)
                candidates.push({
                  from: position(ref),
                  to: remaining[offset]!,
                  identitySha256: key,
                  status: "forward",
                });
            }
          }
          if (ref.operation === "drop") active.delete(key);
        }
      }
      return {
        references: references.length,
        edges,
        unresolved,
        candidates,
        uncertain,
        coverage: "partial" as const,
        provenance: "lexical-unverified" as const,
        executable: false as const,
      };
    },
  };
}
