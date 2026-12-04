import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("Quality runs on PRs only and retains all required jobs", () => {
  const workflow = readFileSync(".github/workflows/quality.yml", "utf8");
  const trigger = workflow.split(/\r?\nconcurrency:/)[0];
  assert.match(trigger, /\n  pull_request:\r?\n    branches: \[main\]/);
  assert.doesNotMatch(trigger, /\n  (?:push|workflow_dispatch|workflow_run):/);
  assert.match(workflow, /os: \[ubuntu-latest, windows-latest, macos-latest\]/);
  assert.match(workflow, /name: Installed VSIX E2E/);
  assert.match(workflow, /needs: offline-core/);
  assert.match(workflow, /name: persistivo-verified-vsix/);
});

test("publication downloads the qualified PR artifact without running Quality again", () => {
  const workflow = readFileSync(".github/workflows/publish.yml", "utf8");
  assert.match(workflow, /\n  push:\r?\n    branches: \[main\]/);
  assert.match(workflow, /name: persistivo-verified-vsix/);
  assert.match(
    workflow,
    /run-id: \$\{\{ needs\.authorize\.outputs\.run_id \}\}/,
  );
  assert.doesNotMatch(
    workflow,
    /pnpm (?:test(?::\S+)?|package:candidate|format:check)\b/,
  );
});
