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
