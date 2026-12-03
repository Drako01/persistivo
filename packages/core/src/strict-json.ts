// JSON.parse alone silently accepts duplicate keys. Validate the token structure
// before parsing, preserving standard JSON semantics and rejecting ambiguous imports.
export function parseStrictJson(
  source: string,
  onValue?: (pointer: string, offset: number) => void,
): unknown {
  let at = 0,
    nodes = 0;
  function fail(): never {
    throw new Error("INVALID_JSON");
  }
  function ws() {
    while (at < source.length && /[ \t\r\n]/.test(source[at]!)) at++;
  }
  function take(c: string) {
    ws();
    if (source[at] !== c) return false;
    at++;
    return true;
  }
  function string(): string {
    ws();
    if (source[at] !== '"') return fail();
    const start = at++;
    while (at < source.length) {
      const ch = source[at++]!;
      if (ch === "\\") {
        if (at >= source.length) return fail();
        at++;
      } else if (ch === '"') {
        try {
          return JSON.parse(source.slice(start, at)) as string;
        } catch {
          return fail();
        }
      }
    }
    return fail();
  }
  function value(depth: number, pointer = ""): void {
    if (depth > 64 || ++nodes > 100000) throw new Error("JSON_STRUCTURE_LIMIT");
    ws();
    onValue?.(pointer, at);
    if (take("{")) {
      const keys = new Set<string>();
      if (take("}")) return;
      do {
        const key = string();
        if (keys.has(key)) throw new Error("DUPLICATE_JSON_KEY");
        if (["__proto__", "constructor", "prototype"].includes(key))
          throw new Error("UNSAFE_JSON_KEY");
        keys.add(key);
        if (!take(":")) return fail();
        value(
          depth + 1,
          onValue
            ? pointer + "/" + key.replaceAll("~", "~0").replaceAll("/", "~1")
            : "",
        );
      } while (take(","));
      if (!take("}")) return fail();
    } else if (take("[")) {
      if (take("]")) return;
      let index = 0;
      do {
        value(depth + 1, onValue ? pointer + "/" + index++ : "");
      } while (take(","));
      if (!take("]")) return fail();
    } else if (source[at] === '"') {
      string();
    } else {
      const token =
        /(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/y;
      token.lastIndex = at;
      const match = token.exec(source);
      if (!match) return fail();
      at = token.lastIndex;
      if (/^[-0-9]/.test(match[0]) && !Number.isFinite(Number(match[0])))
        return fail();
    }
  }
  value(0);
  ws();
  if (at !== source.length) return fail();
  return JSON.parse(source) as unknown;
}
