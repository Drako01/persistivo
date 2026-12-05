import { parseLiquibaseChangelog } from "./liquibase-native.js";
import { limits } from "./migrations.js";

type ChangeSet = {
  id: string;
  author: string;
  changes: [{ sqlFile: { path: string; relativeToChangelogFile: true } }];
  rollback?: [{ sqlFile: { path: string; relativeToChangelogFile: true } }];
};
const invalid = (): never => {
  throw Error("UNSUPPORTED_LIQUIBASE_TEXT");
};
const change = (
  id: string,
  author: string,
  path: string,
  down?: string,
): ChangeSet => ({
  id,
  author,
  changes: [{ sqlFile: { path, relativeToChangelogFile: true } }],
  ...(down === undefined
    ? {}
    : {
        rollback: [{ sqlFile: { path: down, relativeToChangelogFile: true } }],
      }),
});

/** Deliberately restricted XML grammar: no entities, namespaces other than the
 * Liquibase default, includes, DTDs, processing instructions or external lookup. */
function xmlChanges(input: string): ChangeSet[] {
  let text = input.trim();
  if (/^<\?xml version="1\.0"(?: encoding="UTF-8")?\?>/.test(text))
    text = text.replace(
      /^<\?xml version="1\.0"(?: encoding="UTF-8")?\?>\s*/,
      "",
    );
  if (/[&\u0000]/.test(text) || /<!|<\?/.test(text)) return invalid();
  const opening = /^<databaseChangeLog(?:\s+([^<>]*))?>/.exec(text);
  if (!opening || !text.endsWith("</databaseChangeLog>")) return invalid();
  text = text.slice(opening[0].length, -"</databaseChangeLog>".length).trim();
  const rows: ChangeSet[] = [];
  const attributes = (
    source: string,
    names: readonly string[],
    required = names,
  ) => {
    const values = new Map<string, string>();
    let rest = source.trim();
    while (rest) {
      const a =
        /^([A-Za-z][A-Za-z0-9:._-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')(?:\s+|$)/.exec(
          rest,
        );
      if (!a || !names.includes(a[1]!) || values.has(a[1]!)) return invalid();
      values.set(a[1]!, a[2] ?? a[3]!);
      rest = rest.slice(a[0].length).trim();
    }
    if (required.some((name) => !values.has(name))) return invalid();
    return values;
  };
  // Standard Liquibase XSD declarations are metadata only. Never resolve URLs.
  const root = attributes(
    opening[1] ?? "",
    ["xmlns", "xmlns:xsi", "xsi:schemaLocation"],
    [],
  );
  const namespace = "http://www.liquibase.org/xml/ns/dbchangelog";
  if (root.has("xmlns") && root.get("xmlns") !== namespace) return invalid();
  if (
    root.has("xmlns:xsi") &&
    root.get("xmlns:xsi") !== "http://www.w3.org/2001/XMLSchema-instance"
  )
    return invalid();
  if (root.has("xsi:schemaLocation")) {
    const values = root.get("xsi:schemaLocation")!.trim().split(/\s+/);
    if (
      root.get("xmlns") !== namespace ||
      !root.has("xmlns:xsi") ||
      values.length !== 2 ||
      values[0] !== namespace ||
      !/^https?:\/\/www\.liquibase\.org\/xml\/ns\/dbchangelog\/dbchangelog-(?:latest|[0-9]+\.[0-9]+)\.xsd$/.test(
        values[1]!,
      )
    )
      return invalid();
  }
  while (text) {
    const match =
      /^<changeSet\s+([^<>]+)>\s*<sqlFile\s+([^<>]+?)\/>\s*(?:<rollback>\s*<sqlFile\s+([^<>]+?)\/>\s*<\/rollback>\s*)?<\/changeSet>/.exec(
        text,
      );
    if (!match || rows.length >= limits.files) return invalid();
    const c = attributes(match[1]!, ["id", "author"]);
    const f = attributes(match[2]!, ["path", "relativeToChangelogFile"]);
    if (f.get("relativeToChangelogFile") !== "true") return invalid();
    const down =
      match[3] === undefined
        ? undefined
        : attributes(match[3], ["path", "relativeToChangelogFile"]);
    if (down && down.get("relativeToChangelogFile") !== "true")
      return invalid();
    rows.push(
      change(c.get("id")!, c.get("author")!, f.get("path")!, down?.get("path")),
    );
    text = text.slice(match[0].length).trim();
  }
  return rows;
}

/** Fixed YAML indentation and scalar subset; reject aliases, anchors, tags,
 * multiline values and arbitrary mappings rather than interpreting them. */
function yamlChanges(input: string): ChangeSet[] {
  const lines = input
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => line.trim() !== "" && !/^\s*#/.test(line));
  if (
    lines.shift() !== "databaseChangeLog:" ||
    !lines.length ||
    lines.length > limits.files * 11
  )
    return invalid();
  const rows: ChangeSet[] = [];
  const scalar = (line: string, prefix: string) => {
    if (!line.startsWith(prefix)) return invalid();
    const value = line.slice(prefix.length).trim();
    if (
      !/^(?:[A-Za-z0-9_./-]+|"[A-Za-z0-9_./-]+"|'[A-Za-z0-9_./-]+')$/.test(
        value,
      )
    )
      return invalid();
    return value.startsWith('"') || value.startsWith("'")
      ? value.slice(1, -1)
      : value;
  };
  for (let i = 0; i < lines.length; ) {
    if (rows.length >= limits.files) return invalid();
    const block = lines.slice(i, i + 7);
    if (
      block[0] !== "  - changeSet:" ||
      block[3] !== "      changes:" ||
      block[4] !== "        - sqlFile:"
    )
      return invalid();
    const identity = block.slice(1, 3);
    const fields = block.slice(5, 7);
    const one = (values: string[], prefix: string) => {
      const matches = values.filter((value) => value.startsWith(prefix));
      if (matches.length !== 1) return invalid();
      return matches[0]!;
    };
    if (
      one(fields, "            relativeToChangelogFile: ") !==
      "            relativeToChangelogFile: true"
    )
      return invalid();
    i += 7;
    let down: string | undefined;
    if (lines[i] === "      rollback:") {
      const rollback = lines.slice(i, i + 4);
      if (
        rollback.length !== 4 ||
        rollback[1] !== "        - sqlFile:" ||
        one(rollback.slice(2), "            relativeToChangelogFile: ") !==
          "            relativeToChangelogFile: true"
      )
        return invalid();
      down = scalar(
        one(rollback.slice(2), "            path: "),
        "            path: ",
      );
      i += 4;
    }
    rows.push(
      change(
        scalar(one(identity, "      id: "), "      id: "),
        scalar(one(identity, "      author: "), "      author: "),
        scalar(one(fields, "            path: "), "            path: "),
        down,
      ),
    );
  }
  return rows;
}

export function parseLiquibaseText(
  input: string,
  format: "xml" | "yaml",
  version: string,
  engine: unknown = "postgresql",
  allowRollback = false,
) {
  if (new TextEncoder().encode(input).length > 262144 || input.includes("\0"))
    return invalid();
  const rows =
    format === "xml"
      ? xmlChanges(input)
      : format === "yaml"
        ? yamlChanges(input)
        : invalid();
  return parseLiquibaseChangelog(
    { databaseChangeLog: rows.map((changeSet) => ({ changeSet })) },
    version,
    engine,
    allowRollback,
  );
}
