import { createInterface } from "node:readline/promises";
import { recoverOwnedWorkspace } from "../../dist/packages/adapters/src/workspace-owned-recovery.js";
const [root, draft, runId, side, ...rest] = process.argv.slice(2);
if (
  !root ||
  !draft ||
  !runId ||
  !["runtime", "origin", "destination"].includes(side) ||
  rest.length ||
  !process.stdin.isTTY ||
  !process.stdout.isTTY
) {
  console.error(
    "Usage: node tools/postgres/recover-workspace.mjs ROOT DRAFT PARENT_RUN_ID runtime|origin|destination",
  );
  process.exitCode = 2;
} else {
  const rl = createInterface({ input: process.stdin, output: process.stdout }),
    stop = new AbortController(),
    cancel = () => stop.abort();
  rl.on("SIGINT", cancel);
  process.on("SIGINT", cancel);
  try {
    const result = await recoverOwnedWorkspace({
      root,
      draft,
      runId,
      side,
      current: () => !stop.signal.aborted,
      cancelled: () => stop.signal.aborted,
      approve: async (r) => {
        console.log(JSON.stringify(r, null, 2));
        const ms = r.expiresAt - Date.now();
        if (ms < 1) return false;
        try {
          return (
            (
              await rl.question(
                "Type the exact SHA-256 to authorize cleanup: ",
                {
                  signal: AbortSignal.any([
                    stop.signal,
                    AbortSignal.timeout(ms),
                  ]),
                },
              )
            ).trim() === r.digest
          );
        } catch {
          return false;
        }
      },
    });
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = 0;
  } catch {
    console.error("OWNED_WORKSPACE_CLEANUP_BLOCKED");
    process.exitCode = 4;
  } finally {
    process.off("SIGINT", cancel);
    rl.close();
  }
}
