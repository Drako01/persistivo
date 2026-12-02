export const limits = Object.freeze({
  files: 100,
  bytes: 5 * 1024 * 1024,
  entries: 1000,
});
export type MigrationName = { name: string; ordinal: number };
export type Ordering = {
  files: MigrationName[];
  duplicates: number[];
  gaps: { after: number; before: number }[];
};

export function orderMigrations(names: readonly string[]): Ordering {
  if (names.length > limits.files) throw new Error("FILE_LIMIT");
  const files = names.map((name) => {
    const match = /^([0-9]{1,12})_[a-zA-Z0-9_-]+\.sql$/.exec(name);
    if (!match || !match[1]) throw new Error("UNSUPPORTED_FILENAME");
    return { name, ordinal: Number(match[1]) };
  });
  files.sort(
    (a, b) =>
      a.ordinal - b.ordinal || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );
  const duplicates = new Set<number>();
  const gaps: Ordering["gaps"] = [];
  for (let i = 1; i < files.length; i++) {
    const previous = files[i - 1]!;
    const current = files[i]!;
    if (current.ordinal === previous.ordinal) duplicates.add(current.ordinal);
    if (current.ordinal > previous.ordinal + 1) {
      gaps.push({ after: previous.ordinal, before: current.ordinal });
    }
  }
  return { files, duplicates: [...duplicates], gaps };
}

export function declaredPostgres(version: string) {
  if (!/^[0-9]{1,2}(?:\.[0-9]{1,3}){0,2}$/.test(version)) {
    throw new Error("INVALID_DECLARED_VERSION");
  }
  return {
    family: "postgresql" as const,
    version,
    provenance: "declared" as const,
    lexicalInspection: "partial" as const,
    grammarInspection: "partial" as const,
    catalog: "unknown" as const,
    execution: "unsupported" as const,
  };
}
