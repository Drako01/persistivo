// Static T-SQL batch segmentation only. Never use this result as execution authority.
export function splitSqlServerBatches(sql: string) {
  if (
    new TextEncoder().encode(sql).length > 5 * 1024 * 1024 ||
    sql.includes("\0")
  )
    throw Error("TSQL_SOURCE_LIMIT");
  let state: "normal" | "single" | "double" | "bracket" = "normal";
  let depth = 0,
    start = 0,
    line = 1,
    firstLine = 1;
  const batches: { start: number; end: number; firstLine: number }[] = [];
  const append = (end: number) => {
    if (sql.slice(start, end).trim()) {
      if (batches.length >= 1000) throw Error("TSQL_BATCH_LIMIT");
      batches.push({ start, end, firstLine });
    }
  };
  for (let pos = 0; pos < sql.length; ) {
    let end = pos;
    while (end < sql.length && sql[end] !== "\r" && sql[end] !== "\n") end++;
    const text = sql.slice(pos, end);
    if (sql[end] === "\r" && sql[end + 1] === "\n") end += 2;
    else if (end < sql.length) end++;
    if (state === "normal" && depth === 0) {
      if (/^\s*(?:!!|:[a-z])/i.test(text))
        throw Error("TSQL_SQLCMD_UNSUPPORTED");
      if (/^\s*GO(?:\s|$)/i.test(text)) {
        if (!/^\s*GO\s*(?:--[^\r\n]*)?$/i.test(text))
          throw Error("TSQL_BATCH_DIRECTIVE_UNSUPPORTED");
        append(pos);
        start = end;
        firstLine = line + 1;
        pos = end;
        line++;
        continue;
      }
    }
    for (let i = pos; i < end; i++) {
      const ch = sql[i],
        next = sql[i + 1];
      if (depth > 0) {
        if (ch === "/" && next === "*") {
          if (++depth > 64) throw Error("TSQL_COMMENT_DEPTH");
          i++;
        } else if (ch === "*" && next === "/") {
          depth--;
          i++;
        }
      } else if (state !== "normal") {
        const close = state === "single" ? "'" : state === "double" ? '"' : "]";
        if (ch === close) {
          if (next === close) i++;
          else state = "normal";
        }
      } else if (ch === "-" && next === "-") {
        break;
      } else if (ch === "/" && next === "*") {
        depth = 1;
        i++;
      } else if (ch === "'") state = "single";
      else if (ch === '"') state = "double";
      else if (ch === "[") state = "bracket";
    }
    pos = end;
    line++;
  }
  if (state !== "normal" || depth !== 0)
    throw Error("TSQL_UNTERMINATED_SOURCE");
  append(sql.length);
  return batches;
}
