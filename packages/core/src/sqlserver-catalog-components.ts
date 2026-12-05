import { exactRecord, sha256 } from "./rehearsal-contract.js";

export const sqlServerComponentKinds = [
  "table",
  "column",
  "index",
  "check",
  "foreign-key",
] as const;
type ComponentKind = (typeof sqlServerComponentKinds)[number];
export type SqlServerCatalogComponent = {
  kind: ComponentKind;
  identitySha256: string;
  definitionSha256: string;
};

export function parseSqlServerComponents(
  input: unknown,
): SqlServerCatalogComponent[] {
  if (!Array.isArray(input) || input.length > 10000)
    throw Error("TSQL_CATALOG_COMPONENT_LIMIT");
  const entries = input.map((value) => {
    const c = exactRecord(value, [
      "kind",
      "identitySha256",
      "definitionSha256",
    ]);
    if (
      typeof c.kind !== "string" ||
      !sqlServerComponentKinds.includes(c.kind as ComponentKind)
    )
      throw Error("TSQL_CATALOG_COMPONENT_KIND");
    return {
      kind: c.kind as ComponentKind,
      identitySha256: sha256(c.identitySha256),
      definitionSha256: sha256(c.definitionSha256),
    };
  });
  if (new Set(entries.map((c) => c.identitySha256)).size !== entries.length)
    throw Error("TSQL_CATALOG_COMPONENT_DUPLICATE");
  if (entries.filter((c) => c.kind === "table").length !== 1)
    throw Error("TSQL_CATALOG_COMPONENT_TABLE");
  return entries.sort((a, b) =>
    a.identitySha256.localeCompare(b.identitySha256),
  );
}

type ComponentObject = {
  identitySha256: string;
  components?: readonly SqlServerCatalogComponent[];
};

export function compareSqlServerComponents(
  before: ComponentObject | undefined,
  after: ComponentObject | undefined,
  beforeComplete: boolean,
  afterComplete: boolean,
) {
  const objectSha256 = (before ?? after)!.identitySha256;
  const left = new Map(
    (before?.components ?? []).map((c) => [c.identitySha256, c]),
  );
  const right = new Map(
    (after?.components ?? []).map((c) => [c.identitySha256, c]),
  );
  // A historical digest-only object does not establish component absence.
  const leftComplete = beforeComplete && (!before || !!before.components);
  const rightComplete = afterComplete && (!after || !!after.components);
  return [...new Set([...left.keys(), ...right.keys()])]
    .sort()
    .flatMap((identitySha256) => {
      const a = left.get(identitySha256);
      const b = right.get(identitySha256);
      const component = (a ?? b)!.kind;
      const kind =
        !a
          ? leftComplete
            ? "DECLARED_ADDED"
            : "UNKNOWN"
          : !b
            ? rightComplete
              ? "DECLARED_REMOVED"
              : "UNKNOWN"
            : a.kind !== b.kind
              ? "UNKNOWN"
              : a.definitionSha256 !== b.definitionSha256
                ? "DECLARED_CHANGED"
                : null;
      return kind ? [{ objectSha256, identitySha256, component, kind }] : [];
    });
}
