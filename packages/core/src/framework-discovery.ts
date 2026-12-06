import { frameworkId, sqlPath } from "./framework-manifest.js";
import { nativeVersion, compareNativeVersions } from "./native-framework.js";
import { gooseVersion } from "./goose-native.js";

export const discoverableFrameworks = [
  "flyway",
  "prisma",
  "go-migrate",
  "goose",
] as const;
export type DiscoverableFramework = (typeof discoverableFrameworks)[number];
export type DiscoveredMigration = {
  id: string;
  kind: "versioned" | "repeatable";
  up: string;
  down: string | null;
  combined: boolean;
};

export function discoverableFramework(value: unknown): DiscoverableFramework {
  if (
    typeof value !== "string" ||
    !discoverableFrameworks.includes(value as DiscoverableFramework)
  )
    throw Error("FRAMEWORK_DISCOVERY_UNSUPPORTED");
  return value as DiscoverableFramework;
}

/** Pure, deterministic native filename inventory. No execution or inferred dependencies. */
export function classifyFrameworkPaths(
  input: unknown,
  paths: readonly string[],
) {
  const framework = discoverableFramework(input);
  if (!paths.length || paths.length > 100)
    throw Error("FRAMEWORK_DISCOVERY_LIMIT");
  if (new Set(paths.map((p) => p.toLowerCase())).size !== paths.length)
    throw Error("FRAMEWORK_DISCOVERY_DUPLICATE");
  const migrations: DiscoveredMigration[] = [];
  const downs = new Map<string, { path: string; stem: string }>();
  const upStems = new Map<string, string>();
  for (const raw of paths) {
    const path = sqlPath(raw);
    const name = path.split("/").at(-1)!;
    if (framework === "flyway" && /^R__[A-Za-z0-9_-]+\.sql$/.test(name)) {
      migrations.push({
        id: frameworkId(name.slice(0, -4)),
        kind: "repeatable",
        up: path,
        down: null,
        combined: false,
      });
      continue;
    }
    if (
      framework === "flyway" &&
      /^U[0-9]+(?:[._][0-9]+)*__[A-Za-z0-9_-]+\.sql$/.test(name)
    ) {
      const id = nativeVersion("flyway", "V" + name.slice(1));
      if (downs.has(id)) throw Error("FRAMEWORK_DISCOVERY_AMBIGUOUS");
      downs.set(id, { path, stem: "" });
      continue;
    }
    if (
      framework === "go-migrate" &&
      /^[0-9]{1,18}_[A-Za-z0-9_-]+\.down\.sql$/.test(name)
    ) {
      const stem = path.slice(0, -9);
      const id = nativeVersion("go-migrate", stem + ".up.sql");
      if (downs.has(id)) throw Error("FRAMEWORK_DISCOVERY_AMBIGUOUS");
      downs.set(id, { path, stem });
      continue;
    }
    const id =
      framework === "goose"
        ? gooseVersion(path)
        : nativeVersion(framework, path);
    if (framework === "go-migrate") upStems.set(id, path.slice(0, -7));
    migrations.push({
      id,
      kind: "versioned",
      up: path,
      down: null,
      combined: framework === "goose",
    });
  }
  if (
    !migrations.length ||
    new Set(migrations.map((m) => m.id.toLowerCase())).size !==
      migrations.length
  )
    throw Error("FRAMEWORK_DISCOVERY_AMBIGUOUS");
  for (const [id, down] of downs) {
    const up = migrations.find((m) => m.id === id);
    if (
      !up ||
      up.kind !== "versioned" ||
      (framework === "go-migrate" && upStems.get(id) !== down.stem)
    )
      throw Error("FRAMEWORK_DISCOVERY_ORPHAN_DOWN");
    up.down = down.path;
  }
  migrations.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "versioned" ? -1 : 1;
    return a.kind === "versioned"
      ? compareNativeVersions(a.id, b.id)
      : a.id < b.id
        ? -1
        : a.id > b.id
          ? 1
          : 0;
  });
  const gaps: { after: string; before: string }[] = [];
  if (framework === "go-migrate" || framework === "goose") {
    for (let i = 1; i < migrations.length; i++) {
      const a = migrations[i - 1]!.id,
        b = migrations[i]!.id;
      if (BigInt(b) > BigInt(a) + 1n) gaps.push({ after: a, before: b });
    }
  }
  return {
    framework,
    migrations,
    gaps,
    order: "declared-filename-order",
    executable: false as const,
  };
}
