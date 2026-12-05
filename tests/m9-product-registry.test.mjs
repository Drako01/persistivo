import test from "node:test";
import assert from "node:assert/strict";
import {
  productEngineFamilies,
  describeProductEngine,
} from "../dist/packages/core/src/product-engine-registry.js";
import { engineFamilies } from "../dist/packages/core/src/engine-registry.js";
import { dispatch } from "../dist/packages/cli/src/commands.js";
test("six product engine profiles retain the original relational dispatch boundary", async () => {
  assert.equal(productEngineFamilies().length, 6);
  assert.equal(engineFamilies().length, 4);
  const mongo = describeProductEngine("mongodb", "8.0.1");
  assert.equal(mongo.capabilities.sqlInspection.support, "unsupported");
  assert.equal(mongo.capabilities.transactionalDml.support, "partial");
  assert.equal(mongo.capabilities.execution.support, "partial");
  assert.equal(
    describeProductEngine("sqlserver", "16.0.1000.6").capabilities.metadataOnly
      .support,
    "unknown",
  );
  assert.throws(() => describeProductEngine("mongodb", "latest"));
  assert.equal(
    JSON.parse(
      (await dispatch(["engine-capabilities", "sqlserver", "16.0.1000.6"]))
        .stdout,
    ).family,
    "sqlserver",
  );
});
