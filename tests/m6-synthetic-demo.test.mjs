import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  realpath,
  readFile,
  rm,
  mkdir,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { dispatch } from "../dist/packages/cli/src/commands.js";
import { buildWorkspacePlan } from "../dist/packages/adapters/src/workspace-plan.js";
import { inspectRelationalPlan } from "../dist/packages/adapters/src/relational-service.js";
import { inspectMongoFixturePlan } from "../dist/packages/adapters/src/m9-mongo-plan.js";
import { inspectSqlServerFixturePlan } from "../dist/packages/adapters/src/m9-sqlserver-plan.js";
import { projectProductResult } from "../dist/packages/ui/src/product-result.js";

test("six synthetic demo projects are reviewed, published create-only and accepted by existing planners", async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "persistivo-demo-")),
  );
  try {
    for (const [engine, version] of [
      ["postgresql", "16.16"],
      ["mysql", "8.4.4"],
      ["mariadb", "11.4.5"],
      ["sqlite", "3.49.1"],
      ["mongodb", "8.0.0"],
      ["sqlserver", "16.0.1000.6"],
    ]) {
      for (const variant of ["safe", "regressed"]) {
        const args = [root, engine, version, variant];
        const preview = await dispatch(["demo-preview", ...args]);
        assert.equal(preview.code, 3);
        const review = JSON.parse(preview.stdout);
        const folder = join(root, review.directory);
        await assert.rejects(readFile(join(folder, "demo-receipt.json")));
        assert.equal(
          (await dispatch(["demo-publish", ...args, "a".repeat(64)])).code,
          4,
        );
        const request = ["demo-publish", ...args, review.approvalSha256];
        const result = await dispatch(request);
        assert.equal(result.code, 0, result.stderr);
        const receipt = JSON.parse(result.stdout);
        assert.equal(receipt.executable, false);
        assert.deepEqual(receipt.files, review.files);
        const verify = await dispatch(["demo-verify", ...args]);
        assert.equal(verify.code, 3, verify.stderr);
        assert.equal(JSON.parse(verify.stdout).verified, true);
        const fixture = join(folder, receipt.files[0].path);
        const original = await readFile(fixture);
        await writeFile(fixture, Buffer.concat([original, Buffer.from("\n")]));
        assert.equal((await dispatch(["demo-verify", ...args])).code, 4);
        await writeFile(fixture, original);
        const inspect =
          engine === "postgresql"
            ? () => buildWorkspacePlan(folder, "persistivo.json")
            : engine === "mongodb"
              ? () => inspectMongoFixturePlan(folder, "mongo-plan.json")
              : engine === "sqlserver"
                ? () =>
                    inspectSqlServerFixturePlan(folder, "sqlserver-plan.json")
                : () => inspectRelationalPlan(folder, "relational.json");
        assert.ok(await inspect());
        const selected = JSON.parse(
          (await dispatch(["project-selected", folder])).stdout,
        );
        assert.equal(selected.status, "configured");
        assert.equal(selected.engine, engine);
        const selectedReview = await dispatch([
          "project-selected-review",
          folder,
          selected.sha256,
        ]);
        assert.equal(selectedReview.code, 3, selectedReview.stderr);
        const selectedReport = JSON.parse(selectedReview.stdout);
        assert.equal(selectedReport.executable, false);
        assert.equal(selectedReport.engine, engine);
        if (engine === "postgresql")
          assert.equal(selectedReport.action, "workspacePlan");
        assert.equal((await dispatch(request)).code, 4);
        assert.deepEqual(
          JSON.parse(await readFile(join(folder, "demo-receipt.json"), "utf8")),
          receipt,
        );
        for (const locale of ["en", "es-AR", "pt-BR"])
          assert.ok(
            projectProductResult(locale, "onboarding", receipt).tables.length,
          );
      }
    }
    const another = join(root, "another");
    await mkdir(another);
    const response = await dispatch([
      "demo-preview",
      root,
      "sqlite",
      "3.49.1",
      "safe",
    ]);
    assert.equal(
      (
        await dispatch([
          "demo-publish",
          another,
          "sqlite",
          "3.49.1",
          "safe",
          JSON.parse(response.stdout).approvalSha256,
        ])
      ).code,
      4,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
