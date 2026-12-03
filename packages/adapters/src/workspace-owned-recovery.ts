import { withOwnedRun } from "./owned-run.js";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { mkdir, lstat, open, realpath } from "node:fs/promises";
import {
  exactRecord,
  sha256,
  boundedInteger,
} from "../../core/src/rehearsal-contract.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import {
  exactContainerId,
  imageId,
  type RuntimeConfig,
} from "../../core/src/runtime-contract.js";
import {
  inspectContainer,
  type OwnedTarget,
} from "../../core/src/docker-inspection.js";
import { splitRecoveryBudget } from "../../core/src/independent-recovery-contract.js";
import { parseStrictJson } from "../../core/src/strict-json.js";
import {
  rootGuard,
  readRuntimeJournal,
  publishRuntimeArtifact,
} from "./runtime-journal-store.js";
import { readIndependentJournal } from "./independent-journal-store.js";
import {
  loadRuntimeConfig,
  hash,
  daemonObservation,
} from "./runtime-preflight.js";
import { startupCommand } from "./postgres-runtime-program.js";
import { withLocalDocker, type DockerCommand } from "./docker-local.js";
export type OwnedSide = "runtime" | "origin" | "destination";
type Receipt = {
  schemaVersion: 1;
  kind: "private-workspace-ownership";
  runId: string;
  side: OwnedSide;
  projectSha256: string;
  configSha256: string;
  planSha256: string;
  daemonSha256: string;
  pid: number;
  target: OwnedTarget;
};
export type RecordOwnership = (
  side: OwnedSide,
  target: OwnedTarget,
  daemonSha256: string,
  planSha256: string,
) => Promise<void>;
function parseReceipt(value: unknown): Receipt {
  const r = exactRecord(value, [
      "schemaVersion",
      "kind",
      "runId",
      "side",
      "projectSha256",
      "configSha256",
      "planSha256",
      "daemonSha256",
      "pid",
      "target",
    ]),
    t = exactRecord(r.target, ["id", "imageId", "nonce"]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "private-workspace-ownership" ||
    (r.side !== "runtime" && r.side !== "origin" && r.side !== "destination")
  )
    throw Error("OWNERSHIP_RECEIPT_INVALID");
  return {
    schemaVersion: 1,
    kind: "private-workspace-ownership",
    runId: runtimeRunId(r.runId),
    side: r.side,
    projectSha256: sha256(r.projectSha256),
    configSha256: sha256(r.configSha256),
    planSha256: sha256(r.planSha256),
    daemonSha256: sha256(r.daemonSha256),
    pid: boundedInteger(r.pid, 1, 2147483647),
    target: {
      id: exactContainerId(t.id),
      imageId: imageId(t.imageId),
      nonce: sha256(t.nonce),
    },
  };
}
export async function privateStore(allowMac = false) {
  if (
    (process.platform !== "linux" &&
      !(allowMac && process.platform === "darwin")) ||
    process.getuid === undefined
  )
    throw Error("OWNERSHIP_STORE_LINUX_REQUIRED");
  const home = resolve(homedir());
  if ((await realpath(home)) !== home) throw Error("OWNERSHIP_HOME_UNSAFE");
  const dir = join(home, ".persistivo-ownership");
  await mkdir(dir, { mode: 0o700 }).catch((e) => {
    if (e?.code !== "EEXIST") throw e;
  });
  const before = await lstat(dir, { bigint: true });
  const verify = async () => {
    const d = await lstat(dir, { bigint: true });
    if (
      !d.isDirectory() ||
      d.isSymbolicLink() ||
      d.uid !== BigInt(process.getuid!()) ||
      (d.mode & 0o077n) !== 0n ||
      d.dev !== before.dev ||
      d.ino !== before.ino ||
      (await realpath(dir)) !== dir
    )
      throw Error("OWNERSHIP_STORE_UNSAFE");
  };
  await verify();
  return { dir, verify };
}
function fileName(runId: string, side: OwnedSide) {
  return runtimeRunId(runId) + "-" + side + ".json";
}
export function processGone(pid: number) {
  try {
    process.kill(pid, 0);
    return false;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ESRCH";
  }
}
async function readReceipt(runId: string, side: OwnedSide) {
  const { dir, verify } = await privateStore(),
    path = join(dir, fileName(runId, side));
  await verify();
  const before = await lstat(path, { bigint: true });
  if (
    !before.isFile() ||
    before.isSymbolicLink() ||
    before.uid !== BigInt(process.getuid!()) ||
    (before.mode & 0o077n) !== 0n ||
    before.nlink !== 1n ||
    before.size > 8192n
  )
    throw Error("OWNERSHIP_RECEIPT_UNSAFE");
  const h = await open(path, "r");
  try {
    const s = await h.stat({ bigint: true });
    if (
      s.dev !== before.dev ||
      s.ino !== before.ino ||
      s.size !== before.size ||
      s.uid !== before.uid ||
      (s.mode & 0o077n) !== 0n
    )
      throw Error("OWNERSHIP_RECEIPT_CHANGED");
    const bytes = await h.readFile();
    await verify();
    const after = await h.stat({ bigint: true });
    const named = await lstat(path, { bigint: true });
    if (
      bytes.length !== Number(s.size) ||
      [after, named].some(
        (v) =>
          v.dev !== s.dev ||
          v.ino !== s.ino ||
          v.size !== s.size ||
          v.mtimeNs !== s.mtimeNs ||
          v.ctimeNs !== s.ctimeNs ||
          v.uid !== s.uid ||
          v.nlink !== 1n ||
          !v.isFile() ||
          (v.mode & 0o077n) !== 0n,
      )
    )
      throw Error("OWNERSHIP_RECEIPT_CHANGED");
    return {
      receipt: parseReceipt(parseStrictJson(bytes.toString("utf8"))),
      sha256: hash(bytes),
    };
  } finally {
    await h.close();
  }
}
export async function ownershipRecorder(
  root: string,
  runId: string,
  configSha256: string,
): Promise<RecordOwnership> {
  const { selected, verify: verifyRoot } = await rootGuard(root);
  runtimeRunId(runId);
  sha256(configSha256);
  return async (side, target, daemonSha256, planSha256) => {
    const { dir, verify } = await privateStore();
    await verifyRoot();
    await verify();
    const receipt = parseReceipt({
      schemaVersion: 1,
      kind: "private-workspace-ownership",
      runId,
      side,
      projectSha256: hash(selected),
      configSha256,
      planSha256,
      daemonSha256,
      pid: process.pid,
      target,
    });
    const h = await open(join(dir, fileName(runId, side)), "wx", 0o600);
    try {
      await h.writeFile(JSON.stringify(receipt) + "\n");
      await h.sync();
    } finally {
      await h.close();
    }
    await verify();
    const d = await open(dir, "r");
    try {
      await d.sync();
    } finally {
      await d.close();
    }
  };
}
export function verifyCleanupTarget(
  raw: unknown,
  target: OwnedTarget,
  config: RuntimeConfig,
) {
  return inspectContainer(raw, target, config, startupCommand(config)).ready;
}
type CleanupReview = { digest: string; details: unknown; expiresAt: number };
type CleanupOptions = {
  root: string;
  draft: string;
  runId: string;
  side: OwnedSide;
  approve: (r: CleanupReview) => Promise<boolean>;
  current: () => boolean;
  cancelled: () => boolean;
};
async function recoverOwnedWorkspaceInternal(o: CleanupOptions) {
  const { selected, verify: verifyRoot } = await rootGuard(o.root),
    runId = runtimeRunId(o.runId);
  const { receipt, sha256: receiptSha256 } = await readReceipt(runId, o.side),
    { config, configSha256 } = await loadRuntimeConfig(selected, o.draft);
  if (
    receipt.runId !== runId ||
    receipt.side !== o.side ||
    receipt.projectSha256 !== hash(selected) ||
    receipt.configSha256 !== configSha256 ||
    !processGone(receipt.pid)
  )
    throw Error("OWNERSHIP_RECEIPT_BLOCKED");
  const journal = async () => {
    if (o.side === "runtime") {
      const j = await readRuntimeJournal(selected, runId);
      return {
        chain: j.chainSha256,
        residual: j.residual,
        target: j.targetSha256,
        plan: j.planSha256,
        config: j.configSha256,
      };
    }
    const j = await readIndependentJournal(selected, runId);
    return {
      chain: j.chainSha256,
      residual: o.side === "origin" ? j.originResidual : j.destinationResidual,
      target: o.side === "origin" ? j.originSha256 : j.destinationSha256,
      plan: j.planSha256,
      config: j.configSha256,
    };
  };
  const prior = await journal();
  if (
    !prior.residual ||
    prior.target !== hash(receipt.target.id) ||
    prior.plan !== receipt.planSha256 ||
    prior.config !== configSha256
  )
    throw Error("OWNERSHIP_JOURNAL_MISMATCH");
  const deadline = Date.now() + 60000,
    current = async () => {
      await verifyRoot();
      const j = await journal();
      return (
        o.current() &&
        !o.cancelled() &&
        Date.now() < deadline &&
        processGone(receipt.pid) &&
        j.chain === prior.chain &&
        (await readReceipt(runId, o.side)).sha256 === receiptSha256 &&
        (await loadRuntimeConfig(selected, o.draft)).configSha256 ===
          configSha256
      );
    };
  return withLocalDocker(async (run) => {
    const call: DockerCommand = (args, ms) => {
      const timeout = Math.min(ms, deadline - Date.now());
      if (timeout < 1 || o.cancelled()) throw Error("CLEANUP_EXPIRED");
      return run(args, timeout);
    };
    const daemon = async () => {
      const d = await daemonObservation(call);
      if (!d.ready || hash(d.id) !== receipt.daemonSha256)
        throw Error("CLEANUP_DAEMON_MISMATCH");
    };
    const listed = async () => {
      await daemon();
      const out = (
        await call(
          [
            "container",
            "ls",
            "-aq",
            "--no-trunc",
            "--filter",
            "id=" + receipt.target.id,
          ],
          5000,
        )
      ).trim();
      if (out !== "" && out !== receipt.target.id)
        throw Error("CLEANUP_ID_MISMATCH");
      return out !== "";
    };
    const verifyTarget = async () => {
      if (!(await current())) throw Error("CLEANUP_STALE");
      await daemon();
      const raw = parseStrictJson(
        await call(["container", "inspect", receipt.target.id], 10000),
      );
      if (
        !verifyCleanupTarget(
          raw,
          receipt.target,
          o.side === "runtime" ? config : splitRecoveryBudget(config),
        )
      )
        throw Error("CLEANUP_OWNERSHIP_UNVERIFIED");
    };
    if (!(await current())) throw Error("CLEANUP_STALE");
    const present = await listed();
    if (present) await verifyTarget();
    const details = {
      kind: "owned-workspace-cleanup",
      runId,
      side: o.side,
      containerId: receipt.target.id,
      targetSha256: hash(receipt.target.id),
      configSha256,
      receiptSha256,
      parentChainSha256: prior.chain,
      daemonSha256: receipt.daemonSha256,
      action: present
        ? "remove exact owned container without volumes"
        : "verify already absent",
      expiresAt: deadline,
    };
    const digest = hash(JSON.stringify(details));
    if (
      !(await o.approve({ digest, details, expiresAt: deadline })) ||
      !(await current())
    )
      throw Error("CLEANUP_NOT_APPROVED");
    if (present) {
      await verifyTarget();
      await call(["container", "rm", "-f", receipt.target.id], 10000);
    }
    if (await listed()) throw Error("CLEANUP_RESIDUAL");
    const result = {
      schemaVersion: 1,
      kind: "workspace-ownership-cleanup",
      runId,
      side: o.side,
      receiptSha256,
      parentChainSha256: prior.chain,
      approvalSha256: digest,
      targetSha256: hash(receipt.target.id),
      outcome: present ? "CLEANED" : "ALREADY_ABSENT",
      at: new Date().toISOString(),
      release: "INCONCLUSIVE",
      resumeAuthorized: false,
    };
    // Separate evidence; immutable original journal remains unchanged.
    await publishRuntimeArtifact(
      selected,
      "workspace-cleanup-" + runId + "-" + o.side + ".json",
      JSON.stringify(result) + "\n",
    );
    return result;
  });
}

export async function recoverOwnedWorkspace(o: CleanupOptions) {
  return withOwnedRun(o.root, () => recoverOwnedWorkspaceInternal(o));
}
