// Inspect only named CHECK declarations in bounded CREATE TABLE metadata.
// Never execute or evaluate expressions. Strings, comments and nested expressions
// are not interpreted as declarations.
type Token = {
  kind: "word" | "identifier" | "string" | "symbol";
  value: string;
};
export function sqliteNamedCheck(sql: string, name: string): number | null {
  if (sql.length > 65536 || !/^[a-z][a-z0-9_]{0,47}$/.test(name)) return null;
  const tokens: Token[] = [];
  let i = 0;
  while (i < sql.length) {
    const c = sql[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (sql.startsWith("--", i)) {
      const end = sql.indexOf("\n", i);
      i = end < 0 ? sql.length : end + 1;
      continue;
    }
    if (sql.startsWith("/*", i)) {
      const end = sql.indexOf("*/", i + 2);
      if (end < 0) return null;
      i = end + 2;
      continue;
    }
    if (c === "'" || c === '"' || c === String.fromCharCode(96) || c === "[") {
      const end = c === "[" ? "]" : c;
      let value = "",
        closed = false;
      i++;
      while (i < sql.length) {
        const ch = sql[i++]!;
        if (ch === end) {
          if (c !== "[" && sql[i] === end) {
            value += end;
            i++;
            continue;
          }
          closed = true;
          break;
        }
        value += ch;
      }
      if (!closed) return null;
      tokens.push({
        kind: c === "'" ? "string" : "identifier",
        value: value.toLowerCase(),
      });
    } else if (/[a-zA-Z_]/.test(c)) {
      const start = i++;
      while (i < sql.length && /[a-zA-Z0-9_$]/.test(sql[i]!)) i++;
      tokens.push({ kind: "word", value: sql.slice(start, i).toLowerCase() });
    } else {
      tokens.push({ kind: "symbol", value: c });
      i++;
    }
    if (tokens.length > 16384) return null;
  }
  if (tokens[0]?.value !== "create" || tokens[1]?.value !== "table")
    return null;
  let depth = 0,
    count = 0,
    started = false,
    closed = false;
  for (let j = 2; j < tokens.length; j++) {
    const token = tokens[j]!;
    if (token.kind === "symbol" && token.value === "(") {
      depth++;
      started = true;
      continue;
    }
    if (token.kind === "symbol" && token.value === ")") {
      if (--depth < 0) return null;
      if (started && depth === 0) {
        closed = true;
        break;
      }
      continue;
    }
    if (depth !== 1 || token.kind !== "word" || token.value !== "constraint")
      continue;
    const identifier = tokens[j + 1],
      check = tokens[j + 2],
      open = tokens[j + 3];
    if (
      identifier &&
      (identifier.kind === "word" ||
        identifier.kind === "identifier" ||
        identifier.kind === "string") &&
      identifier.value === name &&
      check?.kind === "word" &&
      check.value === "check" &&
      open?.kind === "symbol" &&
      open.value === "("
    )
      count++;
  }
  return closed && depth === 0 ? (count > 1 ? null : count) : null;
}
