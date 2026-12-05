import test from "node:test";
import assert from "node:assert/strict";
import { chooseOnboardingWorkflow } from "../dist/packages/extension/src/onboarding.js";

test("onboarding routes all framework paths in each locale and respects cancellation", async () => {
  for (const locale of ["en", "es-AR", "pt-BR"]) {
    const values = [
      "database",
      "frameworkDiscover",
      "liquibaseTextManifest",
      "frameworkPhases",
      "engineFrameworkSetup",
      "configureSource",
      "manageCredential",
      "engineCapabilities",
      "demo",
    ];
    for (let index = 0; index < values.length; index++) {
      const vscode = {
        window: {
          showQuickPick: async (choices, options) => {
            assert.equal(choices.length, values.length);
            assert.ok(options.placeHolder);
            return choices[index];
          },
        },
      };
      assert.equal(
        await chooseOnboardingWorkflow(vscode, locale, () => true),
        values[index],
      );
    }
    let invoked = false;
    assert.equal(
      await chooseOnboardingWorkflow(
        {
          window: {
            showQuickPick: async () => {
              invoked = true;
            },
          },
        },
        locale,
        () => false,
      ),
      undefined,
    );
    assert.equal(invoked, false);
  }
});


test("M9 onboarding publishes reviewed synthetic variants and rejects replaced roots", async () => {
  const { onboardM9 } = await import(
    "../dist/packages/extension/src/onboarding.js"
  );
  const { mkdtemp, realpath, mkdir, rename, readFile, rm } = await import(
    "node:fs/promises"
  );
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const parent = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-onboard-")),
  );
  try {
    for (const [engine, variant] of [
      ["sqlserver", "regressed"],
      ["mongodb", "same-total"],
    ]) {
      const root = join(parent, engine);
      await mkdir(root);
      const host = (replace) => ({
        ViewColumn: { Beside: 2 },
        workspace: { openTextDocument: async (doc) => doc },
        window: {
          showInputBox: async ({ value }) => value,
          showQuickPick: async (choices) =>
            choices.find((item) => item.value === variant) ?? choices[0],
          showTextDocument: async () => {},
          showInformationMessage: async (_message, _options, approve) => {
            if (replace) {
              await rename(root, root + "-original");
              await mkdir(root);
            }
            return approve;
          },
        },
      });
      const file =
        engine === "mongodb" ? "mongo-plan.json" : "sqlserver-plan.json";
      await assert.rejects(
        onboardM9(host(true), "en", root, () => true, engine),
        /JOURNAL_ROOT_CHANGED/,
      );
      await assert.rejects(readFile(join(root, file)), { code: "ENOENT" });
      await onboardM9(host(false), "en", root, () => true, engine);
      const saved = JSON.parse(await readFile(join(root, file), "utf8"));
      assert.equal(saved.variant, variant);
      await assert.rejects(
        onboardM9(host(false), "en", root, () => true, engine),
      );
      assert.deepEqual(
        JSON.parse(await readFile(join(root, file), "utf8")),
        saved,
      );
    }
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
