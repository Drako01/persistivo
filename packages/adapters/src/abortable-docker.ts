import type { DockerCommand } from "./docker-local.js";
import { OperationError } from "../../core/src/operation-failure.js";

/** Forward cancellation into only the child process created by this invocation. */
export async function abortableDockerCommand(
  run: DockerCommand,
  args: readonly string[],
  timeout: number,
  cancelled: () => boolean,
  input?: string,
) {
  if (cancelled()) throw new OperationError("CANCELLED");
  if (!Number.isSafeInteger(timeout) || timeout < 1)
    throw new OperationError("TIMEOUT");
  const controller = new AbortController();
  const poll = setInterval(() => {
    if (cancelled()) controller.abort();
  }, 50);
  try {
    const result = await run(args, timeout, input, controller.signal);
    if (cancelled() || controller.signal.aborted)
      throw new OperationError("CANCELLED");
    return result;
  } finally {
    clearInterval(poll);
  }
}
