import assert from "node:assert/strict";
import test from "node:test";
import {
  sourceReadOnly,
  ownedDisposable,
  readSource,
  useOwned,
} from "../dist/packages/adapters/src/runtime-authority.js";

test("source and owned capabilities cannot be interchanged or deserialized", async () => {
  const binding = "a".repeat(64);
  let current = true;
  const guard = async () => {
    if (!current) throw Error("STALE");
  };
  const source = await sourceReadOnly(binding, guard);
  const owned = await ownedDisposable(binding, guard);
  let calls = 0;
  const action = async () => ++calls;
  assert.equal(await readSource(source, binding, action), 1);
  assert.equal(await useOwned(owned, binding, action), 2);
  await assert.rejects(
    readSource(owned, binding, action),
    /AUTHORITY_MISMATCH/,
  );
  await assert.rejects(useOwned(source, binding, action), /AUTHORITY_MISMATCH/);
  await assert.rejects(
    useOwned(JSON.parse(JSON.stringify(owned)), binding, action),
    /AUTHORITY_MISMATCH/,
  );
  await assert.rejects(
    useOwned(owned, "b".repeat(64), action),
    /AUTHORITY_MISMATCH/,
  );
  current = false;
  await assert.rejects(useOwned(owned, binding, action), /STALE/);
  await assert.rejects(readSource(source, binding, action), /STALE/);
  assert.equal(calls, 2);
});
