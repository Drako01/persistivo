import test from "node:test";
import assert from "node:assert/strict";
import { commandFailure } from "../dist/packages/core/src/operation-failure.js";
test("bounded command failures retain fixed codes without native text", () => {
  assert.equal(commandFailure({ code: "ABORT_ERR" }, "secret"), "CANCELLED");
  assert.equal(commandFailure({ code: 1 }, "secret", true), "CANCELLED");
  assert.equal(
    commandFailure({ code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" }, ""),
    "OUTPUT_LIMIT",
  );
  assert.equal(
    commandFailure({ killed: true, signal: "SIGKILL" }, ""),
    "TIMEOUT",
  );
  assert.equal(
    commandFailure({ code: 1 }, "ERROR 2013: Lost connection"),
    "DISCONNECTED",
  );
  assert.equal(commandFailure({ code: "EPIPE" }, ""), "TRANSPORT");
  assert.equal(commandFailure({ code: 1 }, "SECRET_VALUE"), "UNKNOWN");
});
