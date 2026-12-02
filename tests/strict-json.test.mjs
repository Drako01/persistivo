import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, realpath, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parseStrictJson } from "../dist/packages/core/src/strict-json.js";
import { readLocalJson } from "../dist/packages/adapters/src/local-file.js";
test("valid JSON remains unchanged, distinct nested keys allowed", () => {
  const source =
    '{"a":[{"x":1},{"x":2}],"b":"escaped \\" quote","c":-1.25e2,"d":null}';
  assert.deepEqual(parseStrictJson(source), JSON.parse(source));
});
for (const source of [
  '{"x":1,"x":2}',
  '{"x":1,"\\u0078":2}',
  '{"a":[{"x":1,"x":2}]}',
]) {
  test("duplicate decoded keys rejected: " + source, () =>
    assert.throws(() => parseStrictJson(source), /DUPLICATE_JSON_KEY/),
  );
}
for (const source of [
  '{"__proto__":1}',
  '{"nested":{"constructor":0}}',
  '{"prototype":1}',
]) {
  test("prototype sensitive import rejected: " + source, () =>
    assert.throws(() => parseStrictJson(source), /UNSAFE_JSON_KEY/),
  );
}
for (const source of [
  "[1,]",
  '{"a":1,}',
  "true false",
  '{"a":1e999}',
  "[01]",
  '{"x":"\\q"}',
]) {
  test("malformed or nonfinite JSON rejected: " + source, () =>
    assert.throws(() => parseStrictJson(source), /INVALID_JSON/),
  );
}
test("nested and node budgets fail closed", () => {
  assert.throws(
    () => parseStrictJson("[".repeat(66) + "0" + "]".repeat(66)),
    /JSON_STRUCTURE_LIMIT/,
  );
  assert.throws(
    () => parseStrictJson("[" + Array(100001).fill("0").join(",") + "]"),
    /JSON_STRUCTURE_LIMIT/,
  );
});
test("filesystem import uses same duplicate key boundary", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-strict-json-")),
  );
  try {
    await writeFile(
      join(root, "input.json"),
      '{"mode":"offline","mode":"production"}',
    );
    await assert.rejects(
      readLocalJson(root, "input.json"),
      /DUPLICATE_JSON_KEY/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
