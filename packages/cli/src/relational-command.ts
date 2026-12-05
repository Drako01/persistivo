import { relationalFailure } from "../../core/src/relational-failure.js";
import { createInterface } from "node:readline/promises";
import { rehearseRelational } from "../../adapters/src/relational-service.js";
export async function interactiveRelational(args: readonly string[]) {
  const piped = args.at(-1) === "--approval-stdin";
  const positional = piped ? args.slice(0, -1) : args;
  const [command, root, file, digest, selection] = positional;
  const cleanupWorkspace = command === "workspace-cleanup";
  const cleanupM9 = command === "m9-cleanup";
  const mongo =
    command === "mongodb-rehearse" ||
    command === "mongodb-rehearse-independent";
  const sqlServer =
    command === "sqlserver-rehearse" ||
    command === "sqlserver-rehearse-independent";
  const independent = command?.endsWith("-independent");
  const postgres =
    command === "workspace-rehearse" ||
    command === "workspace-rehearse-independent";
  if (
    (!postgres &&
      !cleanupWorkspace &&
      !cleanupM9 &&
      !mongo &&
      !sqlServer &&
      command !== "relational-rehearse" &&
      command !== "relational-cleanup") ||
    ((postgres || mongo || sqlServer) && !digest) ||
    (cleanupM9 &&
      (!digest ||
        !selection ||
        !["mongodb", "sqlserver"].includes(digest) ||
        positional.length !== 5)) ||
    (cleanupWorkspace &&
      (!digest ||
        !selection ||
        !["runtime", "origin", "destination"].includes(selection) ||
        positional.length !== 5)) ||
    (command === "workspace-rehearse-independent" && selection !== undefined) ||
    (command === "relational-cleanup" && !digest) ||
    !root ||
    !file ||
    positional.length < 3 ||
    positional.length > (postgres || cleanupWorkspace || cleanupM9 ? 5 : 4) ||
    positional.some((value) => value.startsWith("--")) ||
    (!piped && (!process.stdin.isTTY || !process.stderr.isTTY))
  ) {
    process.stderr.write("INTERACTIVE_APPROVAL_REQUIRED\n");
    return 4;
  }
  const input = createInterface({
    input: process.stdin,
    output: process.stderr,
  });
  const cancel = new AbortController(),
    onSignal = () => cancel.abort();
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  input.once("close", onSignal);
  try {
    const approve = async (review: {
      digest: string;
      details: unknown;
      expiresAt: number;
    }) => {
      if (cancel.signal.aborted || Date.now() >= review.expiresAt) return false;
      const remaining = review.expiresAt - Date.now();
      if (remaining <= 0) return false;
      const signal = AbortSignal.any([
        cancel.signal,
        AbortSignal.timeout(remaining),
      ]);
      const pending = input.question(piped ? "" : "Approve exact SHA-256: ", {
        signal,
      });
      process.stderr.write(
        piped
          ? "PERSISTIVO_APPROVAL " + JSON.stringify(review) + "\n"
          : "\n" + JSON.stringify(review, null, 2) + "\n",
      );
      const answer = await pending.catch(() => "");
      return (
        !cancel.signal.aborted &&
        Date.now() < review.expiresAt &&
        answer === review.digest
      );
    };
    if (cleanupM9) {
      const { recoverM9Owned } = await import(
        "../../adapters/src/m9-recovery.js"
      );
      const result = await recoverM9Owned(
        root,
        digest,
        file,
        selection,
        approve,
        cancel.signal,
      );
      process.stdout.write(JSON.stringify(result, null, 2) + "\n");
      return 3;
    }
    if (sqlServer) {
      const m = await import("../../adapters/src/m9-sqlserver-runtime.js");
      const result = await (
        independent
          ? m.rehearseSqlServerFixtureIndependent
          : m.rehearseSqlServerFixture
      )(root, file, digest!, approve, cancel.signal);
      process.stdout.write(JSON.stringify(result, null, 2) + "\n");
      return result.result === "PASS" ? 0 : 4;
    }
    if (mongo) {
      const m = await import("../../adapters/src/m9-mongo-runtime.js");
      const result = await (
        independent ? m.rehearseMongoFixtureIndependent : m.rehearseMongoFixture
      )(root, file, digest!, approve, cancel.signal);
      process.stdout.write(JSON.stringify(result, null, 2) + "\n");
      return result.result === "PASS" ? 0 : 4;
    }
    if (cleanupWorkspace) {
      const { recoverOwnedWorkspace } = await import(
        "../../adapters/src/workspace-owned-recovery.js"
      );
      const result = await recoverOwnedWorkspace({
        root,
        draft: file,
        runId: digest!,
        side: selection as "runtime" | "origin" | "destination",
        current: () => !cancel.signal.aborted,
        cancelled: () => cancel.signal.aborted,
        approve,
      });
      process.stdout.write(JSON.stringify(result, null, 2) + "\n");
      return 3; // local cleanup observation is never release attestation
    }
    if (postgres) {
      const { resolveOperationalEngine } = await import(
        "../../adapters/src/engine-operational-adapter.js"
      );
      const result = await resolveOperationalEngine("postgresql").rehearse(
        {
          root,
          project: file,
          draft: digest!,
          ...(selection ? { selection } : {}),
          approve,
          current: () => !cancel.signal.aborted,
          cancelled: () => cancel.signal.aborted,
        },
        command === "workspace-rehearse-independent",
      );
      process.stdout.write(JSON.stringify(result, null, 2) + "\n");
      return result.report.result === "PASS" ? 0 : 4;
    }
    if (command === "relational-cleanup") {
      const { recoverRelationalOwnership } = await import(
        "../../adapters/src/relational-ownership.js"
      );
      const result = await recoverRelationalOwnership({
        root,
        file,
        runId: digest!,
        current: () => !cancel.signal.aborted,
        signal: cancel.signal,
        approve,
      });
      process.stdout.write(JSON.stringify(result, null, 2) + "\n");
      return 3;
    }
    const report = await rehearseRelational(
      root,
      file,
      digest,
      approve,
      cancel.signal,
    );
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    return report.result === "PASS" ? 0 : 4;
  } catch (error) {
    process.stderr.write(
      "RELATIONAL_OPERATION_BLOCKED: " + relationalFailure(error) + "\n",
    );
    return 4;
  } finally {
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
    input.removeListener("close", onSignal);
    input.close();
  }
}
