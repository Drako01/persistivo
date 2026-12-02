import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  realpath,
  rm,
  writeFile,
  readFile,
  mkdir,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { rootCertificates } from "node:tls";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { activate } from "../dist/packages/extension/src/host.js";
import { writeProductSmokeFixture } from "../tools/vscode/product-smoke-fixture.mjs";
test(
  "Windows URI drive casing does not block configured offline analysis",
  { skip: process.platform !== "win32" },
  async () => {
    const root = await realpath(
      await mkdtemp(join(tmpdir(), "persistivo-drive-case-")),
    );
    try {
      await writeProductSmokeFixture(root);
      const h = host(root.replace(/^[A-Z]:/, (drive) => drive.toLowerCase()));
      const review = await h.execute("persistivo.analyzeSelectedProject");
      assert.equal(review?.kind, "offline-project-review");
      assert.equal(review.engine, "sqlite");
      assert.equal(review.migrations, 2);
      const firstKey = h.panel.webview.html.match(
        /data-result-key="([^"]*)"/,
      )[1];
      assert.match(firstKey, /^[a-f0-9]{64}:engineProject:/);
      const config = join(root, "persistivo-engine.json");
      await writeFile(config, (await readFile(config, "utf8")) + "\n");
      await h.execute("persistivo.analyzeSelectedProject");
      assert.notEqual(
        h.panel.webview.html.match(/data-result-key="([^"]*)"/)[1],
        firstKey,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

function host(root) {
  const commands = new Map(),
    answers = [],
    choices = [],
    docs = [],
    secrets = new Map(),
    pickOptions = [];
  let receive;
  const folder = {
    name: "fixture",
    uri: { scheme: "file", fsPath: root, toString: () => "file:fixture" },
  };
  const disposable = () => ({ dispose() {} });
  const panel = {
    title: "",
    webview: {
      html: "",
      onDidReceiveMessage: (f) => {
        receive = f;
        return disposable();
      },
    },
    reveal() {},
    onDidDispose: disposable,
    dispose() {},
  };
  const vscode = {
    ProgressLocation: { Notification: 15 },
    ViewColumn: { One: 1, Beside: 2 },
    env: { language: "en" },
    workspace: {
      isTrusted: true,
      workspaceFolders: [folder],
      getConfiguration: () => ({ get: () => "en" }),
      onDidChangeWorkspaceFolders: disposable,
      onDidGrantWorkspaceTrust: disposable,
      onDidChangeConfiguration: disposable,
      openTextDocument: async (value) => {
        docs.push(value);
        return value;
      },
    },
    window: {
      createTreeView: () => ({
        visible: false,
        onDidChangeVisibility: disposable,
        dispose() {},
      }),
      createWebviewPanel: () => panel,
      showInputBox: async (options) =>
        answers.length ? answers.shift() : options.value,
      showQuickPick: async (options, settings) => {
        pickOptions.push(settings);
        const chosen = choices.shift();
        return typeof chosen === "number" ? options[chosen] : chosen;
      },
      showInformationMessage: async (_message, _options, yes) => yes,
      showTextDocument: async (value) => value,
      showWarningMessage: async () => undefined,
      withProgress: async (_options, task) =>
        task(
          {},
          {
            isCancellationRequested: false,
            onCancellationRequested: disposable,
          },
        ),
    },
    commands: {
      registerCommand: (id, f) => {
        commands.set(id, f);
        return disposable();
      },
    },
  };
  activate(vscode, {
    subscriptions: [],
    secrets: {
      get: async (key) => secrets.get(key),
      store: async (key, value) => {
        secrets.set(key, value);
      },
      delete: async (key) => {
        secrets.delete(key);
      },
    },
  });
  return {
    panel,
    answers,
    choices,
    docs,
    secrets,
    pickOptions,
    execute: (id) => commands.get(id)(),
    send: (action, extra = {}) =>
      receive({
        action,
        nonce: panel.webview.html.match(/nonce:"([a-f0-9]{32})"/)?.[1],
        ...extra,
      }),
  };
}

test(
  "Windows PostgreSQL source capture reaches DNS review with a lowercase URI drive",
  { skip: process.platform !== "win32" },
  async () => {
    const parent = await realpath(
      await mkdtemp(join(tmpdir(), "persistivo-source-drive-")),
    );
    try {
      const root = join(parent, "workspace"),
        client = join(parent, "psql.exe");
      await mkdir(root);
      await writeProductSmokeFixture(root);
      const ca = rootCertificates[0],
        clientBytes = "synthetic client; never executed";
      const hash = (value) => createHash("sha256").update(value).digest("hex");
      await writeFile(join(root, "root.pem"), ca);
      await writeFile(client, clientBytes);
      await writeFile(
        join(root, "postgres-source.json"),
        JSON.stringify({
          schemaVersion: 1,
          kind: "postgresql-metadata-source",
          host: "db.example.test",
          ip: "10.0.0.20",
          port: 5432,
          database: "sample",
          role: "metadata_reader",
          scope: "public",
          version: "16.16",
          caFile: "root.pem",
          caSha256: hash(ca),
          clientSha256: hash(clientBytes),
        }),
      );
      const h = host(root.replace(/^[A-Z]:/, (drive) => drive.toLowerCase()));
      h.answers.push("postgres-source.json", client, undefined);
      await h.execute("persistivo.capturePostgresSource");
      const reviews = h.docs
        .filter((doc) => doc.language === "json")
        .map((doc) => JSON.parse(doc.content));
      assert.equal(reviews.length, 1);
      assert.equal(reviews[0].phase, "dns");
      assert.match(reviews[0].digest, /^[a-f0-9]{64}$/);
      // Denying this first review prevents DNS, connections and client execution.
      assert.equal(h.secrets.size, 0);
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  },
);
test("host dispatch analyzes the real isolated project and previews only bounded redacted results", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-host-flow-")),
  );
  try {
    await writeProductSmokeFixture(root);
    const h = host(root),
      report = await h.execute("persistivo.analyzeSelectedProject");
    assert.equal(report.migrations, 2);
    assert.equal(report.engine, "sqlite");
    assert.equal(report.executable, false);
    assert.ok(h.panel.webview.html.includes("sqlite 3.49.1"));
    assert.ok(h.panel.webview.html.includes("Critical risks"));
    h.choices.push("json");
    await h.send("exportProduct");
    const doc = JSON.parse(h.docs.at(-1).content);
    assert.equal(doc.kind, "product-display-summary");
    assert.equal(doc.release, "INCONCLUSIVE");
    assert.ok(!h.docs.at(-1).content.includes("DROP TABLE"));
    assert.equal(h.pickOptions.at(-1).ignoreFocusOut, true);
    h.choices.push(undefined);
    await h.send("exportProduct");
    assert.ok(h.panel.webview.html.includes("Critical risks"));
    assert.ok(h.panel.webview.html.includes('data-action="exportProduct"'));
    const profile = {
      schemaVersion: 1,
      kind: "postgresql-metadata-source",
      host: "localhost",
      ip: "127.0.0.1",
      port: 5432,
      database: "sample",
      role: "metadata_reader",
      scope: "public",
      version: "16.16",
      caFile: "root.pem",
      caSha256: "a".repeat(64),
      clientSha256: "b".repeat(64),
    };
    await writeFile(
      join(root, "postgres-source.json"),
      JSON.stringify(profile),
    );
    h.answers.push("postgres-source.json", "CANARY_PASSWORD");
    h.choices.push(0);
    await h.send("manageCredential");
    assert.deepEqual([...h.secrets.values()], ["CANARY_PASSWORD"]);
    assert.ok(!h.panel.webview.html.includes("CANARY_PASSWORD"));
    h.answers.push("postgres-source.json");
    h.choices.push(1);
    await h.send("manageCredential");
    assert.equal(h.secrets.size, 0);
    assert.ok(
      !String(await readFile(join(root, "postgres-source.json"))).includes(
        "CANARY_PASSWORD",
      ),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
