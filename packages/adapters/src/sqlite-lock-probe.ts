import { Worker } from "node:worker_threads";

export async function sqliteLockProbe(
  file: { path: string; dev: bigint; ino: bigint },
  timeoutMs: number,
  signal: AbortSignal | undefined,
  waiting: () => void,
  active: () => Promise<void>,
) {
  await active();
  if (signal?.aborted) return null;
  const worker = new Worker(
    new URL("./sqlite-lock-worker.js", import.meta.url),
    {
      workerData: {
        path: file.path,
        dev: String(file.dev),
        ino: String(file.ino),
        timeoutMs,
      },
    },
  );
  let actual: number | null = null;
  let settled = false;
  const result = await new Promise<number | null>((resolve) => {
    const finish = (value: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      resolve(value);
    };
    const abort = () => finish(null);
    const timer = setTimeout(abort, timeoutMs + 5000);
    signal?.addEventListener("abort", abort, { once: true });
    worker.on("message", (value: unknown) => {
      if (!value || typeof value !== "object") return finish(null);
      const message = value as { kind?: unknown; actual?: unknown };
      if (message.kind === "waiting") waiting();
      else if (message.kind === "observed") {
        actual =
          message.actual === 0 || message.actual === 1 ? message.actual : null;
        finish(actual);
      } else finish(null);
    });
    worker.once("error", () => finish(null));
    worker.once("exit", () => finish(null));
    if (signal?.aborted) abort();
  });
  // Join the contender before releasing the primary transaction or cleaning files.
  await worker.terminate();
  await active();
  return result;
}
