import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const prefix =
  "https://raw.githubusercontent.com/Drako01/persistivo/";
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

for (const [file, expected] of [
  ["README.md", 3],
  ["docs/README_ES.md", 2],
  ["docs/README_PT.md", 2],
]) {
  test(`${file} uses public immutable PNG screenshot URLs`, async () => {
    const readme = await readFile(new URL(file, root), "utf8");
    assert.ok(!readme.startsWith("\uFEFF"));
    const images = [...readme.matchAll(/!\[[^\]]+\]\(([^)]+)\)/g)];
    assert.equal(images.length, expected);
    for (const [, url] of images) {
      assert.ok(url.startsWith(prefix));
      const relative = url.slice(prefix.length);
      assert.match(
        relative,
        /^[a-f0-9]{40}\/assets\/screenshots\/[a-z0-9-]+\.png$/,
      );
      const asset = relative.slice(41);
      const bytes = await readFile(new URL(asset, root));
      assert.deepEqual(bytes.subarray(0, 8), signature);
    }
    for (const [, url] of readme.matchAll(/(?<!!)\[[^\]]+\]\(([^)]+)\)/g))
      assert.ok(url.startsWith("https://"), url);
  });
}
