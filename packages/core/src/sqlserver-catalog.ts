import { isM9MetadataVersion } from "./m9-engine-versions.js";
import { exactRecord, sha256 } from "./rehearsal-contract.js";
import {
  compareSqlServerComponents,
  parseSqlServerComponents,
} from "./sqlserver-catalog-components.js";
export const sqlServerOmissions = [
  "BUSINESS_ROWS",
  "RAW_NAMES",
  "VIEWS",
  "PROCEDURES",
  "TRIGGERS",
  "FULL_CATALOG_COVERAGE",
] as const;
export const sqlServerRiskCodes = [
  "SQLSERVER_CONSTRAINT_DISABLED",
  "SQLSERVER_CONSTRAINT_UNTRUSTED",
  "SQLSERVER_INDEX_DISABLED",
] as const;
export type SqlServerRiskCode = (typeof sqlServerRiskCodes)[number];
export function parseSqlServerCatalog(input: unknown) {
  const r = exactRecord(input, [
    "schemaVersion",
    "kind",
    "version",
    "scopeSha256",
    "coverage",
    "objects",
    "omissions",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "sqlserver-metadata-projection" ||
    !isM9MetadataVersion("sqlserver", r.version) ||
    (r.coverage !== "partial" && r.coverage !== "declared-complete") ||
    !Array.isArray(r.objects) ||
    r.objects.length > 1000 ||
    !Array.isArray(r.omissions) ||
    r.omissions.length > sqlServerOmissions.length
  )
    throw Error("TSQL_CATALOG_INVALID");
  const omissions = r.omissions
    .map((x) => {
      if (
        typeof x !== "string" ||
        !sqlServerOmissions.includes(x as (typeof sqlServerOmissions)[number])
      )
        throw Error("TSQL_CATALOG_OMISSION");
      return x;
    })
    .sort();
  if (
    new Set(omissions).size !== omissions.length ||
    (r.coverage === "declared-complete" &&
      omissions.includes("FULL_CATALOG_COVERAGE"))
  )
    throw Error("TSQL_CATALOG_COVERAGE");
  let totalComponents = 0;
  const objects = r.objects
    .map((x) => {
      const hasRisks =
        !!x && typeof x === "object" && Object.hasOwn(x, "riskCodes");
      const hasComponents =
        !!x && typeof x === "object" && Object.hasOwn(x, "components");
      const o = exactRecord(x, [
        "identitySha256",
        "definitionSha256",
        "dependencies",
        ...(hasRisks ? ["riskCodes"] : []),
        ...(hasComponents ? ["components"] : []),
      ]);
      if (!Array.isArray(o.dependencies) || o.dependencies.length > 1000)
        throw Error("TSQL_CATALOG_DEPENDENCIES");
      const dependencies = o.dependencies.map(sha256).sort();
      if (new Set(dependencies).size !== dependencies.length)
        throw Error("TSQL_CATALOG_DUPLICATE");
      const codes: SqlServerRiskCode[] = [];
      if (hasRisks) {
        if (
          !Array.isArray(o.riskCodes) ||
          o.riskCodes.length > sqlServerRiskCodes.length
        )
          throw Error("TSQL_CATALOG_RISKS");
        for (const code of o.riskCodes) {
          if (
            typeof code !== "string" ||
            !sqlServerRiskCodes.includes(code as SqlServerRiskCode) ||
            codes.includes(code as SqlServerRiskCode)
          )
            throw Error("TSQL_CATALOG_RISKS");
          codes.push(code as SqlServerRiskCode);
        }
        codes.sort();
      }
      const components = hasComponents
        ? parseSqlServerComponents(o.components)
        : undefined;
      totalComponents += components?.length ?? 0;
      if (totalComponents > 20000) throw Error("TSQL_CATALOG_COMPONENT_LIMIT");
      return {
        identitySha256: sha256(o.identitySha256),
        definitionSha256: sha256(o.definitionSha256),
        dependencies,
        ...(hasRisks ? { riskCodes: codes } : {}),
        ...(components ? { components } : {}),
      };
    })
    .sort((a, b) => a.identitySha256.localeCompare(b.identitySha256));
  if (new Set(objects.map((o) => o.identitySha256)).size !== objects.length)
    throw Error("TSQL_CATALOG_DUPLICATE");
  return {
    schemaVersion: 1 as const,
    kind: "sqlserver-metadata-projection" as const,
    version: r.version,
    scopeSha256: sha256(r.scopeSha256),
    coverage: r.coverage,
    objects,
    omissions,
  };
}
export function compareSqlServerCatalogs(before: unknown, after: unknown) {
  const a = parseSqlServerCatalog(before),
    b = parseSqlServerCatalog(after);
  if (a.version !== b.version || a.scopeSha256 !== b.scopeSha256)
    throw Error("TSQL_CATALOG_SCOPE");
  const complete =
    a.coverage === "declared-complete" && b.coverage === "declared-complete";
  const left = new Map(a.objects.map((o) => [o.identitySha256, o])),
    right = new Map(b.objects.map((o) => [o.identitySha256, o]));
  const changes = [...new Set([...left.keys(), ...right.keys()])]
    .sort()
    .flatMap((identitySha256) => {
      const old = left.get(identitySha256),
        next = right.get(identitySha256);
      if (!old || !next)
        return [
          {
            identitySha256,
            kind:
              (old ? b.coverage : a.coverage) === "declared-complete"
                ? old
                  ? "DECLARED_REMOVED"
                  : "DECLARED_ADDED"
                : "UNKNOWN",
            components: [] as string[],
          },
        ];
      const components = [
        ...(old.definitionSha256 !== next.definitionSha256
          ? ["DEFINITION"]
          : []),
        ...(JSON.stringify(old.dependencies) !==
        JSON.stringify(next.dependencies)
          ? ["DEPENDENCIES"]
          : []),
        ...(old.components !== undefined &&
        next.components !== undefined &&
        JSON.stringify(old.components) !== JSON.stringify(next.components)
          ? ["COMPONENT_METADATA"]
          : []),
        ...(old.riskCodes !== undefined &&
        next.riskCodes !== undefined &&
        JSON.stringify(old.riskCodes) !== JSON.stringify(next.riskCodes)
          ? ["RISK_METADATA"]
          : []),
      ];
      return components.length
        ? [{ identitySha256, kind: "DECLARED_CHANGED", components }]
        : [];
    });
  const componentChanges = [...new Set([...left.keys(), ...right.keys()])]
    .sort()
    .flatMap((id) =>
      compareSqlServerComponents(
        left.get(id),
        right.get(id),
        a.coverage === "declared-complete",
        b.coverage === "declared-complete",
      ),
    );
  const riskChanges = [...new Set([...left.keys(), ...right.keys()])]
    .sort()
    .flatMap((identitySha256) => {
      const old = left.get(identitySha256),
        next = right.get(identitySha256);
      const previous = new Set(old?.riskCodes ?? []),
        current = new Set(next?.riskCodes ?? []);
      return [...new Set([...previous, ...current])].sort().map((code) => ({
        identitySha256,
        code,
        change:
          previous.has(code) && current.has(code)
            ? "unchanged"
            : current.has(code) &&
                (old?.riskCodes !== undefined ||
                  (!old && a.coverage === "declared-complete"))
              ? "introduced"
              : previous.has(code) &&
                  (next?.riskCodes !== undefined ||
                    (!next && b.coverage === "declared-complete"))
                ? "resolved"
                : "unknown",
      }));
    });
  const consumers = new Map<string, Set<string>>();
  for (const o of [...a.objects, ...b.objects])
    for (const dep of o.dependencies) {
      const set = consumers.get(dep) ?? new Set<string>();
      set.add(o.identitySha256);
      consumers.set(dep, set);
    }
  const unknownDependencies = [
    ...new Set([
      ...a.objects.flatMap((o) => o.dependencies.filter((d) => !left.has(d))),
      ...b.objects.flatMap((o) => o.dependencies.filter((d) => !right.has(d))),
    ]),
  ].sort();
  const affected = new Set([
      ...changes.map((c) => c.identitySha256),
      ...unknownDependencies,
      ...componentChanges.map((c) => c.objectSha256),
      ...riskChanges
        .filter((c) => c.change !== "unchanged")
        .map((c) => c.identitySha256),
    ]),
    queue = [...affected];
  for (let i = 0; i < queue.length; i++)
    for (const id of consumers.get(queue[i]!) ?? []) {
      if (!affected.has(id)) {
        affected.add(id);
        queue.push(id);
      }
    }
  return {
    kind: "sqlserver-metadata-comparison",
    version: a.version,
    coverage: complete ? "declared-complete" : "partial",
    changes,
    riskChanges,
    componentChanges,
    unknownDependencies,
    impacted: [...affected].sort(),
    provenance: "external-unverified",
    verdict: "INCONCLUSIVE",
    executable: false,
  };
}
