export type M9Progress = Readonly<{
  phase: "running" | "cleanup";
  checkpoint: string;
  records: number;
}>;
export type M9ProgressObserver = (event: M9Progress) => void;
/** Observation only. A UI listener cannot alter journal durability or approve work. */
export function notifyM9Progress(
  observer: M9ProgressObserver | undefined,
  event: Record<string, unknown>,
  records: number,
) {
  const phases = [
    "review",
    "provision-approved",
    "create-intent",
    "created",
    "execute-approved",
    "bootstrap-intent",
    "bootstrap-observed",
    "restore-intent",
    "restore-observed",
    "backup-intent",
    "backup-observed",
    "statement-intent",
    "statement-observed",
    "check-observed",
    "terminal",
  ];
  const stages = ["setup", "up", "down", "forward", "restore"];
  if (
    !observer ||
    typeof event.phase !== "string" ||
    !phases.includes(event.phase) ||
    !Number.isSafeInteger(records) ||
    records < 1 ||
    records > 128
  )
    return;
  if (
    event.stage !== undefined &&
    (typeof event.stage !== "string" || !stages.includes(event.stage))
  )
    return;
  const stage = typeof event.stage === "string" ? ":" + event.stage : "";
  try {
    observer(
      Object.freeze({
        phase: event.phase === "terminal" ? "cleanup" : "running",
        checkpoint: event.phase + stage,
        records,
      }),
    );
  } catch {
    /* observers are never execution authority */
  }
}
