// Executed by the real VS Code Extension Host, never by the Node unit tests.
const assert = require("node:assert/strict");
const vscode = require("vscode");
const fs = require("node:fs");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");
const id = "armotusitio.persistivo",
  command = "persistivo.openControlCenter";
const panels = () =>
  vscode.window.tabGroups.all
    .flatMap((g) => g.tabs)
    .filter(
      (t) =>
        t.input instanceof vscode.TabInputWebview &&
        t.input.viewType.endsWith("persistivo.controlCenter"),
    );
const wait = async (fn) => {
  for (let i = 0; i < 100; i++) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw Error("HOST_SMOKE_TIMEOUT");
};
exports.run = async () => {
  const ext = vscode.extensions.getExtension(id);
  assert.ok(ext, "extension loaded");
  if (process.env.PERSISTIVO_EXPECTED_EXTENSION_PATH)
    assert.equal(
      fs.realpathSync(ext.extensionPath),
      fs.realpathSync(process.env.PERSISTIVO_EXPECTED_EXTENSION_PATH),
    );
  if (process.env.PERSISTIVO_EXPECTED_EXTENSION_VERSION)
    assert.equal(
      ext.packageJSON.version,
      process.env.PERSISTIVO_EXPECTED_EXTENSION_VERSION,
    );
  await ext.activate();
  assert.ok((await vscode.commands.getCommands(true)).includes(command));
  await vscode.commands.executeCommand(command);
  await wait(() => panels().length === 1);
  assert.equal(
    vscode.window.tabGroups.activeTabGroup.viewColumn,
    vscode.ViewColumn.One,
  );
  await vscode.commands.executeCommand(command);
  await wait(() => panels().length === 1);
  const old = panels()[0];
  assert.equal(await vscode.window.tabGroups.close(old), true);
  await wait(() => panels().length === 0);
  await vscode.commands.executeCommand(command);
  await wait(() => panels().length === 1);
  assert.notEqual(panels()[0], old);
  await vscode.window.tabGroups.close(panels()[0]);
  await wait(() => panels().length === 0);
  await vscode.commands.executeCommand("workbench.view.explorer");
  await vscode.commands.executeCommand("workbench.view.extension.persistivo");
  await wait(() => panels().length === 1);
  assert.equal(
    vscode.window.tabGroups.activeTabGroup.viewColumn,
    vscode.ViewColumn.One,
  );
  const review = await vscode.commands.executeCommand(
    "persistivo.analyzeSelectedProject",
  );
  assert.equal(review.kind, "offline-project-review");
  assert.equal(review.engine, "sqlite");
  assert.equal(review.version, "3.49.1");
  assert.equal(review.migrations, 2);
  assert.ok(review.findings > 0);
  assert.equal(review.release, "INCONCLUSIVE");
  assert.equal(review.executable, false);
  // Exercise the exact installed adapter bytes with an owned synthetic target.
  const workspace = fs
    .realpathSync(vscode.workspace.workspaceFolders[0].uri.fsPath)
    .replace(/^[a-z]:/, (drive) => drive.toUpperCase());
  // Exercise M2 with the exact installed extension modules, not the checkout.
  const installed = (path) =>
    import(pathToFileURL(join(ext.extensionPath, "dist/packages", path)).href);
  const { analyzeEngineProject } = await installed(
    "adapters/src/engine-project.js",
  );
  const { projectProductResult } = await installed("ui/src/product-result.js");
  const { render } = await installed("ui/src/panel.js");
  const { exportProductResult } = await installed("ui/src/result-export.js");
  const staticReview = await analyzeEngineProject(
    workspace,
    "persistivo-engine.json",
  );
  assert.equal(staticReview.staticGate.verdict, "FAIL");
  assert.equal(staticReview.staticGate.baseline.complete, true);
  assert.equal(staticReview.executable, false);
  assert.deepEqual(
    (await analyzeEngineProject(workspace, "persistivo-engine.json"))
      .staticGate,
    staticReview.staticGate,
  );
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const projection = projectProductResult(
      locale,
      "engineProject",
      staticReview,
    );
    assert.ok(projection.metrics.some(([, value]) => value === "FAIL"));
    assert.doesNotMatch(
      render(locale, { kind: "product", result: projection }, "a".repeat(32)),
      /DROP TABLE items/,
    );
    assert.doesNotMatch(
      exportProductResult(projection, locale, "json").content,
      /DROP TABLE items/,
    );
  }
  // Integrated M2 fixture exercises installed CLI, adapters, source navigation,
  // and localized product projection without connecting to or writing a database.
  let integratedTargets;
  const integrated = await analyzeEngineProject(
    workspace,
    "m2-integrated.json",
    undefined,
    (targets) => {
      integratedTargets = targets;
    },
  );
  assert.equal(integrated.staticGate.verdict, "FAIL");
  assert.equal(
    integrated.staticGate.integrated.ledgerCounts.NOT_LISTED_AS_APPLIED,
    1,
  );
  assert.equal(integrated.staticGate.integrated.comparable, true);
  assert.ok(integrated.staticGate.integrated.changes > 0);
  assert.ok(integrated.staticGate.integrated.catalogUnresolved > 0);
  const { dispatch } = await installed("cli/src/commands.js");
  const { runV1Smoke } = require("./v1-smoke.cjs");
  const v1Qualification = await runV1Smoke({ workspace, installed, dispatch, render, projectProductResult, exportProductResult });
  const gate = await dispatch([
    "engine-static-gate",
    workspace,
    "m2-integrated.json",
  ]);
  assert.equal(gate.code, 1);
  assert.deepEqual(JSON.parse(gate.stdout), integrated.staticGate);
  const { readFindingSource } = await installed(
    "adapters/src/finding-source.js",
  );
  for (const snapshot of integrated.staticGate.integrated.driftSources) {
    const target = integratedTargets[snapshot.sourceIndex];
    assert.equal(target.sha256, snapshot.sha256);
    assert.equal(target.sourceKind, "snapshot");
    assert.equal(
      JSON.parse((await readFindingSource(workspace, target)).text).family,
      "sqlite",
    );
  }
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const projection = projectProductResult(
      locale,
      "engineProject",
      integrated,
    );
    assert.equal(projection.catalogGraphs.length, 2);
    const html = render(
      locale,
      { kind: "product", result: projection },
      "a".repeat(32),
      {
        sources: integratedTargets.map(Boolean),
      },
    );
    assert.match(html, /dependency-arrow-before/);
    assert.match(html, /dependency-arrow-after/);
    assert.doesNotMatch(
      html,
      /m2-before\.json|m2-after\.json|DROP TABLE items/,
    );
    assert.doesNotMatch(
      exportProductResult(projection, locale, "json").content,
      /m2-before\.json|m2-after\.json|DROP TABLE items/,
    );
  }
  const { DatabaseSync } = require("node:sqlite");
  const probe = new DatabaseSync(":memory:");
  const sqliteVersion = probe
    .prepare("SELECT sqlite_version() AS version")
    .get().version;
  probe.close();
  const { relationalSmokePlan } = await import(
    pathToFileURL(join(__dirname, "product-smoke-fixture.mjs")).href
  );
  const { rehearseRelational } = await import(
    pathToFileURL(
      join(
        ext.extensionPath,
        "dist/packages/adapters/src/relational-service.js",
      ),
    ).href
  );
  const {
    readRelationalEvidence,
    relationalHistory,
    formatRelationalEvidence,
  } = await import(
    pathToFileURL(
      join(
        ext.extensionPath,
        "dist/packages/adapters/src/relational-evidence.js",
      ),
    ).href
  );
  const plan = relationalSmokePlan(sqliteVersion),
    file = "installed-rehearsal.json";
  fs.writeFileSync(join(workspace, file), JSON.stringify(plan));
  const source = fs.readFileSync(
    join(workspace, "migrations/002_drop.sql"),
    "utf8",
  );
  const approvals = [];
  const result = await rehearseRelational(
    workspace,
    file,
    undefined,
    async (phase) => {
      assert.match(phase.digest, /^[a-f0-9]{64}$/);
      assert.ok(phase.expiresAt > Date.now());
      approvals.push(phase.phase);
      return true;
    },
  );
  assert.equal(result.result, "PASS");
  assert.equal(result.cleanup, "CLEANED");
  assert.equal(result.backupVerified, true);
  assert.equal(result.journalPersisted, true);
  assert.deepEqual(approvals, ["provision", "execute"]);
  assert.deepEqual(
    result.stages.map((s) => s.stage),
    ["setup", "up", "down", "forward"],
  );
  const evidence = await readRelationalEvidence(workspace, result.runId);
  assert.equal(evidence.evidence.result, "PASS");
  assert.equal(evidence.planBinding.bound,true);
  assert.ok(evidence.sourceTrace.length>=4);
  assert.equal(evidence.rehearsalSnapshots.length,4);
  const { reviewM5RelationalRun } = await installed("adapters/src/m5-evidence-review.js");
  const { formatM5Report, importM5Report, compareM5Reports, evaluateM5Gate } = await installed("core/src/m5-evidence.js");
  const m5=await reviewM5RelationalRun(workspace,result.runId);
  const { reviewM5StaticProject } = await installed("adapters/src/m5-evidence-review.js");
  const { previewM5Archive, storeM5Archive, m5History } = await installed("adapters/src/m5-history.js");
  const { previewM5Export, storeM5Export } = await installed("adapters/src/m5-export.js");
  const marker = "persistivo_secret_canary_05";
  const clipboardBefore = await vscode.env.clipboard.readText();
  fs.mkdirSync(join(workspace,"m5canary"),{recursive:true});
  fs.writeFileSync(join(workspace,"m5canary","001_drop.sql"),"DROP TABLE "+marker+";");
  const canary = await reviewM5StaticProject(workspace,"sqlite",sqliteVersion,"m5canary");
  assert.ok(canary.report.findings.length>0);
  for(const locale of ["en","es-AR","pt-BR"]){
    const projected=projectProductResult(locale,"m5Review",canary);
    for(const format of ["json","markdown","junit"]){
      assert.ok(!exportProductResult(projected,locale,format).content.includes(marker));
      assert.ok(!formatM5Report(canary,format).includes(marker));
    }
  }
  const archivePreview=await previewM5Archive(workspace,canary);
  await assert.rejects(storeM5Archive(workspace,canary,archivePreview.approvalSha256,()=>false));
  assert.equal(fs.existsSync(join(workspace,archivePreview.filename)),false);
  await storeM5Archive(workspace,canary,archivePreview.approvalSha256);
  assert.ok(!fs.readFileSync(join(workspace,archivePreview.filename),"utf8").includes(marker));
  for(const format of ["markdown","junit"]){
    const preview=await previewM5Export(workspace,canary,format);
    await storeM5Export(workspace,canary,format,preview.approvalSha256);
    assert.ok(!fs.readFileSync(join(workspace,preview.filename),"utf8").includes(marker));
  }
  assert.ok(!JSON.stringify(await m5History(workspace)).includes(marker));
  // Review and export are explicit preview operations; they must not write the clipboard.
  assert.equal((await vscode.env.clipboard.readText())===clipboardBefore,true);

  assert.equal(m5.report.engine,"sqlite");
  assert.ok(m5.report.startedAt && m5.report.finishedAt);
  assert.equal(importM5Report(m5).sha256,m5.sha256);
  assert.ok(m5.report.observations.length>0);
  assert.equal(compareM5Reports(m5,m5,m5.sha256).causalAttribution,false);
  assert.equal(evaluateM5Gate(m5,"strict").publicationAuthorized,false);
  for(const locale of ["en","es-AR","pt-BR"]){
    const projection=projectProductResult(locale,"relationalEvidence",m5);
    const html=render(locale,{kind:"product",result:projection},"a".repeat(32));
    assert.match(html,/INCONCLUSIVE/);
    assert.doesNotMatch(html,/CREATE TABLE|INSERT INTO/);
    for(const format of ["json","markdown","junit"]){
      const output=exportProductResult(projection,locale,format).content;
      assert.doesNotMatch(output,/CREATE TABLE|INSERT INTO/);
      assert.doesNotMatch(formatM5Report(m5,format),/CREATE TABLE|INSERT INTO/);
    }
  }

  for (const format of ["json", "markdown", "junit"]) {
    const report = formatRelationalEvidence(evidence, format);
    assert.equal(typeof report, "string");
    assert.ok(!report.includes("CREATE TABLE"));
  }
  assert.ok((await relationalHistory(workspace)).runs.length > 0);
  const denied = await rehearseRelational(
    workspace,
    file,
    undefined,
    async () => false,
  );
  assert.notEqual(denied.result, "PASS");
  const failed = {
    ...plan,
    up: [
      {
        kind: "insert",
        table: "orders",
        columns: ["id", "amount"],
        values: [1, 20],
      },
    ],
    down: [],
    forward: [],
  };
  fs.writeFileSync(join(workspace, file), JSON.stringify(failed));
  const failure = await rehearseRelational(
    workspace,
    file,
    undefined,
    async () => true,
  );
  assert.equal(failure.result, "FAIL");
  assert.equal(failure.cleanup, "CLEANED");
  fs.writeFileSync(join(workspace, file), JSON.stringify(plan));
  const cancellation = new AbortController();
  const cancelled = await rehearseRelational(
    workspace,
    file,
    undefined,
    async (phase) => {
      if (phase.phase === "execute") cancellation.abort();
      return true;
    },
    cancellation.signal,
  );
  assert.notEqual(cancelled.result, "PASS");
  assert.equal(cancelled.cleanup, "CLEANED");
  const cancelledM5=await reviewM5RelationalRun(workspace,cancelled.runId);
  assert.equal(cancelledM5.report.executionStatus,"CANCELLED");
  assert.equal(cancelledM5.report.outcome,"CANCELLED");
  assert.equal(
    fs.readFileSync(join(workspace, "migrations/002_drop.sql"), "utf8"),
    source,
  );
  const commercePlan = {schemaVersion:1,engine:"sqlite",version:sqliteVersion,fixture:{schemaVersion:1,seed:123,rows:8,clock:"2026-01-02T03:04:05.000Z",profile:"commerce"},setup:[],up:[{kind:"create-index",table:"m3_orders",index:"unique_reference",columns:["reference"],unique:true}],down:[],forward:[],beforeChecks:[],afterChecks:[]};
  fs.writeFileSync(join(workspace,file),JSON.stringify(commercePlan));
  const commerce=await rehearseRelational(workspace,file,undefined,async()=>true);
  assert.equal(commerce.result,"PASS");
  const observed=await readRelationalEvidence(workspace,commerce.runId);
  assert.equal(observed.planBinding.bound,true);
  assert.deepEqual(observed.rejectionProbes.map(x=>x.observedCode),["1555","787","1299"]);
  for(const locale of ["en","es-AR","pt-BR"]){
    const projection=projectProductResult(locale,"relationalEvidence",observed);
    assert.ok(projection.tables.some(t=>t.rows.some(r=>r.includes("/up/0"))));
    assert.ok(projection.tables.some(t=>t.rows.some(r=>r.includes("787"))));
    const html=render(locale,{kind:"product",result:projection},"a".repeat(32));
    assert.match(html,/787/);
    assert.doesNotMatch(html,/CREATE INDEX|INSERT INTO|synthetic-1/);
  }
  const cfg = vscode.workspace.getConfiguration("persistivo");
  const original = cfg.inspect("language")?.globalValue;
  try {
    for (const [locale, title] of [
      ["en", "Control Center"],
      ["es-AR", "Centro de control"],
      ["pt-BR", "Central de controle"],
    ]) {
      await cfg.update("language", locale, vscode.ConfigurationTarget.Global);
      await wait(
        () => panels().length === 1 && panels()[0].label.includes(title),
      );
    }
  } finally {
    await cfg.update("language", original, vscode.ConfigurationTarget.Global);
  }
  await vscode.window.tabGroups.close(panels()[0]);
  console.log(
    "PERSISTIVO_HOST_QUALIFICATION " +
      JSON.stringify({
        editor: vscode.version,
        node: process.versions.node,
        sqlite: sqliteVersion,
        runtime: "PASS",
        backupRestore: "PASS",
        downForward: "PASS",
        denial: "PASS",
        failure: "PASS",
        cancellation: "PASS",
        cleanup: "PASS",
        sourcePreserved: true,
        v1: v1Qualification,
      }),
  );
  console.log(
    "PASS real Extension Host: central lifecycle, configured analysis, installed SQLite rehearsal, down/forward, independent backup, failure, denied approval, cancellation, cleanup and locales. Physical pointer and visual acceptance are separate.",
  );
};
