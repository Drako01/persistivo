import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { compileRelationalPlan } from "../../core/src/relational-plan.js";
import { parseStrictJson } from "../../core/src/strict-json.js";
import type { FindingTarget } from "./finding-targets.js";
import type { RelationalSourceRef } from "./relational-journal.js";

type Trace = {
  statementSha256: string;
  sourceRef: RelationalSourceRef;
  stage: string;
};

/** Resolve only explicitly selected, still-identical input bytes; never open a
 * filename received from evidence or the webview. Generated SQL points to the
 * fixture declaration, not to an invented source location. */
export async function relationalTraceTargets(
  root: string,
  file: string,
  traces: readonly Trace[],
) {
  const empty = () =>
    traces.slice(0, 128).map((): FindingTarget | null => null);
  try {
    const raw = await readLocalJson(root, file, 262144);
    const sourceSha256 = hash(raw.bytes),
      plan = compileRelationalPlan(raw.value);
    const generated = plan.fixture ? plan.fixture.materializedRows + 3 : 0;
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(raw.bytes);
    const offsets = new Map<string, number>();
    const requested = traces.slice(0, 128).map((trace) => {
      if (trace.sourceRef.sourceSha256 !== sourceSha256) return null;
      const match = /^\/(setup|up|down|forward)\/(0|[1-9][0-9]{0,2})$/.exec(
        trace.sourceRef.pointer,
      );
      const fixture = /^\/fixture\/generated\/(0|[1-9][0-9]?)$/.exec(
        trace.sourceRef.pointer,
      );
      if (fixture && trace.stage === "setup") {
        const index = Number(fixture[1]);
        return index < generated &&
          hash(plan.setup[index]!.sql) === trace.statementSha256
          ? "/fixture"
          : null;
      }
      if (!match || match[1] !== trace.stage) return null;
      const stage = match[1] as "setup" | "up" | "down" | "forward";
      const item =
        plan[stage][Number(match[2]) + (stage === "setup" ? generated : 0)];
      return item && hash(item.sql) === trace.statementSha256
        ? trace.sourceRef.pointer
        : null;
    });
    const wanted = new Set(requested.filter((p): p is string => p !== null));
    parseStrictJson(text, (pointer, offset) => {
      if (wanted.has(pointer)) offsets.set(pointer, offset);
    });
    return requested.map((pointer): FindingTarget | null => {
      const offset = pointer === null ? undefined : offsets.get(pointer);
      if (offset === undefined) return null;
      const lines = text.slice(0, offset).split(/\r\n|\r|\n/);
      return {
        sourceKind: "snapshot",
        relativePath: file,
        sha256: sourceSha256,
        bytes: raw.bytes.length,
        line: lines.length,
        column: lines.at(-1)!.length + 1,
      };
    });
  } catch {
    return empty();
  }
}
