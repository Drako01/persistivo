import test from "node:test";
import assert from "node:assert/strict";
import { abortableDockerCommand } from "../dist/packages/adapters/src/abortable-docker.js";

test("runtime command cancellation aborts only its own in-flight transport", async () => {
  let cancelled = false,
    signal;
  const run = async (args, timeout, input, own) => {
    signal = own;
    await new Promise((resolve) =>
      own.addEventListener("abort", resolve, { once: true }),
    );
    return "late-result";
  };
  const pending = abortableDockerCommand(
    run,
    ["container", "inspect", "synthetic"],
    5000,
    () => cancelled,
  );
  cancelled = true;
  await assert.rejects(pending, /OPERATION_CANCELLED/);
  assert.equal(signal.aborted, true);
  await assert.rejects(
    abortableDockerCommand(
      () => {
        throw Error("must not run");
      },
      [],
      5000,
      () => true,
    ),
    /OPERATION_CANCELLED/,
  );
});
