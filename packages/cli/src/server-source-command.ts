import { relationalFailure } from "../../core/src/relational-failure.js";
import { createInterface } from "node:readline/promises";
import { captureServerSource } from "../../adapters/src/server-source.js";
import { Writable } from "node:stream";
export async function interactiveServerSource(args: readonly string[]) {
  const [command, root, profileFile, client] = args;
  if (
    (command !== "relational-source" && command !== "m9-source") ||
    args.length !== 4 ||
    !root ||
    !profileFile ||
    !client ||
    !process.stdin.isTTY ||
    !process.stderr.isTTY
  ) {
    process.stderr.write("INTERACTIVE_APPROVAL_REQUIRED\n");
    return 4;
  }
  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, callback) {
      if (!muted) process.stderr.write(chunk);
      callback();
    },
  });
  const input = createInterface({
      input: process.stdin,
      output,
      terminal: true,
    }),
    controller = new AbortController();
  const abort = () => controller.abort();
  process.once("SIGINT", abort);
  input.on("SIGINT", abort);
  try {
    const capture =
      command === "m9-source"
        ? (await import("../../adapters/src/m9-source.js")).captureM9Source
        : captureServerSource;
    const report = await capture({
      root,
      profileFile,
      client,
      current: () => !controller.signal.aborted,
      signal: controller.signal,
      approve: async (review) => {
        process.stderr.write(JSON.stringify(review, null, 2) + "\n");
        return (
          (await input.question("Approve exact SHA-256: ", {
            signal: controller.signal,
          })) === review.digest
        );
      },
      password: async () => {
        process.stderr.write("Metadata-only password (hidden): ");
        muted = true;
        try {
          return await input.question("", { signal: controller.signal });
        } finally {
          muted = false;
          process.stderr.write("\n");
        }
      },
    });
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    return 3;
  } catch (error) {
    process.stderr.write(
      "SERVER_METADATA_BLOCKED: " + relationalFailure(error) + "\n",
    );
    return 4;
  } finally {
    process.removeListener("SIGINT", abort);
    input.close();
    output.end();
  }
}
