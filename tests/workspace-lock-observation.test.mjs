import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseWorkspaceLocks,
  workspaceLockQuery,
} from "../dist/packages/adapters/src/workspace-lock-observation.js";
test("aggregate owned-role lock observation is bounded and redacted", () => {
  assert.deepEqual(parseWorkspaceLocks("10|2"), { total: 10, waiting: 2 });
  assert.match(workspaceLockQuery, /persistivo_workspace/);
  for (const x of ["2|3", "-1|0", "1|0|secret", "1000000|1", "NaN|0"])
    assert.throws(() => parseWorkspaceLocks(x));
});
