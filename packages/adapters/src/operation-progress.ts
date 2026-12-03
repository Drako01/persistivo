/** Display-only observation emitted after a durable checkpoint. Never grants authority. */
export type RuntimeProgress = {
  phase: "preparing" | "provision" | "execute" | "running" | "cleanup";
  checkpoint: string;
  records: number;
};
export type RuntimeObserver = (event: RuntimeProgress) => void;
export function progressCounter(observer?: RuntimeObserver) {
  let records = 0;
  return (checkpoint: string) => {
    records++;
    if (!observer) return;
    const phase =
      checkpoint.startsWith("cleanup") || checkpoint === "terminal"
        ? "cleanup"
        : checkpoint === "provision-approval" ||
            checkpoint === "provision-review" ||
            checkpoint.startsWith("provision:provision-")
          ? "provision"
          : checkpoint === "execution-approval" ||
              checkpoint === "execute-review" ||
              checkpoint === "provision:target"
            ? "execute"
            : checkpoint === "preflight" || checkpoint === "provision:start"
              ? "preparing"
              : "running";
    // Presentation failures cannot affect the execution or the persisted record.
    try {
      observer({ phase, checkpoint, records });
    } catch {}
  };
}
