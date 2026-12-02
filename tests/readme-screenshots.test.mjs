import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const prefix = "https://raw.githubusercontent.com/Drako01/persistivo/";
const signature = Buffer.from([255, 216, 255]);

for (const [file, expected] of [
  ["README.md", 3],
  ["docs/README_ES.md", 2],
  ["docs/README_PT.md", 2],
]) {
  test(`${file} uses public immutable JPEG screenshot URLs`, async () => {
    const readme = await readFile(new URL(file, root), "utf8");
    assert.ok(!readme.startsWith("\uFEFF"));
    const images = [...readme.matchAll(/!\[[^\]]+\]\(([^)]+)\)/g)];
    assert.equal(images.length, expected);
    for (const [, url] of images) {
      assert.ok(url.startsWith(prefix));
      const relative = url.slice(prefix.length);
      assert.match(
        relative,
        /^[a-f0-9]{40}\/assets\/screenshots\/[a-z0-9-]+\.jpg$/,
      );
      const asset = relative.slice(41);
      const bytes = await readFile(new URL(asset, root));
      assert.deepEqual(bytes.subarray(0, 3), signature);
    }
    for (const [, url] of readme.matchAll(/(?<!!)\[[^\]]+\]\(([^)]+)\)/g))
      assert.ok(url.startsWith("https://"), url);
  });
}

test("screenshot packaging globs match actual files", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("package.json", root), "utf8"),
  );
  const files = await readdir(new URL("assets/screenshots/", root));
  const patterns = manifest.files.filter((pattern) =>
    pattern.startsWith("assets/screenshots/"),
  );
  assert.ok(patterns.length > 0);
  for (const pattern of patterns) {
    assert.match(pattern, /^assets\/screenshots\/\*\.(?:jpg|png)$/);
    const extension = pattern.slice(pattern.lastIndexOf("."));
    assert.ok(
      files.some((file) => file.endsWith(extension)),
      pattern,
    );
  }
});
