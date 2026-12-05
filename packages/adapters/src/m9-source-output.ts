/** SQLCMD renders bounded fixed-width ASCII hex chunks, not raw multiline JSON.
 * This prevents output wrapping/truncation from silently changing metadata. */
export function decodeSqlServerMetadata(output: string): string {
  if (Buffer.byteLength(output) > 1024 * 1024) throw Error("M9_SOURCE_OUTPUT_LIMIT");
  const lines = output.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const end = lines.pop();
  const match = /^PERSISTIVO_M9_END ([1-9]\d{0,5})$/.exec(end ?? "");
  if (!match || !lines.length || lines.length > 88) throw Error("M9_SOURCE_OUTPUT");
  const size = Number(match[1]);
  if (size > 262144 || size % 2 !== 0) throw Error("M9_SOURCE_OUTPUT");
  let observed = 0;
  const chunks = lines.map((line, i) => {
    const row = /^PERSISTIVO_M9_HEX ([0-9a-fA-F]{2,6000})$/.exec(line);
    if (!row || row[1]!.length % 2 !== 0) throw Error("M9_SOURCE_OUTPUT");
    const chunk = Buffer.from(row[1]!, "hex");
    if (i < lines.length - 1 && chunk.length !== 3000) throw Error("M9_SOURCE_OUTPUT");
    observed += chunk.length;
    if (observed > size) throw Error("M9_SOURCE_OUTPUT");
    return chunk;
  });
  if (observed !== size) throw Error("M9_SOURCE_OUTPUT");
  return new TextDecoder("utf-16le", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks));
}
