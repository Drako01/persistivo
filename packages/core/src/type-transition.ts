import type { EngineFamily } from "./engine-registry.js";
import { exactRecord, boundedInteger } from "./rehearsal-contract.js";

export type TypeShape =
  | { kind: "integer"; bits: number; unsigned: boolean }
  | { kind: "decimal"; precision: number; scale: number }
  | { kind: "character"; length: number; fixed: boolean };
export type TypeTransition =
  | "narrowing"
  | "widening"
  | "mixed"
  | "equivalent"
  | "conversion-unknown";

const integerBits: Readonly<Record<string, number>> = {
  tinyint: 8,
  smallint: 16,
  mediumint: 24,
  int: 32,
  integer: 32,
  bigint: 64,
  int2: 16,
  int4: 32,
  int8: 64,
};
export function describeTypeShape(
  family: EngineFamily,
  declaration: string,
): TypeShape | null {
  // SQLite affinity is not a value-domain constraint. Unknown/custom types
  // and unbounded declarations must not imply a lossless conversion.
  if (family === "sqlite" || declaration.length > 128) return null;
  const type = declaration.trim().replace(/\s+/g, " ").toLowerCase();
  const int =
    /^(tinyint|smallint|mediumint|int|integer|bigint|int2|int4|int8)(?:\(\d{1,3}\))?( unsigned)?$/.exec(
      type,
    );
  if (int) {
    const name = int[1]!;
    if (
      family === "postgresql" &&
      (![
        "smallint",
        "int",
        "integer",
        "bigint",
        "int2",
        "int4",
        "int8",
      ].includes(name) ||
        type.includes("(") ||
        int[2])
    )
      return null;
    if (family !== "postgresql" && /^int[248]$/.test(name)) return null;
    return {
      kind: "integer",
      bits: integerBits[name]!,
      unsigned: !!int[2],
    };
  }
  const decimal = /^(?:numeric|decimal)\((\d{1,4})(?:, ?(-?\d{1,4}))?\)$/.exec(
    type,
  );
  if (decimal) {
    const precision = Number(decimal[1]),
      scale = Number(decimal[2] ?? 0);
    if (
      precision < 1 ||
      precision > (family === "postgresql" ? 1000 : 65) ||
      (family === "postgresql"
        ? scale < -1000 || scale > 1000
        : scale < 0 ||
          scale > precision ||
          (family === "mysql" && scale > 30) ||
          (family === "mariadb" && scale > 38))
    )
      return null;
    return { kind: "decimal", precision, scale };
  }
  const character =
    /^(varchar|character varying|char|character)\((\d{1,7})\)$/.exec(type);
  if (character) {
    const length = Number(character[2]);
    const fixed = character[1] === "char" || character[1] === "character";
    if (
      length < 1 ||
      (family !== "postgresql" && length > (fixed ? 255 : 65535))
    )
      return null;
    return {
      kind: "character",
      length,
      fixed,
    };
  }
  return null;
}

export function parseTypeShape(
  value: unknown,
  family?: "mysql" | "mariadb",
): TypeShape {
  if (!value || typeof value !== "object") throw Error("TYPE_SHAPE");
  const kind = (value as { kind?: unknown }).kind;
  if (kind === "integer") {
    const r = exactRecord(value, ["kind", "bits", "unsigned"]);
    if (
      typeof r.bits !== "number" ||
      ![8, 16, 24, 32, 64].includes(r.bits) ||
      typeof r.unsigned !== "boolean"
    )
      throw Error("TYPE_SHAPE");
    return { kind, bits: r.bits, unsigned: r.unsigned };
  }
  if (kind === "decimal") {
    const r = exactRecord(value, ["kind", "precision", "scale"]);
    const precision = boundedInteger(r.precision, 1, family ? 65 : 1000);
    const maxScale =
      family === "mysql" ? 30 : family === "mariadb" ? 38 : precision;
    return {
      kind,
      precision,
      scale: boundedInteger(r.scale, 0, Math.min(precision, maxScale)),
    };
  }
  if (kind === "character") {
    const r = exactRecord(value, ["kind", "length", "fixed"]);
    if (typeof r.fixed !== "boolean") throw Error("TYPE_SHAPE");
    return {
      kind,
      length: boundedInteger(
        r.length,
        1,
        family ? (r.fixed ? 255 : 65535) : 9999999,
      ),
      fixed: r.fixed,
    };
  }
  throw Error("TYPE_SHAPE");
}

function relation(contains: boolean, contained: boolean): TypeTransition {
  return contains && contained
    ? "equivalent"
    : contains
      ? "widening"
      : contained
        ? "narrowing"
        : "mixed";
}

export function compareTypeShapes(
  before: TypeShape | null,
  after: TypeShape | null,
): TypeTransition {
  if (!before || !after || before.kind !== after.kind)
    return "conversion-unknown";
  if (before.kind === "integer" && after.kind === "integer") {
    const bounds = (t: typeof before) => {
      const max = (1n << BigInt(t.bits - (t.unsigned ? 0 : 1))) - 1n;
      return { min: t.unsigned ? 0n : -max - 1n, max };
    };
    const a = bounds(before),
      b = bounds(after);
    return relation(
      b.min <= a.min && b.max >= a.max,
      a.min <= b.min && a.max >= b.max,
    );
  }
  if (before.kind === "decimal" && after.kind === "decimal") {
    const a = before.precision - before.scale,
      b = after.precision - after.scale;
    return relation(
      b >= a && after.scale >= before.scale,
      a >= b && before.scale >= after.scale,
    );
  }
  if (
    before.kind === "character" &&
    after.kind === "character" &&
    before.fixed === after.fixed
  )
    return relation(
      after.length >= before.length,
      before.length >= after.length,
    );
  return "conversion-unknown";
}
