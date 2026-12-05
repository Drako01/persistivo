import { parseLiquibaseChangelog } from "./liquibase-native.js";
import { limits } from "./migrations.js";

type ChangeSet = { id: string; author: string; changes: [{ sqlFile: { path: string; relativeToChangelogFile: true } }] };
const invalid = (): never => { throw Error("UNSUPPORTED_LIQUIBASE_TEXT"); };
const change = (id: string, author: string, path: string): ChangeSet =>
  ({ id, author, changes: [{ sqlFile: { path, relativeToChangelogFile: true } }] });

/** Deliberately restricted XML grammar: no entities, namespaces other than the
 * Liquibase default, includes, DTDs, processing instructions or external lookup. */
function xmlChanges(input: string): ChangeSet[] {
  let text = input.trim();
  if (/^<\?xml version="1\.0"(?: encoding="UTF-8")?\?>/.test(text))
    text = text.replace(/^<\?xml version="1\.0"(?: encoding="UTF-8")?\?>\s*/, "");
  if (/[&\u0000]/.test(text) || /<!|<\?/.test(text)) return invalid();
  const opening = /^<databaseChangeLog(?: xmlns="http:\/\/www\.liquibase\.org\/xml\/ns\/dbchangelog")?>/.exec(text);
  if (!opening || !text.endsWith("</databaseChangeLog>")) return invalid();
  text = text.slice(opening[0].length, -"</databaseChangeLog>".length).trim();
  const rows: ChangeSet[] = [];
  const attributes = (source: string, names: readonly string[]) => {
    const values = new Map<string, string>();
    let rest = source.trim();
    while (rest) {
      const a = /^([A-Za-z]+)\s*=\s*(?:"([^"]*)"|'([^']*)')(?:\s+|$)/.exec(rest);
      if (!a || !names.includes(a[1]!) || values.has(a[1]!)) return invalid();
      values.set(a[1]!, a[2] ?? a[3]!);
      rest = rest.slice(a[0].length).trim();
    }
    if (values.size !== names.length) return invalid();
    return values;
  };
  while (text) {
    const match = /^<changeSet\s+([^<>]+)>\s*<sqlFile\s+([^<>]+?)\/>\s*<\/changeSet>/.exec(text);
    if (!match || rows.length >= limits.files) return invalid();
    const c = attributes(match[1]!, ["id", "author"]);
    const f = attributes(match[2]!, ["path", "relativeToChangelogFile"]);
    if (f.get("relativeToChangelogFile") !== "true") return invalid();
    rows.push(change(c.get("id")!, c.get("author")!, f.get("path")!));
    text = text.slice(match[0].length).trim();
  }
  return rows;
}

/** Fixed YAML indentation and scalar subset; reject aliases, anchors, tags,
 * multiline values and arbitrary mappings rather than interpreting them. */
function yamlChanges(input: string): ChangeSet[] {
  const lines = input.replace(/\r\n/g, "\n").split("\n").filter(line => line.trim() !== "");
  if (lines.shift() !== "databaseChangeLog:" || !lines.length || lines.length % 7 !== 0 || lines.length / 7 > limits.files) return invalid();
  const rows: ChangeSet[] = [];
  const scalar = (line: string, prefix: string) => {
    if (!line.startsWith(prefix)) return invalid();
    const value = line.slice(prefix.length).trim();
    if (!/^(?:[A-Za-z0-9_./-]+|"[A-Za-z0-9_./-]+"|'[A-Za-z0-9_./-]+')$/.test(value)) return invalid();
    return value.startsWith('"') || value.startsWith("'") ? value.slice(1, -1) : value;
  };
  for (let i = 0; i < lines.length; i += 7) {
    const block = lines.slice(i, i + 7);
    if (block[0] !== "  - changeSet:" || block[3] !== "      changes:" ||
      block[4] !== "        - sqlFile:" || block[6] !== "            relativeToChangelogFile: true") return invalid();
    rows.push(change(scalar(block[1]!, "      id: "), scalar(block[2]!, "      author: "), scalar(block[5]!, "            path: ")));
  }
  return rows;
}

export function parseLiquibaseText(input: string, format: "xml" | "yaml", version: string) {
  if (new TextEncoder().encode(input).length > 262144 || input.includes("\0")) return invalid();
  const rows = format === "xml" ? xmlChanges(input) : format === "yaml" ? yamlChanges(input) : invalid();
  return parseLiquibaseChangelog({ databaseChangeLog: rows.map(changeSet => ({ changeSet })) }, version);
}
