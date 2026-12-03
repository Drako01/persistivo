import { relationalFailure } from "../../core/src/relational-failure.js";
import { createInterface } from "node:readline/promises";
import { rehearseRelational } from "../../adapters/src/relational-service.js";
export async function interactiveRelational(args: readonly string[]) {
  const piped = args.at(-1) === "--approval-stdin";
  const positional = piped ? args.slice(0, -1) : args;
  const [command, root, file, digest, selection] = positional;
  const postgres =
    command === "workspace-rehearse" ||
    command === "workspace-rehearse-independent";
  if (
    (!postgres &&
      command !== "relational-rehearse" &&
      command !== "relational-cleanup") ||
    (postgres && !digest) ||
    (command === "workspace-rehearse-independent" && selection !== undefined) ||
    (command === "relational-cleanup" && !digest) ||
    !root ||
    !file ||
    positional.length < 3 ||
    positional.length > (postgres ? 5 : 4) ||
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
    input.close();
  }
}
