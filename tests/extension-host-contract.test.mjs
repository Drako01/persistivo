import assert from "node:assert/strict";
import { test } from "node:test";
import { realpath } from "node:fs/promises";
import { activate } from "../dist/packages/extension/src/host.js";
const root = await realpath("fixtures");
function harness(trusted = true) {
  let message,
    disposed,
    visibility,
    workspaceChange,
    trustChange,
    command,
    created = 0,
    revealed = 0;
  const documents = [],
    shown = [],
    answers = [];
  let prompts = 0;
  const folder = {
    name: "fixtures",
    uri: { scheme: "file", fsPath: root, toString: () => "file:fixtures" },
  };
  const panel = {
    title: "",
    webview: {
      html: "",
      onDidReceiveMessage: (f) => {
        message = f;
        return { dispose() {} };
      },
    },
    reveal() {
      revealed++;
    },
    onDidDispose: (f) => {
      disposed = f;
      return { dispose() {} };
    },
    dispose() {
      disposed?.();
    },
  };
  const vscode = {
    ViewColumn: { One: 1, Beside: 2 },
    env: { language: "en" },
    workspace: {
      isTrusted: trusted,
      workspaceFolders: [folder],
      getConfiguration: () => ({ get: () => "auto" }),
      onDidChangeWorkspaceFolders: (f) => {
        workspaceChange = f;
        return { dispose() {} };
      },
      onDidGrantWorkspaceTrust: (f) => {
        trustChange = f;
        return { dispose() {} };
      },
      onDidChangeConfiguration: () => ({ dispose() {} }),
      openTextDocument: async (options) => {
        documents.push(options);
        return options;
      },
    },
    window: {
      createTreeView: () => ({
        visible: false,
        onDidChangeVisibility: (f) => {
          visibility = f;
          return { dispose() {} };
        },
        dispose() {},
      }),
      createWebviewPanel: () => {
        created++;
        return panel;
      },
      showInputBox: (options) => {
        prompts++;
        return {
          then: (resolve, reject) =>
            Promise.resolve(
              answers.length ? answers.shift() : options.value,
            ).then(resolve, reject),
        };
      },
      showTextDocument: async (doc) => {
        shown.push(doc);
      },
    },
    commands: {
      registerCommand: (id, f) => {
        if (id === "persistivo.openControlCenter") command = f;
        return { dispose() {} };
      },
    },
  };
  activate(vscode, { subscriptions: [] });
  return {
    vscode,
    panel,
    documents,
    shown,
    answers,
    waitPrompt: async () => {
      for (let i = 0; i < 200 && prompts === 0; i++)
        await new Promise((r) => setTimeout(r, 5));
      assert.ok(prompts > 0, "native prompt reached");
    },
    click: () => visibility({ visible: true }),
    command: () => command(),
    change: () => workspaceChange(),
    grant: () => {
      vscode.workspace.isTrusted = true;
      trustChange();
    },
    counts: () => ({ created, revealed }),
    send: (action, extra = {}) =>
      message({
        action,
        nonce: panel.webview.html.match(/nonce:"([a-f0-9]{32})"/)?.[1],
        ...extra,
      }),
  };
}
test("launcher visibility creates one central panel; command reveals it", () => {
  const h = harness();
  h.click();
  h.command();
  assert.deepEqual(h.counts(), { created: 1, revealed: 1 });
});
test("untrusted workspace cannot analyze or preview", async () => {
  const h = harness(false);
  h.click();
  await h.send("configured");
  await h.send("previewJson");
  assert.match(h.panel.webview.html, /Trust this workspace/);
  assert.equal(h.documents.length, 0);
  h.grant();
  assert.match(h.panel.webview.html, /Select a project/);
});
test("configured analysis and explicit untitled evidence preview", async () => {
  const h = harness();
  h.click();
  await h.send("configured");
  assert.match(h.panel.webview.html, /Configuration digest/);
  await h.send("previewJson");
  assert.equal(h.documents.length, 1);
  assert.equal(h.shown.length, 1);
  assert.equal(h.documents[0].language, "json");
  assert.equal(JSON.parse(h.documents[0].content).verdict, "INCONCLUSIVE");
  h.change();
  await h.send("previewJson");
  assert.equal(h.documents.length, 1);
});
test("workspace invalidation discards pending prompt and rejects forged paths", async () => {
  const h = harness();
  h.click();
  let resolve;
  h.answers.push(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const pending = h.send("configured");
  await h.waitPrompt();
  h.change();
  resolve("persistivo.json");
  await pending;
  assert.match(h.panel.webview.html, /Select a project/);
  assert.doesNotMatch(h.panel.webview.html, /Configuration digest/);
  await h.send("configured", { path: "outside" });
  assert.doesNotMatch(h.panel.webview.html, /Configuration digest/);
});

test("PostgreSQL controls refuse untrusted or cancelled host operations and forged payloads", async () => {
  const untrusted = harness(false);
  untrusted.click();
  await untrusted.send("workspacePlan");
  await untrusted.send("sourceCapture");
  assert.equal(untrusted.documents.length, 0);
  const h = harness();
  h.click();
  h.answers.push(undefined);
  await h.send("workspaceRehearse");
  assert.equal(h.documents.length, 0);
  await h.send("workspacePlan", { sql: "DROP DATABASE external" });
  assert.equal(h.documents.length, 0);
});

test("cancelled operation keeps exclusion until pending native prompt settles", async () => {
  const h = harness();
  h.click();
  let resolve;
  h.answers.push(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const pending = h.send("configured");
  await h.waitPrompt();
  await h.send("cancelOperation");
  await h.send("configured");
  assert.match(h.panel.webview.html, /Cancellation requested/);
  h.change();
  await h.send("configured");
  resolve("persistivo.json");
  await pending;
  assert.doesNotMatch(h.panel.webview.html, /Configuration digest/);
  await h.send("configured");
  assert.match(h.panel.webview.html, /Configuration digest/);
});
