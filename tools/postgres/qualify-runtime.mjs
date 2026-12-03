import { ownershipRecorder } from "../../dist/packages/adapters/src/workspace-owned-recovery.js";
import { withOwnedRun, verifyOwnedRun } from "../../dist/packages/adapters/src/owned-run.js";
// Explicit interactive qualification only. Never used by the extension or offline CI.
import { createInterface } from "node:readline/promises";
import { loadRuntimeConfig } from "../../dist/packages/adapters/src/runtime-preflight.js";
import { withLocalDocker } from "../../dist/packages/adapters/src/docker-local.js";
import { createRuntimeJournal } from "../../dist/packages/adapters/src/runtime-journal-store.js";
import { persistRuntimeEvidence } from "../../dist/packages/adapters/src/runtime-evidence-store.js";
import {
  createTypedExecutionJournal,
  readTypedExecutionJournal,
} from "../../dist/packages/adapters/src/typed-execution-store.js";
import { qualifyRuntime } from "../../dist/packages/adapters/src/runtime-qualification.js";
const [root, file, ...rest] = process.argv.slice(2);
const typed = rest.length === 1 && rest[0] === "--typed-fixture";
if (
  !root ||
  !file ||
  (rest.length && !typed) ||
  !process.stdin.isTTY ||
  !process.stdout.isTTY
) {
  console.error(
    "Usage (interactive Linux only): node tools/postgres/qualify-runtime.mjs ROOT DRAFT [--typed-fixture]",
  );
  process.exitCode = 2;
} else {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const stop = new AbortController();
  const cancel = () => stop.abort();
  rl.on("SIGINT", cancel);
  process.on("SIGINT", cancel);
  try {
    await withOwnedRun(root, async () => {
    const { config, configSha256 } = await loadRuntimeConfig(root, file);
    const journal = await createRuntimeJournal(root);
    const recordOwnership = await ownershipRecorder(root, journal.runId, configSha256);
    console.log(
      JSON.stringify({
        runId: journal.runId,
        journal: "explicit local immutable checkpoints",
      }),
    );
    const report = await withLocalDocker((run) =>
      qualifyRuntime(
        run,
        config,
        configSha256,
        async (review) => {
          console.log(JSON.stringify(review, null, 2));
          const ms = review.expiresAt - Date.now();
          if (ms <= 0 || stop.signal.aborted) return false;
          const signal = AbortSignal.any([
            stop.signal,
            AbortSignal.timeout(ms),
          ]);
          try {
            return (
              (
                await rl.question(
                  "Type the exact review SHA-256 to approve (or Enter to decline): ",
                  { signal },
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
          ownershipCurrent: () => verifyOwnedRun(root),
        },
        undefined,
        journal.append,
        typed
          ? {
              parentRunId: journal.runId,
              open: async (binding) => {
                const child = await createTypedExecutionJournal(root, binding);
                console.log(JSON.stringify({ typedRunId: child.runId }));
                return child;
              },
            }
          : undefined,
        undefined,
        undefined,
        recordOwnership,
      ),
    );
    if (report.journalPersisted) {
      const evidence = await persistRuntimeEvidence(
        root,
        journal.runId,
        report,
      );
      console.log(
        JSON.stringify({
          evidenceSha256: evidence.evidenceSha256,
          chainSha256: evidence.chainSha256,
        }),
      );
    }
    if (report.typedRunId && report.typedResult?.journalPersisted)
      console.log(
        JSON.stringify(
          await readTypedExecutionJournal(root, report.typedRunId),
          null,
          2,
        ),
      );
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.cancelled
      ? 130
      : report.result === "PASS" && report.journalPersisted
        ? 0
        : 4;
    });
  } catch {
    console.error("LOCAL_QUALIFICATION_BLOCKED");
    process.exitCode = 4;
  } finally {
    process.off("SIGINT", cancel);
    rl.close();
  }
}
