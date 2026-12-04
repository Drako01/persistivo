import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  realpath,
  mkdir,
  writeFile,
  readdir,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { m5Command } from "../dist/packages/extension/src/m5-command.js";
import { relationalFailure } from "../dist/packages/core/src/relational-failure.js";
import { relationalFailureMessage } from "../dist/packages/ui/src/relational-failure.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";
import { render } from "../dist/packages/ui/src/panel.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { readM5Selection } from "../dist/packages/adapters/src/m5-selection.js";
import {
  previewM5Archive,
  storeM5Archive,
} from "../dist/packages/adapters/src/m5-history.js";

const mock = (choices, answers) => {
  const docs = [],
    published = [];
  const vscode = {
    ViewColumn: { Beside: 2 },
    workspace: {
      isTrusted: true,
      openTextDocument: async (doc) => {
        docs.push(doc);
        return doc;
      },
    },
    window: {
      showQuickPick: async (options) => {
        const i = choices.shift();
        return typeof i === "number" ? options[i] : i;
      },
      showInputBox: async (options) => {
        const a = answers.shift();
        return typeof a === "function" ? a(options) : a;
      },
      showTextDocument: async (doc) => doc,
    },
  };
  return {
    vscode,
    docs,
    published,
    publish: (v, t) => published.push({ v, t }),
  };
};
test("M5 UI preserves reviewed evidence on cancelled export, exposes verified source slots, rejects stale approvals", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-m5-ui-")),
  );
  try {
    await mkdir(join(root, "migrations"));
    const sql = join(root, "migrations", "001_drop.sql");
    await writeFile(sql, "DROP TABLE secret_canary_05;");
    const selection = {
      schemaVersion: 1,
      kind: "static",
      engine: "sqlite",
      version: "3.49.1",
      directory: "migrations",
    };
    await writeFile(join(root, "selection.json"), JSON.stringify(selection));
    for (const locale of ["en", "es-AR", "pt-BR"]) {
      const h = mock([0, 0, 1], ["selection.json", undefined]);
      await m5Command(h.vscode, locale, root, () => true, h.publish);
      assert.equal(h.published.length, 1);
      assert.equal(h.published[0].t[0].relativePath, "migrations/001_drop.sql");
      const projection = projectProductResult(
        locale,
        "m5Review",
        h.published[0].v,
      );
      assert.ok(projection.tables.some((t) => t.sourceLinked));
      const html = render(
        locale,
        { kind: "product", result: projection },
        "a".repeat(32),
      );
      assert.doesNotMatch(html, /secret_canary_05|DROP TABLE/);
      assert.doesNotMatch(
        JSON.stringify(h.docs),
        /secret_canary_05|DROP TABLE/,
      );
    }
    assert.ok(!(await readdir(root)).some((n) => n.startsWith("m5-report-")));
    const baseline = await readM5Selection(root, "selection.json"),
      p = await previewM5Archive(root, baseline);
    await storeM5Archive(root, baseline, p.approvalSha256);
    await writeFile(sql, "CREATE TABLE secret_canary_05 (id INTEGER);");
    const h = mock([2, 0], ["selection.json", "", (o) => o.value]);
    await m5Command(h.vscode, "en", root, () => true, h.publish);
    assert.equal(
      h.published.at(-1).v.baselineProvenance,
      "archived-unverified",
    );
    assert.equal(h.published.at(-1).v.publicationAuthorized, false);
    const stale = mock([0, 0, 1], ["selection.json", async () => undefined]);
    await m5Command(stale.vscode, "en", root, () => true, stale.publish);
    assert.equal(stale.published.length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("M5 diagnostics and CLI errors never echo hostile paths or credential canaries", async () => {
  const raw = "postgres://user:secret_canary@db.example/private";
  assert.equal(relationalFailure(new Error(raw)), "BLOCKED");
  assert.equal(relationalFailure(new Error("M5_BASELINE_CHANGED")), "STALE");
  for (const locale of ["en", "es-AR", "pt-BR"])
    assert.doesNotMatch(
      relationalFailureMessage(locale, relationalFailure(new Error(raw))),
      /secret_canary|db\.example/,
    );
  const r = await dispatch([
    "m5-compare-archive",
    raw,
    "selection.json",
    "a".repeat(64),
  ]);
  assert.equal(r.code, 4);
  assert.equal(r.stdout, "");
  assert.doesNotMatch(r.stderr, /secret_canary|db\.example/);
});
