import { relationalFailure } from "../../core/src/relational-failure.js";
import { createInterface } from "node:readline/promises";
import { rehearseRelational } from "../../adapters/src/relational-service.js";
export async function interactiveRelational(args: readonly string[]) {
  const [command, root, file, digest] = args;
  if (
    (command !== "relational-rehearse" && command !== "relational-cleanup") ||
    (command === "relational-cleanup" && !digest) ||
    !root ||
    !file ||
    args.length < 3 ||
    args.length > 4 ||
    !process.stdin.isTTY ||
    !process.stderr.isTTY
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
      process.stderr.write(JSON.stringify(review, null, 2) + "\n");
      const answer = await input
        .question("Approve exact SHA-256: ", { signal: cancel.signal })
        .catch(() => "");
      return (
        !cancel.signal.aborted &&
        Date.now() < review.expiresAt &&
        answer === review.digest
      );
    };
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
