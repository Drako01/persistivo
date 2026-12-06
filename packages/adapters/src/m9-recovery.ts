import { lstat } from "node:fs/promises";
import { join } from "node:path";
import {
  exactRecord,
  boundedInteger,
  sha256,
} from "../../core/src/rehearsal-contract.js";
import { exactContainerId, imageId } from "../../core/src/runtime-contract.js";
import { parseStrictJson } from "../../core/src/strict-json.js";
import { compileMongoFixturePlan } from "../../core/src/mongodb-plan.js";
import { compileSqlServerFixturePlan } from "../../core/src/sqlserver-fixture-plan.js";
import {
  mongoRuntimePolicy,
  verifyMongoTarget,
} from "../../core/src/mongodb-runtime-policy.js";
import {
  sqlServerRuntimePolicy,
  verifySqlServerTarget,
} from "../../core/src/sqlserver-runtime-policy.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { privateStore, processGone } from "./workspace-owned-recovery.js";
import { verifyPrivateReceiptLinks } from "./private-receipt-publication.js";
import { withOwnedRun, verifyOwnedRun } from "./owned-run.js";
import { withLocalDocker, type DockerCommand } from "./docker-local.js";
import { daemonObservation, hash } from "./runtime-preflight.js";
import { m9Family, m9RunId, m9Prefix, reviewM9Journal } from "./m9-journal.js";
import { createCleanupAttempt } from "./cleanup-attempt.js";
import type { Approve } from "./runtime-qualification.js";

const digest = (v: unknown) => hash(JSON.stringify(v));
async function receipt(
  store: Awaited<ReturnType<typeof privateStore>>,
  name: string,
  required: boolean,
) {
  await store.verify();
  const path = join(store.dir, name);
  const s = await lstat(path, { bigint: true }).catch((e) => {
    if (!required && (e as NodeJS.ErrnoException).code === "ENOENT")
      return null;
    throw e;
  });
  if (!s) return null;
  if (
    !s.isFile() ||
    s.isSymbolicLink() ||
    s.uid !== BigInt(process.getuid!()) ||
    (s.mode & 0o077n) !== 0n ||
    s.ino === 0n ||
    ![1n, 2n].includes(s.nlink) ||
    s.size > 16384n
  )
    throw Error("M9_RECEIPT_UNSAFE");
  await verifyPrivateReceiptLinks(store, name, s);
  const bytes = await readBounded(path, 16384);
  await store.verify();
  const current = await lstat(path, { bigint: true });
  if (
    current.dev !== s.dev ||
    current.ino !== s.ino ||
    current.uid !== s.uid ||
    current.mode !== s.mode ||
    current.nlink !== s.nlink ||
    current.size !== s.size
  )
    throw Error("M9_RECEIPT_CHANGED");
  const value = exactRecord(
    parseStrictJson(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
    [
      "runId",
      "projectSha256",
      "sourceSha256",
      "planSha256",
      "daemonSha256",
      "pid",
      "imageId",
      "nonce",
      "targetId",
    ],
  );
  if (typeof value.nonce !== "string" || !/^[a-f0-9]{32}$/.test(value.nonce))
    throw Error("M9_RECEIPT_NONCE");
  return {
    sha256: hash(bytes),
    value: {
      runId: m9RunId(value.runId),
      projectSha256: sha256(value.projectSha256),
      sourceSha256: sha256(value.sourceSha256),
      planSha256: sha256(value.planSha256),
      daemonSha256: sha256(value.daemonSha256),
      pid: boundedInteger(value.pid, 1, 2147483647),
      imageId: imageId(value.imageId),
      nonce: value.nonce,
      targetId:
        value.targetId === null ? null : exactContainerId(value.targetId),
    },
  };
}

export async function recoverM9Owned(
  root: string,
  familyInput: unknown,
  file: string,
  runInput: unknown,
  approve: Approve,
  signal?: AbortSignal,
) {
  const family = m9Family(familyInput),
    runId = m9RunId(runInput);
  return withOwnedRun(root, async () => {
    const guard = await rootGuard(root),
      store = await privateStore(),
      prefix = m9Prefix(family) + runId;
    const intent = await receipt(store, prefix + "-intent.json", true);
    const observed = await receipt(store, prefix + "-target.json", false);
    if (
      !intent ||
      intent.value.targetId !== null ||
      (observed && observed.value.targetId === null)
    )
      throw Error("M9_RECOVERY_RECEIPT");
    const { targetId: _, ...base } = intent.value;
    if (observed) {
      const { targetId: __, ...other } = observed.value;
      if (digest(base) !== digest(other)) throw Error("M9_RECEIPT_MISMATCH");
    }
    const journal = await reviewM9Journal(
      guard.selected,
      family,
      runId,
      file,
      () => !signal?.aborted,
      guard,
    );
    const raw = await readLocalJson(guard.selected, file, 16384);
    const sourceSha256 = hash(raw.bytes);
    if (!journal.imageDigest || !journal.version)
      throw Error("M9_RECOVERY_PLAN");
    const compiled =
      family === "mongodb"
        ? compileMongoFixturePlan(raw.value)
        : compileSqlServerFixturePlan(raw.value);
    const policy =
      family === "mongodb"
        ? mongoRuntimePolicy(
            compiled.plan.version,
            journal.imageDigest,
            "topology" in compiled ? compiled.topology : "standalone",
          )
        : sqlServerRuntimePolicy(compiled.plan.version, journal.imageDigest);
    const planSha256 = digest({ sourceSha256, compiled, policy });
    if (
      base.runId !== runId ||
      base.projectSha256 !== hash(guard.selected) ||
      base.sourceSha256 !== sourceSha256 ||
      base.planSha256 !== planSha256 ||
      journal.planSha256 !== planSha256 ||
      journal.sourceSha256 !== sourceSha256 ||
      !journal.provisionAttempted ||
      journal.cleanup === "CLEANED" ||
      !processGone(base.pid) ||
      (journal.targetSha256 !== null &&
        (!observed || hash(observed.value.targetId!) !== journal.targetSha256))
    )
      throw Error("M9_RECOVERY_BLOCKED");
    const expiresAt = Date.now() + 60000;
    const active = async () => {
      if (signal?.aborted || Date.now() >= expiresAt || !processGone(base.pid))
        throw Error("M9_RECOVERY_STALE");
      await guard.verify();
      await verifyOwnedRun(guard.selected);
      if (
        hash((await readLocalJson(guard.selected, file, 16384)).bytes) !==
          sourceSha256 ||
        (
          await reviewM9Journal(
            guard.selected,
            family,
            runId,
            file,
            () => !signal?.aborted,
            guard,
          )
        ).chainSha256 !== journal.chainSha256 ||
        (await receipt(store, prefix + "-intent.json", true))?.sha256 !==
          intent.sha256 ||
        (await receipt(store, prefix + "-target.json", false))?.sha256 !==
          observed?.sha256
      )
        throw Error("M9_RECOVERY_STALE");
    };
    return withLocalDocker(async (run) => {
      const call: DockerCommand = async (args, timeout) => {
        await active();
        return run(
          args,
          Math.max(1, Math.min(timeout, expiresAt - Date.now())),
          undefined,
          signal,
        );
      };
      const daemon = async () => {
        const d = await daemonObservation(call);
        if (!d.ready || hash(d.id) !== base.daemonSha256)
          throw Error("M9_RECOVERY_DAEMON_CHANGED");
      };
      const discover = async () => {
        await daemon();
        const value = (
          await call(
            [
              "container",
              "ls",
              "-aq",
              "--no-trunc",
              "--filter",
              "label=com.armotusitio.persistivo.owner=" + base.nonce,
            ],
            5000,
          )
        ).trim();
        if (!value) return null;
        const id = exactContainerId(value);
        if (observed && id !== observed.value.targetId)
          throw Error("M9_RECOVERY_TARGET_CHANGED");
        const target = { id, imageId: base.imageId, nonce: base.nonce };
        const inspect = parseStrictJson(
          await call(["container", "inspect", id], 5000),
        );
        if (family === "mongodb")
          verifyMongoTarget(
            inspect,
            target,
            "topology" in compiled ? compiled.topology : "standalone",
          );
        else verifySqlServerTarget(inspect, target);
        return target;
      };
      const target = await discover();
      if (!target) throw Error("M9_RECOVERY_NO_OBSERVED_TARGET");
      const details = {
        runId,
        engine: family,
        action: "remove-exact-owned-container-no-volumes",
        targetSha256: hash(target.id),
        planSha256,
        receiptSha256: observed?.sha256 ?? intent.sha256,
        chainSha256: sha256(journal.chainSha256),
        expiresAt,
      };
      const approvalSha256 = digest(details);
      if (
        !(await approve({
          phase: "execute",
          digest: approvalSha256,
          details: structuredClone(details),
          expiresAt,
        }))
      )
        throw Error("M9_RECOVERY_DENIED");
      await active();
      if (digest(await discover()) !== digest(target))
        throw Error("M9_RECOVERY_TARGET_CHANGED");
      const attempt = await createCleanupAttempt(guard.selected, {
        runId,
        receiptSha256: details.receiptSha256,
        parentChainSha256: details.chainSha256,
        approvalSha256,
      });
      await attempt.remove(
        "container",
        hash(target.id),
        async () => {
          if (digest(await discover()) !== digest(target))
            throw Error("M9_RECOVERY_TARGET_CHANGED");
          await call(["container", "rm", "-f", target.id], 10000);
        },
        async () => (await discover()) === null,
      );
      if (await discover()) throw Error("M9_RECOVERY_RESIDUAL");
      const evidence = await attempt.finish(
        journal.targetSha256 === null ? "PARTIAL" : "CLEANED",
      );
      return {
        kind: "m9-owned-cleanup",
        family,
        runId,
        approvalSha256,
        ...evidence,
        residualUnknown: journal.targetSha256 === null,
        resumeAuthorized: false,
        release: "INCONCLUSIVE",
      };
    });
  });
}
