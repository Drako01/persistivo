import { sourceReadOnly, readSource } from "./runtime-authority.js";
import { lstat, realpath } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { bindSnapshotBytes } from "./snapshot-source.js";
import type { FindingTarget } from "./finding-targets.js";
import {
  parseRelationalCatalog,
  compareRelationalCatalogs,
  catalogDependencies,
  type CatalogSnapshot,
  type CatalogFamily,
  type CatalogComponent,
  type CatalogComponentKind,
} from "../../core/src/relational-catalog.js";
import type { SqliteSnapshot } from "./sqlite-catalog.js";
import {
  describeTypeShape,
  type TypeShape,
} from "../../core/src/type-transition.js";
import { localPath } from "./local-path.js";
const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const key = (scope: string, name: string) => hash([scope, name]);
const component = (
  kind: CatalogComponentKind,
  identity: unknown,
  metadata: unknown,
  flags: string[] = [],
  typeShape: TypeShape | null = null,
): CatalogComponent => ({
  kind,
  key: hash([kind, identity]),
  digest: hash(metadata),
  flags,
  ...(typeShape ? { typeShape } : {}),
});
export function normalizeSqliteCatalog(
  s: SqliteSnapshot,
  identity: string,
): CatalogSnapshot {
  const scope = "main";
  return parseRelationalCatalog({
    schemaVersion: 1,
    family: "sqlite",
    version: s.version,
    scopeSha256: hash(scope),
    sourceSha256: hash(identity),
    objects: s.tables.map((t) => ({
      key: key(scope, t.name),
      digest: hash({
        table: t,
        objects: s.schemaObjects.filter((o) => o.table === t.name),
      }),
      dependencies: [
        ...new Set(t.foreignKeys.map((f) => key(scope, f.targetTable))),
      ].sort(),
      components: [
        component(
          "table",
          t.name,
          { strict: t.strict, withoutRowid: t.withoutRowid },
          [
            ...(t.strict ? ["STRICT"] : []),
            ...(t.withoutRowid ? ["WITHOUT_ROWID"] : []),
          ],
        ),
        ...t.columns.map((c) =>
          component("column", c.name, c, [
            ...(c.notNull ? ["NOT_NULL"] : []),
            ...(c.primaryOrdinal ? ["PRIMARY"] : []),
            ...(c.defaultSha256 ? ["DEFAULT"] : []),
          ]),
        ),
        ...t.indexes.map((i) =>
          component("index", i.name, i, [
            ...(i.unique ? ["UNIQUE"] : []),
            ...(i.partial ? ["PARTIAL"] : []),
          ]),
        ),
        ...t.foreignKeys.map((f) =>
          component("foreign-key", [f.id, f.sequence], f),
        ),
        ...s.schemaObjects
          .filter((o) => o.table === t.name)
          .map((o) => component("definition", [o.type, o.name], o)),
      ],
    })),
    omissions: [...s.omissions, "COMPONENT_METADATA_HASHED"],
  });
}
export type ServerCatalogSections = {
  tables: string[][];
  columns: string[][];
  constraints: string[][];
  indexes: string[][];
  foreignKeys: string[][];
  rules: string[][];
};
export function normalizeServerCatalog(
  family: Exclude<CatalogFamily, "sqlite">,
  version: string,
  scope: string,
  identity: string,
  sections: ServerCatalogSections,
): CatalogSnapshot {
  const { tables, columns, constraints, indexes, foreignKeys, rules } =
    sections;
  const groups = [columns, constraints, indexes, foreignKeys, rules];
  if (
    tables.length > 1000 ||
    groups.some((g) => g.length > 10000) ||
    new Set(tables.map((t) => t[0])).size !== tables.length
  )
    throw Error("CATALOG_LIMIT");
  const known = new Set(tables.map((t) => t[0]));
  if (groups.some((g) => g.some((r) => !known.has(r[0]))))
    throw Error("CATALOG_UNBOUND_ROW");
  return parseRelationalCatalog({
    schemaVersion: 1,
    family,
    version,
    scopeSha256: hash(scope),
    sourceSha256: hash(identity),
    objects: tables.map((t) => {
      const name = t[0]!;
      return {
        key: key(scope, name),
        digest: hash([
          t,
          ...groups.map((g) =>
            g
              .filter((r) => r[0] === name)
              .map((r) => JSON.stringify(r))
              .sort(),
          ),
        ]),
        dependencies: [
          ...new Set(
            foreignKeys
              .filter((f) => f[0] === name)
              .map((f) => key(f[4]!, f[5]!)),
          ),
        ].sort(),
        components: [
          component("table", name, t, t[1] === "InnoDB" ? ["INNODB"] : []),
          ...columns
            .filter((r) => r[0] === name)
            .map((r) =>
              component(
                "column",
                r[1],
                r,
                [
                  ...(r[4] === "NO" ? ["NOT_NULL"] : []),
                  ...(r[6] === "PRI" ? ["PRIMARY"] : []),
                  ...(r[5] !== "NULL" ? ["DEFAULT"] : []),
                ],
                describeTypeShape(family, r[3] ?? ""),
              ),
            ),
          ...constraints
            .filter((r) => r[0] === name)
            .map((r) =>
              component(
                "constraint",
                r[1],
                r,
                r[2] === "PRIMARY KEY"
                  ? ["PRIMARY"]
                  : r[2] === "UNIQUE"
                    ? ["UNIQUE"]
                    : [],
              ),
            ),
          ...indexes
            .filter((r) => r[0] === name)
            .map((r) =>
              component(
                "index",
                [r[1], r[3]],
                r,
                r[2] === "0" ? ["UNIQUE"] : [],
              ),
            ),
          ...foreignKeys
            .filter((r) => r[0] === name)
            .map((r) => component("foreign-key", [r[1], r[3]], r)),
          ...rules
            .filter((r) => r[0] === name)
            .map((r) => component("rule", r[1], r)),
        ],
      };
    }),
    omissions: [
      "RAW_NAMES",
      "BUSINESS_ROWS",
      "VIEW_DEFINITIONS",
      "TRIGGER_DEFINITIONS",
      "CHECK_EXPRESSIONS",
      "FUNCTIONAL_INDEX_EXPRESSIONS",
      "COMPONENT_METADATA_HASHED",
      "CANONICAL_ROW_DIGEST",
    ],
  });
}
export async function reviewCatalogFiles(
  root: string,
  before: string,
  after?: string,
  onSources?: (targets: readonly FindingTarget[]) => void,
) {
  const guard = await rootGuard(root),
    limit = 1024 * 1024,
    first = await readLocalJson(guard.selected, before, limit),
    a = parseRelationalCatalog(first.value);
  const second =
    after === undefined
      ? null
      : await readLocalJson(guard.selected, after, limit);
  const result = second
    ? compareRelationalCatalogs(a, second.value)
    : { snapshot: a, dependencies: catalogDependencies(a) };
  if (
    !(await readLocalJson(guard.selected, before, limit)).bytes.equals(
      first.bytes,
    ) ||
    (after !== undefined &&
      second &&
      !(await readLocalJson(guard.selected, after, limit)).bytes.equals(
        second.bytes,
      ))
  )
    throw Error("CATALOG_CHANGED");
  await guard.verify();
  if (after !== undefined && second) {
    const inputs = [
      bindSnapshotBytes(before, "before", first.bytes),
      bindSnapshotBytes(after, "after", second.bytes),
    ];
    onSources?.(inputs.map((input) => input.target));
    return { ...result, driftSources: inputs.map((input) => input.summary) };
  }
  return result;
}
export async function captureLocalSqliteCatalog(root: string, file: string) {
  const { inspectSqliteSource } = await import("./sqlite-catalog.js");
  const guard = await rootGuard(root);
  if (!/^[A-Za-z0-9_-]{1,80}\.(?:db|sqlite|sqlite3)$/.test(file))
    throw Error("SQLITE_SOURCE_NAME");
  const path = join(guard.selected, file),
    original = await lstat(path, { bigint: true });
  const verify = async () => {
    await guard.verify();
    const now = await lstat(path, { bigint: true });
    if (
      !now.isFile() ||
      now.isSymbolicLink() ||
      now.nlink !== 1n ||
      (await realpath(path)) !== path ||
      now.dev !== original.dev ||
      now.ino !== original.ino ||
      now.size !== original.size ||
      now.mtimeNs !== original.mtimeNs ||
      now.ctimeNs !== original.ctimeNs
    )
      throw Error("SQLITE_SOURCE_CHANGED");
  };
  const binding = hash([
    guard.selected,
    file,
    String(original.dev),
    String(original.ino),
    String(original.mtimeNs),
  ]);
  const authority = await sourceReadOnly(binding, verify);
  return readSource(authority, binding, async () => {
    const snapshot = inspectSqliteSource(guard.selected, file);
    await verify();
    return normalizeSqliteCatalog(
      snapshot,
      JSON.stringify([localPath(root), file]),
    );
  });
}
