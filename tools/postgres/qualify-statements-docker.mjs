import { ownershipRecorder } from "../../dist/packages/adapters/src/workspace-owned-recovery.js";
import { withOwnedRun, verifyOwnedRun } from "../../dist/packages/adapters/src/owned-run.js";
// Explicit Linux operator qualification; no downloaded images, source or imported SQL.
import { createInterface } from "node:readline/promises";
import { loadRuntimeConfig } from "../../dist/packages/adapters/src/runtime-preflight.js";
import { withLocalDocker } from "../../dist/packages/adapters/src/docker-local.js";
import { createRuntimeJournal } from "../../dist/packages/adapters/src/runtime-journal-store.js";
import { persistRuntimeEvidence } from "../../dist/packages/adapters/src/runtime-evidence-store.js";
import {
  createBoundStatementJournal,
  readBoundStatementJournal,
} from "../../dist/packages/adapters/src/statement-binding.js";
import { qualifyRuntime } from "../../dist/packages/adapters/src/runtime-qualification.js";
const [root, file, ...rest] = process.argv.slice(2);
if (
  !root ||
  !file ||
  rest.length ||
  !process.stdin.isTTY ||
  !process.stdout.isTTY
) {
  console.error(
    "Usage (interactive Linux only): node tools/postgres/qualify-statements-docker.mjs ROOT DRAFT",
  );
  process.exitCode = 2;
} else {
  const rl = createInterface({ input: process.stdin, output: process.stdout }),
    stop = new AbortController(),
    cancel = () => stop.abort();
  rl.on("SIGINT", cancel);
  process.on("SIGINT", cancel);
  try {
    await withOwnedRun(root, async () => {
    const { config, configSha256 } = await loadRuntimeConfig(root, file),
      journal = await createRuntimeJournal(root);
    const recordOwnership = await ownershipRecorder(root, journal.runId, configSha256);
    console.log(
      JSON.stringify({
        runId: journal.runId,
        scope: "fixed statement fixture, exact owned container",
      }),
    );
    const report = await withLocalDocker((run, session) =>
      qualifyRuntime(
        run,
        config,
        configSha256,
        async (review) => {
          console.log(JSON.stringify(review, null, 2));
          const ms = review.expiresAt - Date.now();
          if (ms <= 0 || stop.signal.aborted) return false;
          try {
            return (
              (
                await rl.question(
                  "Type the exact review SHA-256 to approve: ",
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
          ownershipCurrent: () => verifyOwnedRun(root),
        },
        undefined,
        journal.append,
        undefined,
        {
          parentRunId: journal.runId,
          session,
          open: async (b) => {
            const j = await createBoundStatementJournal(root, b);
            console.log(JSON.stringify({ statementRunId: j.runId }));
            return j;
          },
        },
        undefined,
        recordOwnership,
      ),
    );
    if (report.journalPersisted)
      await persistRuntimeEvidence(root, journal.runId, report);
    const review =
      report.statementRunId && report.statementResult?.journalPersisted
        ? await readBoundStatementJournal(root, report.statementRunId)
        : null;
    console.log(JSON.stringify({ report, review }, null, 2));
    process.exitCode = stop.signal.aborted
      ? 130
      : report.result === "PASS" && review?.claimsConsistent
        ? 0
        : 4;
    });
  } catch {
    console.error("STATEMENT_DOCKER_QUALIFICATION_BLOCKED");
    process.exitCode = 4;
  } finally {
    process.off("SIGINT", cancel);
    rl.close();
  }
}
