import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  readOwnedArchive,
  writeOwnedArchive,
} from "../dist/packages/adapters/src/m9-native-archive.js";

test("native archive transport bounds chunks and verifies bytes before and after transfer", async () => {
  const id = "a".repeat(64);
  const bytes = Buffer.alloc(100000, 17);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const path = "/tmp/persistivo-fixture.archive";
  let stored = Buffer.alloc(0);
  const transport = async (args, _timeout, input) => {
    assert.deepEqual(args.slice(0, 6), [
      "container",
      "exec",
      "-i",
      id,
      "/bin/sh",
      "-ec",
    ]);
    const cmd = args[6];
    if (cmd.includes("stat -c"))
      return (
        stored.length +
        "\n" +
        createHash("sha256").update(stored).digest("hex") +
        "  " +
        path +
        "\n"
      );
    if (cmd.includes(": >")) {
      assert.equal(stored.length, 0);
      return "";
    }
    if (cmd.includes("base64 -d >>")) {
      assert.ok(input.length < 70000);
      stored = Buffer.concat([stored, Buffer.from(input, "base64")]);
      return "";
    }
    const match = /skip=(\d+)/.exec(cmd);
    assert.ok(match);
    const offset = Number(match[1]) * 48 * 1024;
    return stored.subarray(offset, offset + 48 * 1024).toString("base64");
  };
  await assert.rejects(
    () =>
      writeOwnedArchive(transport, id, "mongodb", {
        bytes,
        sha256: "0".repeat(64),
      }),
    /CHANGED/,
  );
  await writeOwnedArchive(transport, id, "mongodb", { bytes, sha256 });
  assert.deepEqual(await readOwnedArchive(transport, id, "mongodb"), {
    bytes,
    sha256,
  });
  await assert.rejects(
    () =>
      readOwnedArchive(
        async (args, ...rest) => {
          const result = await transport(args, ...rest);
          return args[6].includes("skip=") ? result + "!" : result;
        },
        id,
        "mongodb",
      ),
    /TRANSPORT/,
  );
});
