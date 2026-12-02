import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("GitHub Releases is an independent mandatory qualified-artifact job", async () => {
  const workflow = await readFile(
    new URL("../.github/workflows/publish.yml", import.meta.url),
    "utf8",
  );
  const job = workflow.split("\n  github-release:\n")[1];
  assert.ok(job);
  assert.match(job, /needs: \[authorize, artifact\]/);
  assert.match(job, /contents: write/);
  assert.match(job, /name: persistivo-approved-release/);
  assert.match(job, /bash tools\/release\/publish-github-release\.sh/);
  assert.doesNotMatch(job, /pnpm build|vsce package|\n    if:/);
});

test("GitHub publication checks exact version and bytes without clobbering", async () => {
  const script = await readFile(
    new URL("../tools/release/publish-github-release.sh", import.meta.url),
    "utf8",
  );
  assert.match(script, /sha256sum --check/);
  assert.match(script, /gh release create .*--verify-tag --draft/);
  assert.match(script, /gh release upload/);
  assert.match(script, /cmp "\$dir\/\$asset" "\$tmp\/\$asset"/);
  assert.match(script, /gh release edit .*--draft=false/);
  assert.doesNotMatch(script, /--clobber|git push --force/);
});

test("main version merges trigger publication and registry jobs wait for the tag", async () => {
  const workflow = await readFile(
    new URL("../.github/workflows/publish.yml", import.meta.url),
    "utf8",
  );
  assert.match(workflow, /branches: \[main\]/);
  assert.match(workflow, /PREVIOUS_SHA: /);
  assert.match(workflow, /needs.authorize.outputs.publish == 'true'/);
  assert.equal(
    workflow.match(/needs: \[authorize, artifact, github-release\]/g)?.length,
    2,
  );
});
