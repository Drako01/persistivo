import test from "node:test";
import assert from "node:assert/strict";
import {
  decodeSqlServerMetadata,
  decodeM9NativeOutput,
} from "../dist/packages/adapters/src/m9-source-output.js";

const frame = (value) => {
  const bytes = Buffer.from(value, "utf16le"),
    rows = [];
  for (let i = 0; i < bytes.length; i += 3000)
    rows.push(
      "PERSISTIVO_M9_HEX " + bytes.subarray(i, i + 3000).toString("hex"),
    );
  rows.push("PERSISTIVO_M9_END " + bytes.length);
  return rows.join("\r\n") + "\r\n";
};
test("SQL metadata framing round trips non-ASCII, multiline strings and surrogate pairs", () => {
  const payload = JSON.stringify({
    value: "a".repeat(1494) + "🧪\nñ" + "b".repeat(5000),
  });
  assert.equal(decodeSqlServerMetadata(frame(payload)), payload);
});
test("SQL metadata framing rejects truncation, injected rows and invalid UTF-16", () => {
  const valid = frame('{"value":"ok"}');
  assert.throws(() =>
    decodeSqlServerMetadata(valid.replace(/END \d+/, "END 2")),
  );
  assert.throws(() => decodeSqlServerMetadata("unexpected\n" + valid));
  assert.throws(() =>
    decodeSqlServerMetadata("PERSISTIVO_M9_HEX 00d8\nPERSISTIVO_M9_END 2\n"),
  );
  assert.throws(() => decodeSqlServerMetadata(valid.split("\r\n")[0]));
});

test("native metadata rejects malformed UTF-8 and duplicate or oversized frames", () => {
  const json = JSON.stringify({ value: "ñ🧪" });
  assert.equal(
    decodeM9NativeOutput(
      Buffer.from("PERSISTIVO_M9 " + json + "\n"),
      "mongodb",
    ),
    json,
  );
  assert.equal(
    decodeM9NativeOutput(Buffer.from(frame(json)), "sqlserver"),
    json,
  );
  const invalid = Buffer.concat([
    Buffer.from('PERSISTIVO_M9 {"value":"'),
    Buffer.from([0xff]),
    Buffer.from('"}\n'),
  ]);
  assert.throws(
    () => decodeM9NativeOutput(invalid, "mongodb"),
    /M9_SOURCE_OUTPUT/,
  );
  assert.throws(
    () =>
      decodeM9NativeOutput(
        Buffer.concat([Buffer.from(frame(json)), Buffer.from([0xff])]),
        "sqlserver",
      ),
    /M9_SOURCE_OUTPUT/,
  );
  assert.throws(
    () =>
      decodeM9NativeOutput(
        Buffer.from("PERSISTIVO_M9 {}\nPERSISTIVO_M9 {}\n"),
        "mongodb",
      ),
    /M9_SOURCE_OUTPUT/,
  );
  assert.throws(
    () => decodeM9NativeOutput(Buffer.alloc(1024 * 1024 + 1), "mongodb"),
    /M9_SOURCE_OUTPUT_LIMIT/,
  );
});
