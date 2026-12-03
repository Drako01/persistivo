// Explicit interactive Linux-only qualification of fixed synthetic programs.
// Never reads workspace migration SQL and never downloads images.
import { createInterface } from "node:readline/promises";
import { loadRuntimeConfig } from "../../dist/packages/adapters/src/runtime-preflight.js";
import { withLocalDocker } from "../../dist/packages/adapters/src/docker-local.js";
import { qualifyDockerSuite } from "../../dist/packages/adapters/src/qualification-suite.js";
const [root, file, ...rest] = process.argv.slice(2);
if (
  !root ||
  !file ||
  rest.length ||
  !process.stdin.isTTY ||
  !process.stdout.isTTY
) {
  console.error(
    "Usage (interactive only): node tools/postgres/qualify-suite.mjs ROOT DRAFT",
  );
  process.exitCode = 2;
} else {
  const rl = createInterface({ input: process.stdin, output: process.stdout }),
    stop = new AbortController(),
    cancel = () => stop.abort();
  rl.on("SIGINT", cancel);
  process.on("SIGINT", cancel);
  try {
    const { config, configSha256 } = await loadRuntimeConfig(root, file);
    const result = await withLocalDocker((run) =>
      qualifyDockerSuite(
        root,
        config,
        configSha256,
        run,
        async (review) => {
          console.log(JSON.stringify(review, null, 2));
          const ms = review.expiresAt - Date.now();
          if (ms <= 0 || stop.signal.aborted) return false;
          try {
            return (
              (
                await rl.question(
                  "Type this exact review SHA-256 to approve: ",
                  {
                    signal: AbortSignal.any([
                      stop.signal,
                      AbortSignal.timeout(ms),
                    ]),
                  },
                )
              ).trim() === review.digest
            );
          } catch {
            return false;
          }
        },
        {
          current: async () => {
            try {
              return (
                (await loadRuntimeConfig(root, file)).configSha256 ===
                configSha256
              );
            } catch {
              return false;
            }
          },
          cancelled: () => stop.signal.aborted,
        },
      ),
    );
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = stop.signal.aborted
      ? 130
      : result.result === "PASS"
        ? 0
        : 4;
  } catch {
    console.error("DOCKER_SUITE_BLOCKED");
    process.exitCode = 4;
  } finally {
    process.off("SIGINT", cancel);
    rl.close();
  }
}
