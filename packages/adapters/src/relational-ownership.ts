import {
  publishPrivateReceipt,
  verifyPrivateReceiptLinks,
} from "./private-receipt-publication.js";
import { createCleanupAttempt } from "./cleanup-attempt.js";
import type { RuntimeObserver } from "./operation-progress.js";
import { withOwnedRun, verifyOwnedRun } from "./owned-run.js";
import { createHash } from "node:crypto";
import {
  lstat,
  open,
  opendir,
  realpath,
  rmdir,
  unlink,
} from "node:fs/promises";
import { join, basename, dirname } from "node:path";
import {
  exactRecord,
  sha256,
  boundedInteger,
} from "../../core/src/rehearsal-contract.js";
import { runtimeRunId } from "../../core/src/runtime-journal.js";
import { compileRelationalPlan } from "../../core/src/relational-plan.js";
import {
  serverPolicy,
  verifyServerTarget,
} from "../../core/src/server-runtime-policy.js";
import { parseStrictJson } from "../../core/src/strict-json.js";
import { privateStore, processGone } from "./workspace-owned-recovery.js";
import { withLocalDocker } from "./docker-local.js";
import { daemonObservation } from "./runtime-preflight.js";
import { readLocalJson } from "./local-file.js";
import { rootGuard, publishRuntimeArtifact } from "./runtime-journal-store.js";
import { reviewRelationalJournal } from "./relational-journal.js";
type FileIdentity = { name: string; dev: string; ino: string };
type ServerIdentity = { id: string; imageId: string; nonce: string };
type Targets =
  | {
      kind: "server";
      daemonSha256: string;
      imageDigest: string;
      targets: ServerIdentity[];
      pending?: Omit<ServerIdentity, "id">;
    }
  | { kind: "sqlite"; directory: FileIdentity; targets: FileIdentity[] };
type Receipt = {
  schemaVersion: 1;
  kind: "private-relational-ownership";
  runId: string;
  rootSha256: string;
  sourceSha256: string;
  planSha256: string;
  targetSha256: string;
  pid: number;
  ownership: Targets;
};
const hash = (v: string | Buffer) =>
  createHash("sha256").update(v).digest("hex");
const digest = (v: unknown) => hash(JSON.stringify(v));
const decimal = (v: unknown) => {
  if (typeof v !== "string" || !/^(0|[1-9]\d{0,39})$/.test(v))
    throw Error("OWNERSHIP_FILE_ID");
  return v;
};
const shortHex = (v: unknown) => {
  if (typeof v !== "string" || !/^[a-f0-9]{32}$/.test(v))
    throw Error("OWNERSHIP_NONCE");
  return v;
};
const image = (v: unknown) => {
  if (typeof v !== "string" || !/^sha256:[a-f0-9]{64}$/.test(v))
    throw Error("OWNERSHIP_IMAGE");
  return v;
};
function fileIdentity(value: unknown): FileIdentity {
  const r = exactRecord(value, ["name", "dev", "ino"]);
  if (
    typeof r.name !== "string" ||
    r.name.length > 4096 ||
    !r.name ||
    r.name.includes("\0") ||
    decimal(r.ino) === "0"
  )
    throw Error("OWNERSHIP_FILE_ID");
  return { name: r.name, dev: decimal(r.dev), ino: decimal(r.ino) };
}
function parseReceipt(input: unknown): Receipt {
  const r = exactRecord(input, [
    "schemaVersion",
    "kind",
    "runId",
    "rootSha256",
    "sourceSha256",
    "planSha256",
    "targetSha256",
    "pid",
    "ownership",
  ]);
  if (r.schemaVersion !== 1 || r.kind !== "private-relational-ownership")
    throw Error("OWNERSHIP_RECEIPT");
  if (!r.ownership || typeof r.ownership !== "object")
    throw Error("OWNERSHIP_RECEIPT");
  const kind = (r.ownership as Record<string, unknown>).kind;
  let ownership: Targets;
  if (kind === "server") {
    const o = exactRecord(r.ownership, [
      "kind",
      "daemonSha256",
      "imageDigest",
      "targets",
      ...(Object.hasOwn(r.ownership, "pending") ? ["pending"] : []),
    ]);
    if (
      !Array.isArray(o.targets) ||
      o.targets.length > 2 ||
      (!Object.hasOwn(o, "pending") && !o.targets.length)
    )
      throw Error("OWNERSHIP_TARGETS");
    const targets = o.targets.map((value) => {
      const t = exactRecord(value, ["id", "imageId", "nonce"]);
      return {
        id: sha256(t.id),
        imageId: image(t.imageId),
        nonce: shortHex(t.nonce),
      };
    });
    if (
      targets.length === 2 &&
      (targets[0]!.id === targets[1]!.id ||
        targets[0]!.nonce === targets[1]!.nonce)
    )
      throw Error("OWNERSHIP_TARGETS");
    const pending = Object.hasOwn(o, "pending")
      ? exactRecord(o.pending, ["imageId", "nonce"])
      : null;
    const next = pending
      ? { imageId: image(pending.imageId), nonce: shortHex(pending.nonce) }
      : undefined;
    if (
      next &&
      (targets.length >= 2 ||
        targets.some(
          (t) => t.nonce === next.nonce || t.imageId !== next.imageId,
        ))
    )
      throw Error("OWNERSHIP_INTENT_INVALID");
    ownership = {
      kind: "server",
      daemonSha256: sha256(o.daemonSha256),
      imageDigest: image(o.imageDigest),
      targets,
      ...(next ? { pending: next } : {}),
    };
  } else if (kind === "sqlite") {
    const o = exactRecord(r.ownership, ["kind", "directory", "targets"]);
    if (!Array.isArray(o.targets) || o.targets.length > 2)
      throw Error("OWNERSHIP_TARGETS");
    const directory = fileIdentity(o.directory),
      targets = o.targets.map(fileIdentity);
    if (
      !/^\.persistivo-sqlite-[A-Za-z0-9_-]+$/.test(basename(directory.name)) ||
      targets.some(
        (t, i) =>
          t.name !==
          join(directory.name, i === 0 ? "origin.db" : "restored.db"),
      ) ||
      (targets.length === 2 &&
        targets[0]!.ino === targets[1]!.ino &&
        targets[0]!.dev === targets[1]!.dev)
    )
      throw Error("OWNERSHIP_TARGETS");
    ownership = { kind: "sqlite", directory, targets };
  } else throw Error("OWNERSHIP_RECEIPT");
  const receipt: Receipt = {
    schemaVersion: 1,
    kind: "private-relational-ownership",
    runId: runtimeRunId(r.runId),
    rootSha256: sha256(r.rootSha256),
    sourceSha256: sha256(r.sourceSha256),
    planSha256: sha256(r.planSha256),
    targetSha256: sha256(r.targetSha256),
    pid: boundedInteger(r.pid, 1, 2147483647),
    ownership,
  };
  if (digest(ownership.targets) !== receipt.targetSha256)
    throw Error("OWNERSHIP_TARGET_DIGEST");
  return receipt;
}
type Checkpoint = number | "intent-1" | "intent-2";
const filename = (id: string, checkpoint?: Checkpoint) =>
  "relational-" +
  runtimeRunId(id) +
  (checkpoint === undefined
    ? ""
    : typeof checkpoint === "number"
      ? "-provision-" + checkpoint
      : "-" + checkpoint) +
  ".json";
function validCheckpoint(ownership: Targets, checkpoint?: Checkpoint) {
  const pending = ownership.kind === "server" && !!ownership.pending;
  return pending
    ? checkpoint === "intent-" + (ownership.targets.length + 1)
    : ownership.targets.length === (checkpoint ?? 2);
}
async function identity(name: string, directory: boolean) {
  const s = await lstat(name, { bigint: true });
  if (
    (directory ? !s.isDirectory() : !s.isFile() || s.nlink !== 1n) ||
    s.isSymbolicLink() ||
    s.ino === 0n ||
    (await realpath(name)) !== name ||
    (process.getuid !== undefined &&
      (s.uid !== BigInt(process.getuid()) || (s.mode & 0o077n) !== 0n))
  )
    throw Error("OWNERSHIP_FILE_UNSAFE");
  return { name, dev: String(s.dev), ino: String(s.ino) };
}
export async function relationalSqliteDirectoryIdentity(path: string) {
  return identity(path, true);
}
export async function recordRelationalOwnership(
  root: string,
  runId: string,
  sourceSha256: string,
  planSha256: string,
  targetSha256: string,
  ownership: Targets,
  checkpoint?: Checkpoint,
) {
  if (!validCheckpoint(ownership, checkpoint))
    throw Error("OWNERSHIP_CHECKPOINT");
  // Windows has no POSIX private receipt permission proof. Immediate cleanup
  // stays enabled; interrupted cleanup is explicitly unavailable rather than trusting a journal.
  if (process.platform === "win32") return false;
  const guard = await rootGuard(root),
    store = await privateStore(true);
  const receipt = parseReceipt({
    schemaVersion: 1,
    kind: "private-relational-ownership",
    runId,
    rootSha256: hash(guard.selected),
    sourceSha256,
    planSha256,
    targetSha256,
    pid: process.pid,
    ownership,
  });
  if (ownership.kind === "sqlite") {
    if (
      dirname(ownership.directory.name) !== guard.selected ||
      digest(await identity(ownership.directory.name, true)) !==
        digest(ownership.directory)
    )
      throw Error("OWNERSHIP_DIRECTORY_CHANGED");
    for (const f of ownership.targets)
      if (digest(await identity(f.name, false)) !== digest(f))
        throw Error("OWNERSHIP_FILE_CHANGED");
  }
  await guard.verify();
  await store.verify();
  await publishPrivateReceipt(
    store,
    filename(runId, checkpoint),
    JSON.stringify(receipt) + "\n",
  );
  return true;
}
async function readReceipt(runId: string, checkpoint?: Checkpoint) {
  const store = await privateStore(true),
    path = join(store.dir, filename(runId, checkpoint));
  await store.verify();
  const before = await lstat(path, { bigint: true });
  if (
    !before.isFile() ||
    before.isSymbolicLink() ||
    before.uid !== BigInt(process.getuid!()) ||
    (before.mode & 0o077n) !== 0n ||
    before.ino === 0n ||
    ![1n, 2n].includes(before.nlink) ||
    before.size > 16384n
  )
    throw Error("OWNERSHIP_RECEIPT_UNSAFE");
  await verifyPrivateReceiptLinks(store, filename(runId, checkpoint), before);
  const h = await open(path, "r");
  try {
    const s = await h.stat({ bigint: true });
    if (
      s.dev !== before.dev ||
      s.ino !== before.ino ||
      s.size !== before.size ||
      s.nlink !== before.nlink ||
      s.uid !== before.uid ||
      (s.mode & 0o077n) !== 0n
    )
      throw Error("OWNERSHIP_RECEIPT_CHANGED");
    const bytes = await h.readFile();
    await store.verify();
    const after = await h.stat({ bigint: true });
    const named = await lstat(path, { bigint: true });
    if (
      BigInt(bytes.length) !== s.size ||
      [after, named].some(
        (v) =>
          v.dev !== s.dev ||
          v.ino !== s.ino ||
          v.size !== s.size ||
          v.mtimeNs !== s.mtimeNs ||
          v.ctimeNs !== s.ctimeNs ||
          v.uid !== s.uid ||
          v.nlink !== before.nlink ||
          !v.isFile() ||
          (v.mode & 0o077n) !== 0n,
      )
    )
      throw Error("OWNERSHIP_RECEIPT_CHANGED");
    await verifyPrivateReceiptLinks(store, filename(runId, checkpoint), before);
    const receipt = parseReceipt(parseStrictJson(bytes.toString("utf8")));
    if (!validCheckpoint(receipt.ownership, checkpoint))
      throw Error("OWNERSHIP_CHECKPOINT");
    return { receipt, sha256: hash(bytes), checkpoint };
  } finally {
    await h.close();
  }
}
async function exists(path: string) {
  try {
    await lstat(path);
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw e;
  }
}
async function latestReceipt(runId: string) {
  // Each observed resource is durably recorded before attempting the next one.
  // A corrupt or unsafe receipt is never treated as absent.
  const store = await privateStore(true);
  const checkpoints: (Checkpoint | undefined)[] = [
    undefined,
    2,
    "intent-2",
    1,
    "intent-1",
    0,
  ];
  for (const checkpoint of checkpoints) {
    await store.verify();
    if (!(await exists(join(store.dir, filename(runId, checkpoint))))) continue;
    // Once observed, disappearance is a stale receipt, never a fallback.
    return readReceipt(runId, checkpoint);
  }
  throw Error("OWNERSHIP_RECEIPT_MISSING");
}
export async function recordRelationalProvision(
  root: string,
  runId: string,
  sourceSha256: string,
  planSha256: string,
  ownership: Targets,
) {
  return recordRelationalOwnership(
    root,
    runId,
    sourceSha256,
    planSha256,
    digest(ownership.targets),
    ownership,
    ownership.targets.length,
  );
}
export async function recordRelationalServerIntent(
  root: string,
  runId: string,
  sourceSha256: string,
  planSha256: string,
  ownership: Extract<Targets, { kind: "server" }> & {
    pending: Omit<ServerIdentity, "id">;
  },
) {
  return recordRelationalOwnership(
    root,
    runId,
    sourceSha256,
    planSha256,
    digest(ownership.targets),
    ownership,
    ownership.targets.length === 0 ? "intent-1" : "intent-2",
  );
}
type Options = {
  root: string;
  file: string;
  runId: string;
  current: () => boolean;
  signal: AbortSignal;
  observer?: RuntimeObserver;
  approve: (review: {
    digest: string;
    details: unknown;
    expiresAt: number;
  }) => Promise<boolean>;
};
async function recoverRelationalOwnershipInternal(o: Options) {
  const guard = await rootGuard(o.root),
    id = runtimeRunId(o.runId),
    saved = await latestReceipt(id),
    r = saved.receipt;
  const raw = await readLocalJson(guard.selected, o.file, 262144),
    plan = compileRelationalPlan(raw.value),
    sourceSha256 = hash(raw.bytes);
  const policy =
    r.ownership.kind === "server"
      ? serverPolicy(plan, r.ownership.imageDigest)
      : null;
  const planSha256 = policy
    ? digest({ sourceSha256, plan, image: policy.image })
    : digest({ sourceSha256, plan });
  const journal = await reviewRelationalJournal(guard.selected, id);
  if (
    r.runId !== id ||
    r.rootSha256 !== hash(guard.selected) ||
    r.sourceSha256 !== sourceSha256 ||
    r.planSha256 !== planSha256 ||
    journal.engine !== plan.engine ||
    journal.planSha256 !== planSha256 ||
    (journal.targetSha256 !== null
      ? journal.targetSha256 !== r.targetSha256 ||
        r.ownership.targets.length !== 2
      : journal.schemaVersion !== 2 ||
        journal.provisionIntents < 1 ||
        journal.observed !== 0) ||
    journal.terminalResult === "OK" ||
    (journal.schemaVersion === 2 && !journal.residual) ||
    !processGone(r.pid) ||
    (r.ownership.kind === "sqlite" && plan.engine !== "sqlite")
  )
    throw Error("OWNERSHIP_RECOVERY_BLOCKED");
  const expiresAt = Date.now() + 60000;
  const active = async () => {
    await guard.verify();
    await verifyOwnedRun(guard.selected);
    const now = await reviewRelationalJournal(guard.selected, id);
    if (
      !o.current() ||
      o.signal.aborted ||
      Date.now() >= expiresAt ||
      !processGone(r.pid) ||
      now.chainSha256 !== journal.chainSha256 ||
      (await latestReceipt(id)).sha256 !== saved.sha256 ||
      hash((await readLocalJson(guard.selected, o.file, 262144)).bytes) !==
        sourceSha256
    )
      throw Error("OWNERSHIP_RECOVERY_STALE");
  };
  const approve = async (details: unknown) => {
    await active();
    const approvalSha256 = digest(details);
    const approvedDetails = structuredClone(details);
    if (
      !(await o.approve({
        digest: approvalSha256,
        details: approvedDetails,
        expiresAt,
      })) ||
      digest(approvedDetails) !== approvalSha256
    )
      throw Error("OWNERSHIP_RECOVERY_DENIED");
    await active();
    return approvalSha256;
  };
  const common = {
    runId: id,
    planSha256,
    targetSha256: r.targetSha256,
    receiptSha256: saved.sha256,
    chainSha256: journal.chainSha256,
    expiresAt,
  };
  const beginAttempt = (approvalSha256: string) =>
    createCleanupAttempt(
      guard.selected,
      {
        runId: id,
        receiptSha256: saved.sha256,
        parentChainSha256: sha256(journal.chainSha256),
        approvalSha256,
      },
      o.observer,
    );
  let approvalSha256: string, removed: number;
  let cleanupEvidence: Awaited<
    ReturnType<Awaited<ReturnType<typeof createCleanupAttempt>>["finish"]>
  >;
  if (r.ownership.kind === "server" && policy) {
    const ownership = r.ownership;
    const result = await withLocalDocker(async (run) => {
      const call = async (args: readonly string[], timeout = 10000) => {
        if (o.signal.aborted || Date.now() >= expiresAt)
          throw Error("OWNERSHIP_RECOVERY_STALE");
        return run(
          args,
          Math.max(1, Math.min(timeout, expiresAt - Date.now())),
          undefined,
          o.signal,
        );
      };
      const daemon = async () => {
        const d = await daemonObservation(call);
        if (!d.ready || hash(d.id) !== ownership.daemonSha256)
          throw Error("OWNERSHIP_DAEMON_CHANGED");
      };
      const discover = async () => {
        if (!ownership.pending) return null;
        await daemon();
        const out = (
          await call(
            [
              "container",
              "ls",
              "-aq",
              "--no-trunc",
              "--filter",
              "label=com.armotusitio.persistivo.owner=" +
                ownership.pending.nonce,
            ],
            5000,
          )
        ).trim();
        if (!out) return null;
        const id = sha256(out);
        if (ownership.targets.some((t) => t.id === id))
          throw Error("OWNERSHIP_TARGET_CHANGED");
        return { ...ownership.pending, id };
      };
      const pending = await discover();
      const targets = [...ownership.targets, ...(pending ? [pending] : [])];
      const present = async (t: ServerIdentity) => {
        await daemon();
        const out = (
          await call([
            "container",
            "ls",
            "-aq",
            "--no-trunc",
            "--filter",
            "id=" + t.id,
          ])
        ).trim();
        if (out !== "" && out !== t.id) throw Error("OWNERSHIP_TARGET_CHANGED");
        if (out)
          verifyServerTarget(
            parseStrictJson(await call(["container", "inspect", t.id])),
            t,
            policy,
          );
        return Boolean(out);
      };
      await active();
      const before = await Promise.all(targets.map(present));
      const approvalSha256 = await approve({
        ...common,
        action: "remove-exact-owned-containers-no-volumes",
        pendingIntentSha256: ownership.pending
          ? digest(ownership.pending)
          : null,
        targets: targets.map((t, i) => ({
          id: t.id,
          present: before[i],
        })),
      });
      const attempt = await beginAttempt(approvalSha256);
      let removed = 0;
      if (digest(await discover()) !== digest(pending))
        throw Error("OWNERSHIP_TARGET_CHANGED");
      for (const [i, t] of targets.entries()) {
        await active();
        const found = await present(t);
        if (found !== before[i]) throw Error("OWNERSHIP_TARGET_CHANGED");
        if (found) {
          await attempt.remove(
            "container",
            hash(t.id),
            async () => {
              await active();
              if (!(await present(t))) throw Error("OWNERSHIP_TARGET_CHANGED");
              await call(["container", "rm", "-f", t.id]);
            },
            async () => !(await present(t)),
          );
          removed++;
        }
        if (await present(t)) throw Error("OWNERSHIP_RESIDUAL");
      }
      if (await discover()) throw Error("OWNERSHIP_RESIDUAL");
      return {
        approvalSha256,
        removed,
        cleanupEvidence: await attempt.finish(
          journal.targetSha256 === null ? "PARTIAL" : "CLEANED",
        ),
      };
    });
    approvalSha256 = result.approvalSha256;
    removed = result.removed;
    cleanupEvidence = result.cleanupEvidence;
  } else if (r.ownership.kind === "sqlite") {
    const ownership = r.ownership;
    if (dirname(ownership.directory.name) !== guard.selected)
      throw Error("OWNERSHIP_DIRECTORY_CHANGED");
    const inspect = async () => {
      if (!(await exists(ownership.directory.name)))
        return [] as FileIdentity[];
      if (
        digest(await identity(ownership.directory.name, true)) !==
        digest(ownership.directory)
      )
        throw Error("OWNERSHIP_DIRECTORY_CHANGED");
      const entries: FileIdentity[] = [];
      for await (const item of await opendir(ownership.directory.name)) {
        const path = join(ownership.directory.name, item.name),
          known = ownership.targets.find((f) => f.name === path);
        // Crash-created WAL, shm, hot journals, or any other unrecorded file must
        // remain untouched. Do not recursively delete a directory.
        if (
          !known ||
          !item.isFile() ||
          item.isSymbolicLink() ||
          digest(await identity(path, false)) !== digest(known)
        )
          throw Error("OWNERSHIP_UNVERIFIED_RESIDUAL");
        entries.push(known);
      }
      return entries.sort((a, b) => a.name.localeCompare(b.name));
    };
    await active();
    const before = await inspect();
    approvalSha256 = await approve({
      ...common,
      action: "remove-exact-owned-sqlite-files",
      files: before.map((f) => f.name),
    });
    const attempt = await beginAttempt(approvalSha256);
    if (digest(await inspect()) !== digest(before))
      throw Error("OWNERSHIP_TARGET_CHANGED");
    removed = 0;
    for (const file of before) {
      await active();
      if (digest(await identity(file.name, false)) !== digest(file))
        throw Error("OWNERSHIP_FILE_CHANGED");
      await attempt.remove(
        "file",
        digest(file),
        async () => {
          await active();
          if (digest(await identity(file.name, false)) !== digest(file))
            throw Error("OWNERSHIP_FILE_CHANGED");
          await unlink(file.name);
        },
        async () => !(await exists(file.name)),
      );
      removed++;
    }
    if (await exists(ownership.directory.name)) {
      if ((await inspect()).length) throw Error("OWNERSHIP_RESIDUAL");
      await attempt.remove(
        "directory",
        digest(ownership.directory),
        async () => {
          await active();
          if ((await inspect()).length) throw Error("OWNERSHIP_RESIDUAL");
          await rmdir(ownership.directory.name);
        },
        async () => !(await exists(ownership.directory.name)),
      );
    }
    cleanupEvidence = await attempt.finish(
      journal.targetSha256 === null ? "PARTIAL" : "CLEANED",
    );
  } else throw Error("OWNERSHIP_RECOVERY_BLOCKED");
  const report = {
    schemaVersion: 1,
    kind: "relational-ownership-cleanup",
    ...common,
    approvalSha256,
    ...cleanupEvidence,
    removed,
    // An unbound provisioning journal may contain an unobserved creation.
    // Removal of the recorded identities is not proof that every target is gone.
    outcome: journal.targetSha256 === null ? "PARTIAL" : "CLEANED",
    residualUnknown: journal.targetSha256 === null,
    resumeAuthorized: false,
    release: "INCONCLUSIVE",
  };
  await publishRuntimeArtifact(
    guard.selected,
    "relational-cleanup-" + id + ".json",
    JSON.stringify(report) + "\n",
  );
  return report;
}

export async function recoverRelationalOwnership(o: Options) {
  return withOwnedRun(o.root, () => recoverRelationalOwnershipInternal(o));
}
