import {
  verifyNativeArchive,
  type NativeArchive,
} from "./m9-native-archive.js";

type Binding = {
  sourceSha256: string;
  planSha256: string;
  targetSha256: string;
};
type Captured = { archive: NativeArchive; binding: Binding };
export type TransferMode =
  | { kind: "none" }
  | { kind: "origin"; deadline: number; capture: (value: Captured) => void }
  | { kind: "destination"; deadline: number; captured: Captured };

export function transferReview(mode: TransferMode) {
  return {
    transfer: mode.kind,
    archiveSha256:
      mode.kind === "destination" ? mode.captured.archive.sha256 : null,
    originTargetSha256:
      mode.kind === "destination" ? mode.captured.binding.targetSha256 : null,
  };
}

export function verifyTransfer(
  mode: TransferMode,
  sourceSha256: string,
  planSha256: string,
) {
  if (
    mode.kind === "destination" &&
    (mode.captured.binding.sourceSha256 !== sourceSha256 ||
      mode.captured.binding.planSha256 !== planSha256)
  )
    throw Error("M9_RESTORE_PLAN_CHANGED");
}

type Outcome = "PASS" | "FAIL" | "BLOCKED" | "INCONCLUSIVE";
type Report = {
  runId: string;
  result: Outcome;
  cleanup: "NOT_REQUIRED" | "CLEANED" | "UNKNOWN";
  journalPersisted: boolean;
  sourceSha256: string;
  planSha256: string;
  independentRestore: boolean;
};

/** Native archive remains process-private; destination is newly approved only
 * after the origin is removed. The total deadline covers both sandboxes. */
export async function runIndependentM9<T extends Report>(
  run: (mode: TransferMode) => Promise<T>,
  signal?: AbortSignal,
) {
  const deadline = Date.now() + 300000;
  const captured: { value?: Captured } = {};
  let origin: T;
  try {
    origin = await run({
      kind: "origin",
      deadline,
      capture: (value) => {
        if (captured.value) {
          if (captured.value.archive.bytes !== value.archive.bytes)
            value.archive.bytes.fill(0);
          throw Error("M9_ARCHIVE_REPLAY");
        }
        captured.value = value;
      },
    });
  } catch (error) {
    captured.value?.archive.bytes.fill(0);
    throw error;
  }
  const value = captured.value;
  let archiveVerified = false;
  if (value) {
    try {
      verifyNativeArchive(value.archive);
      archiveVerified =
        value.binding.sourceSha256 === origin.sourceSha256 &&
        value.binding.planSha256 === origin.planSha256 &&
        /^[a-f0-9]{64}$/.test(value.binding.targetSha256);
    } catch {
      /* No destination approval or provisioning for a corrupt archive. */
    }
  }
  if (
    origin.result !== "PASS" ||
    origin.cleanup !== "CLEANED" ||
    !origin.journalPersisted ||
    !value ||
    !archiveVerified ||
    signal?.aborted ||
    Date.now() >= deadline
  ) {
    value?.archive.bytes.fill(0);
    return {
      ...origin,
      result:
        origin.result === "PASS" ? ("INCONCLUSIVE" as const) : origin.result,
      independentRestore: false,
      restoreRunId: null,
      archiveSha256: null,
      restore: null,
    };
  }
  try {
    const destination = await run({
      kind: "destination",
      deadline,
      captured: value,
    });
    const pass =
      destination.result === "PASS" &&
      destination.cleanup === "CLEANED" &&
      destination.journalPersisted &&
      destination.sourceSha256 === origin.sourceSha256 &&
      destination.planSha256 === origin.planSha256 &&
      destination.runId !== origin.runId &&
      !signal?.aborted &&
      Date.now() < deadline;
    return {
      ...origin,
      result: pass ? ("PASS" as const) : ("INCONCLUSIVE" as const),
      cleanup:
        destination.cleanup === "UNKNOWN"
          ? ("UNKNOWN" as const)
          : origin.cleanup,
      journalPersisted: origin.journalPersisted && destination.journalPersisted,
      independentRestore: pass,
      restoreRunId: destination.runId,
      archiveSha256: value.archive.sha256,
      restore: destination,
    };
  } catch {
    return {
      ...origin,
      result: "INCONCLUSIVE" as const,
      cleanup: "UNKNOWN" as const,
      journalPersisted: false,
      independentRestore: false,
      restoreRunId: null,
      archiveSha256: value.archive.sha256,
      restore: null,
    };
  } finally {
    value.archive.bytes.fill(0);
  }
}
