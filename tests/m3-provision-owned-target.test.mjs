import test from "node:test";
import assert from "node:assert/strict";
import { provisionOwnedTarget } from "../dist/packages/adapters/src/provision-owned-target.js";

for (const failure of [
  "intent",
  "current",
  "create",
  "verify",
  "receipt",
  null,
]) {
  test(
    "provisioning preserves intent ordering and never retries: " + failure,
    async () => {
      const seen = [];
      const step = async (name) => {
        seen.push(name);
        if (name === failure) throw Error(name);
      };
      const id = "a".repeat(64),
        imageId = "sha256:" + "b".repeat(64),
        nonce = "c".repeat(64);
      const work = provisionOwnedTarget({
        imageId,
        nonce,
        intent: () => step("intent"),
        current: () => step("current"),
        create: async () => {
          await step("create");
          return id;
        },
        observed: (target) => {
          assert.deepEqual(target, { id, imageId, nonce });
          seen.push("observed");
        },
        verify: () => step("verify"),
        receipt: () => step("receipt"),
      });
      const all = [
        "intent",
        "current",
        "create",
        "observed",
        "verify",
        "receipt",
      ];
      if (failure) {
        await assert.rejects(work, new RegExp(failure));
        assert.deepEqual(seen, all.slice(0, all.indexOf(failure) + 1));
      } else {
        assert.deepEqual(await work, { id, imageId, nonce });
        assert.deepEqual(seen, all);
      }
    },
  );
}
test("invalid create reply cannot become an owned identity", async () => {
  await assert.rejects(
    provisionOwnedTarget({
      imageId: "sha256:" + "b".repeat(64),
      nonce: "c".repeat(64),
      intent: async () => {},
      current: async () => {},
      create: async () => "ambiguous\noutput",
      observed: () => assert.fail("invalid identity"),
      verify: async () => assert.fail(),
      receipt: async () => assert.fail(),
    }),
  );
});
