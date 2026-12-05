import { opendir } from "node:fs/promises";
import {
  compileMongoFixturePlan,
  mongoTopology,
} from "../../core/src/mongodb-plan.js";
import { compileSqlServerFixturePlan } from "../../core/src/sqlserver-fixture-plan.js";
import { mongoRuntimePolicy } from "../../core/src/mongodb-runtime-policy.js";
import { sqlServerRuntimePolicy } from "../../core/src/sqlserver-runtime-policy.js";
import {
  exactRecord,
  sha256,
  boundedInteger,
} from "../../core/src/rehearsal-contract.js";
import { readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { hash } from "./runtime-preflight.js";
import { localPath } from "./local-path.js";

export type M9Family = "mongodb" | "sqlserver";
export function m9Family(value: unknown): M9Family {
  if (value !== "mongodb" && value !== "sqlserver")
    throw Error("M9_ENGINE_INVALID");
  return value;
}
export function m9RunId(value: unknown) {
  if (typeof value !== "string" || !/^[a-f0-9]{32}$/.test(value))
    throw Error("M9_RUN_ID_INVALID");
  return value;
}
export const m9Prefix = (family: M9Family) =>
  family === "mongodb" ? "m9-mongo-" : "m9-mssql-";
const stages = ["setup", "up", "down", "forward", "restore"];
const phaseKeys: Readonly<Record<string, readonly string[]>> = {
  review: ["sourceSha256", "version", "imageDigest"],
  "provision-approved": ["approvalSha256"],
  "create-intent": ["imageSha256"],
  created: ["targetSha256"],
  "execute-approved": ["approvalSha256"],
  "bootstrap-intent": [],
  "bootstrap-observed": ["roleVerified", "versionVerified"],
  "restore-intent": ["archiveSha256"],
  "restore-observed": ["archiveSha256"],
  "backup-intent": [],
  "backup-observed": ["archiveSha256", "bytes"],
  "statement-intent": ["stage", "ordinal", "statementSha256"],
  "statement-observed": ["stage", "ordinal", "statementSha256"],
  "check-observed": ["stage", "id", "expected", "actual", "result"],
  terminal: ["result", "cleanup", "cancelled"],
};
const checkIds = [
  "row-count",
  "amount-sum",
  "missing-currency",
  "currency-column",
  "nullable-currency",
  "currency-index",
  "currency-validator",
  "invalid-amount",
  "invalid-currency",
  "key-value-mismatch",
];
function validateEvent(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("M9_EVENT_INVALID");
  const phase = (input as Record<string, unknown>).phase;
  if (typeof phase !== "string" || !Object.hasOwn(phaseKeys, phase))
    throw Error("M9_EVENT_INVALID");
  const transferFields =
    phase === "review" && Object.hasOwn(input, "transfer")
      ? ["transfer", "archiveSha256", "originTargetSha256"]
      : [];
  const topologyFields =
    phase === "review" && Object.hasOwn(input, "topology") ? ["topology"] : [];
  const reasonFields =
    phase === "terminal" && Object.hasOwn(input, "reason") ? ["reason"] : [];
  const event = exactRecord(input, [
    "phase",
    ...phaseKeys[phase]!,
    ...transferFields,
    ...topologyFields,
    ...reasonFields,
  ]);
  if (
    reasonFields.length &&
    event.reason !== null &&
    (typeof event.reason !== "string" ||
      ![
        "UNSUPPORTED",
        "STALE",
        "APPROVAL_DENIED",
        "INTERRUPTED",
        "IDENTITY",
        "TLS",
        "AUTH",
        "PRIVILEGES",
        "CONNECTION",
        "CLIENT",
        "INTEGRITY",
        "JOURNAL",
        "UNCERTAIN",
        "BLOCKED",
      ].includes(event.reason))
  )
    throw Error("M9_EVENT_REASON");
  if (topologyFields.length) mongoTopology(event.topology);
  if (transferFields.length) {
    if (
      typeof event.transfer !== "string" ||
      !["none", "origin", "destination"].includes(event.transfer)
    )
      throw Error("M9_TRANSFER_INVALID");
    if (event.transfer === "destination") {
      sha256(event.archiveSha256);
      sha256(event.originTargetSha256);
    } else if (
      event.archiveSha256 !== null ||
      event.originTargetSha256 !== null
    )
      throw Error("M9_TRANSFER_INVALID");
  }
  for (const [key, value] of Object.entries(event)) {
    if (
      key.endsWith("Sha256") &&
      !(phase === "review" && transferFields.includes(key) && value === null)
    )
      sha256(value);
    else if (key === "bytes") boundedInteger(value, 1, 16 * 1024 * 1024);
    else if (
      key === "imageDigest" &&
      (typeof value !== "string" || !/^sha256:[a-f0-9]{64}$/.test(value))
    )
      throw Error("M9_EVENT_DIGEST");
    else if (
      key === "version" &&
      (typeof value !== "string" ||
        !/^(?:8\.0\.\d{1,3}|16\.0\.\d{1,6}\.\d{1,5})$/.test(value))
    )
      throw Error("M9_EVENT_VERSION");
    else if (
      key === "stage" &&
      (typeof value !== "string" || !stages.includes(value))
    )
      throw Error("M9_EVENT_STAGE");
    else if (key === "ordinal") boundedInteger(value, 1, 100);
    else if (
      key === "id" &&
      (typeof value !== "string" || !checkIds.includes(value))
    )
      throw Error("M9_EVENT_CHECK");
    else if (key === "expected" || key === "actual")
      boundedInteger(value, 0, Number.MAX_SAFE_INTEGER);
    else if (
      key === "result" &&
      (typeof value !== "string" ||
        !["PASS", "FAIL", "BLOCKED", "INCONCLUSIVE"].includes(value))
    )
      throw Error("M9_EVENT_RESULT");
    else if (
      key === "cleanup" &&
      (typeof value !== "string" ||
        !["CLEANED", "UNKNOWN", "NOT_REQUIRED"].includes(value))
    )
      throw Error("M9_EVENT_CLEANUP");
    else if (key === "cancelled" && typeof value !== "boolean")
      throw Error("M9_EVENT_CANCELLED");
  }
  if (
    phase === "bootstrap-observed" &&
    (event.roleVerified !== true || event.versionVerified !== true)
  )
    throw Error("M9_EVENT_BOOTSTRAP");
  if (
    phase === "check-observed" &&
    event.result !== (event.actual === event.expected ? "PASS" : "FAIL")
  )
    throw Error("M9_CHECK_MISMATCH");
  return event;
}
export async function reviewM9Journal(
  root: string,
  familyInput: unknown,
  runInput: unknown,
  planFile?: string,
  current: () => boolean = () => true,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  if (!current()) throw Error("M9_JOURNAL_CANCELLED");
  const family = m9Family(familyInput),
    runId = m9RunId(runInput),
    guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("M9_JOURNAL_ROOT_CHANGED");
  const active = async () => {
    if (!current()) throw Error("M9_JOURNAL_CANCELLED");
    await guard.verify();
  };
  const prefix = m9Prefix(family) + runId + "-";
  const inventory = async () => {
    const files: string[] = [];
    let scanned = 0;
    for await (const item of await opendir(guard.selected)) {
      if (!current()) throw Error("M9_JOURNAL_CANCELLED");
      if (++scanned > 10000) throw Error("M9_JOURNAL_ROOT_LIMIT");
      if (!item.name.startsWith(prefix)) continue;
      if (
        !item.isFile() ||
        item.isSymbolicLink() ||
        !/^\d{3}\.json$/.test(item.name.slice(prefix.length))
      )
        throw Error("M9_JOURNAL_ENTRY_INVALID");
      files.push(item.name);
      if (files.length > 128) throw Error("M9_JOURNAL_LIMIT");
    }
    return files.sort();
  };
  await active();
  const files = await inventory();
  await active();
  const planInput =
    planFile === undefined
      ? null
      : await readLocalJson(guard.selected, planFile, 16384);
  const records = new Map<string, string>();
  const trace: {
    seq: number;
    at: string;
    phase: string;
    stage: string | null;
    ordinal: number | null;
    statementSha256: string | null;
    checkId: string | null;
    expected: number | null;
    actual: number | null;
    result: string | null;
  }[] = [];
  let totalBytes = 0;
  let boundStages:
    | {
        name: string;
        commands: readonly unknown[];
        checks: readonly { id: string; expected: number }[];
      }[]
    | null = null;
  if (!files.length) throw Error("M9_JOURNAL_MISSING");
  let previousSha256: string | null = null,
    planSha256: string | null = null,
    sourceSha256: string | null = null,
    targetSha256: string | null = null,
    imageDigest: string | null = null,
    version: string | null = null;
  let terminal: Record<string, unknown> | null = null;
  let intents = 0,
    observed = 0,
    checks = 0,
    failed = 0,
    started = false;
  let pending: Record<string, unknown> | null = null;
  let lastTime = 0;
  let topology: ReturnType<typeof mongoTopology> = "standalone";
  let transfer = "none",
    archiveSha256: string | null = null,
    originTargetSha256: string | null = null;
  let backupState: 0 | 1 | 2 = 0;
  let activeStages = stages.slice(0, 4);
  const prelude = [
    "review",
    "provision-approved",
    "create-intent",
    "created",
    ...(family === "sqlserver"
      ? ["bootstrap-intent", "execute-approved"]
      : ["execute-approved", "bootstrap-intent"]),
    "bootstrap-observed",
  ];
  let preludeIndex = 0,
    stageIndex = 0,
    ordinal = 0,
    setupFailed = false;
  const stageChecks = new Set<string>();
  const expectedChecks = (index: number) =>
    family === "mongodb"
      ? [
          "row-count",
          "missing-currency",
          "amount-sum",
          "currency-index",
          "currency-validator",
          "invalid-amount",
          "invalid-currency",
          "key-value-mismatch",
        ]
      : transfer !== "destination" && index % 2 === 0
        ? ["row-count", "amount-sum", "key-value-mismatch", "currency-column"]
        : [
            "row-count",
            "amount-sum",
            "key-value-mismatch",
            "missing-currency",
            "nullable-currency",
            "currency-index",
          ];
  const completeStage = () =>
    ordinal >=
      (family === "mongodb" &&
      topology === "single-node-replica" &&
      transfer !== "destination" &&
      stageIndex === 0
        ? 3
        : 1) &&
    expectedChecks(stageIndex).every((id) => stageChecks.has(id)) &&
    (!boundStages ||
      ordinal ===
        (transfer === "destination"
          ? 1
          : boundStages[stageIndex]!.commands.length));
  for (const [i, file] of files.entries()) {
    if (file !== prefix + String(i + 1).padStart(3, "0") + ".json" || terminal)
      throw Error("M9_JOURNAL_SEQUENCE");
    await active();
    const raw = await readLocalJson(guard.selected, file, 65536);
    totalBytes += raw.bytes.length;
    if (totalBytes > 5 * 1024 * 1024) throw Error("M9_JOURNAL_LIMIT");
    records.set(file, hash(raw.bytes));
    const entry = exactRecord(raw.value, [
      "schemaVersion",
      "kind",
      "runId",
      "seq",
      "previousSha256",
      "planSha256",
      "at",
      "event",
    ]);
    const parsedPlan = sha256(entry.planSha256);
    if (
      entry.schemaVersion !== 1 ||
      entry.kind !== family + "-owned-checkpoint" ||
      entry.runId !== runId ||
      entry.seq !== i + 1 ||
      entry.previousSha256 !== previousSha256 ||
      (planSha256 !== null && planSha256 !== parsedPlan) ||
      typeof entry.at !== "string"
    )
      throw Error("M9_JOURNAL_BINDING");
    const date = new Date(entry.at),
      time = date.getTime();
    if (
      !Number.isFinite(time) ||
      date.toISOString() !== entry.at ||
      time < lastTime
    )
      throw Error("M9_JOURNAL_TIME");
    lastTime = time;
    planSha256 = parsedPlan;
    const event = validateEvent(entry.event);
    trace.push({
      seq: i + 1,
      at: entry.at,
      phase: String(event.phase),
      stage: typeof event.stage === "string" ? event.stage : null,
      ordinal: typeof event.ordinal === "number" ? event.ordinal : null,
      statementSha256:
        typeof event.statementSha256 === "string"
          ? event.statementSha256
          : null,
      checkId: typeof event.id === "string" ? event.id : null,
      expected: typeof event.expected === "number" ? event.expected : null,
      actual: typeof event.actual === "number" ? event.actual : null,
      result: typeof event.result === "string" ? event.result : null,
    });
    if (i === 0) {
      if (event.phase !== "review") throw Error("M9_JOURNAL_REVIEW");
      sourceSha256 = sha256(event.sourceSha256);
      imageDigest = String(event.imageDigest);
      version = String(event.version);
      if (
        !(
          family === "mongodb" ? /^8\.0\.\d{1,3}$/ : /^16\.0\.\d{1,6}\.\d{1,5}$/
        ).test(version)
      )
        throw Error("M9_EVENT_VERSION");
      if (event.transfer !== undefined) transfer = String(event.transfer);
      if (event.topology !== undefined) {
        if (family !== "mongodb") throw Error("M9_JOURNAL_TOPOLOGY");
        topology = mongoTopology(event.topology);
      }
      if (planInput) {
        const compiled =
          family === "mongodb"
            ? compileMongoFixturePlan(planInput.value)
            : compileSqlServerFixturePlan(planInput.value);
        const policy =
          family === "mongodb"
            ? mongoRuntimePolicy(compiled.plan.version, imageDigest, topology)
            : sqlServerRuntimePolicy(compiled.plan.version, imageDigest);
        if ("topology" in compiled && compiled.topology !== topology)
          throw Error("M9_JOURNAL_TOPOLOGY");
        if (
          sourceSha256 !== hash(planInput.bytes) ||
          version !== compiled.plan.version ||
          planSha256 !==
            hash(JSON.stringify({ sourceSha256, compiled, policy }))
        )
          throw Error("M9_JOURNAL_PLAN_BINDING");
        boundStages =
          transfer === "destination"
            ? [{ name: "restore", commands: [], checks: compiled.afterChecks }]
            : [
                {
                  name: "setup",
                  commands: compiled.setup,
                  checks: compiled.beforeChecks,
                },
                {
                  name: "up",
                  commands: compiled.up,
                  checks: compiled.afterChecks,
                },
                {
                  name: "down",
                  commands: compiled.down,
                  checks: compiled.beforeChecks,
                },
                {
                  name: "forward",
                  commands: compiled.forward,
                  checks: compiled.afterChecks,
                },
              ];
      }
      if (transfer === "destination") {
        archiveSha256 = sha256(event.archiveSha256);
        originTargetSha256 = sha256(event.originTargetSha256);
        activeStages = ["restore"];
        prelude.splice(
          family === "sqlserver" ? prelude.length - 1 : prelude.length,
          0,
          "restore-intent",
          "restore-observed",
        );
      }
    } else if (event.phase === "review") throw Error("M9_JOURNAL_REVIEW");
    if (event.phase !== "terminal") {
      if (preludeIndex < prelude.length) {
        if (event.phase !== prelude[preludeIndex++])
          throw Error("M9_JOURNAL_PRELUDE");
        if (
          event.phase === "restore-intent" ||
          event.phase === "restore-observed"
        ) {
          if (
            event.archiveSha256 !== archiveSha256 ||
            !targetSha256 ||
            targetSha256 === originTargetSha256
          )
            throw Error("M9_RESTORE_BINDING");
          if (event.phase === "restore-observed") {
            ordinal = 1;
            observed++;
          } else intents++;
        }
      } else if (
        event.phase === "backup-intent" ||
        event.phase === "backup-observed"
      ) {
        if (
          transfer !== "origin" ||
          stageIndex !== activeStages.length - 1 ||
          !completeStage() ||
          failed ||
          pending
        )
          throw Error("M9_BACKUP_ORDER");
        if (event.phase === "backup-intent") {
          if (backupState !== 0) throw Error("M9_BACKUP_ORDER");
          backupState = 1;
        } else {
          if (backupState !== 1) throw Error("M9_BACKUP_ORDER");
          backupState = 2;
          archiveSha256 = sha256(event.archiveSha256);
        }
      } else {
        if (
          backupState !== 0 ||
          (transfer === "destination" && event.phase !== "check-observed")
        )
          throw Error("M9_JOURNAL_STAGE_ORDER");
        if (
          ![
            "statement-intent",
            "statement-observed",
            "check-observed",
          ].includes(String(event.phase))
        )
          throw Error("M9_JOURNAL_PRELUDE");
        if (event.stage !== activeStages[stageIndex]) {
          if (
            stageIndex >= activeStages.length - 1 ||
            !completeStage() ||
            pending ||
            setupFailed ||
            event.stage !== activeStages[stageIndex + 1] ||
            event.phase !== "statement-intent"
          )
            throw Error("M9_JOURNAL_STAGE_ORDER");
          stageIndex++;
          ordinal = 0;
          stageChecks.clear();
        }
        if (event.phase === "statement-intent") {
          if (stageChecks.size || event.ordinal !== ordinal + 1)
            throw Error("M9_JOURNAL_ORDINAL");
          if (boundStages) {
            const commands = boundStages[stageIndex]!.commands;
            if (
              ordinal >= commands.length ||
              event.statementSha256 !== hash(JSON.stringify(commands[ordinal]))
            )
              throw Error("M9_JOURNAL_STATEMENT_BINDING");
          }
          ordinal++;
        }
        if (event.phase === "check-observed") {
          const id = String(event.id);
          if (
            !ordinal ||
            !expectedChecks(stageIndex).includes(id) ||
            stageChecks.has(id)
          )
            throw Error("M9_JOURNAL_CHECK_ORDER");
          if (boundStages) {
            const check = boundStages[stageIndex]!.checks.find(
              (c) => c.id === id,
            );
            if (
              !check ||
              check.expected !== event.expected ||
              ordinal !==
                (transfer === "destination"
                  ? 1
                  : boundStages[stageIndex]!.commands.length)
            )
              throw Error("M9_JOURNAL_CHECK_BINDING");
          }
          stageChecks.add(id);
        }
      }
    }
    if (event.phase === "create-intent") started = true;
    if (event.phase === "created") {
      if (!started || targetSha256 !== null) throw Error("M9_JOURNAL_TARGET");
      targetSha256 = sha256(event.targetSha256);
    }
    if (event.phase === "statement-intent") {
      if (pending || !targetSha256) throw Error("M9_JOURNAL_STATEMENT");
      pending = event;
      intents++;
    }
    if (event.phase === "statement-observed") {
      if (
        !pending ||
        event.stage !== pending.stage ||
        event.ordinal !== pending.ordinal ||
        event.statementSha256 !== pending.statementSha256
      )
        throw Error("M9_JOURNAL_STATEMENT");
      pending = null;
      observed++;
    }
    if (event.phase === "check-observed") {
      if (pending || !targetSha256) throw Error("M9_JOURNAL_CHECK");
      checks++;
      if (event.result === "FAIL") {
        failed++;
        if (event.stage === "setup") setupFailed = true;
      }
    }
    if (event.phase === "terminal") {
      if (
        event.result === "PASS" &&
        (event.reason != null ||
          pending ||
          failed ||
          !checks ||
          !targetSha256 ||
          event.cleanup !== "CLEANED" ||
          event.cancelled !== false ||
          preludeIndex !== prelude.length ||
          stageIndex !== activeStages.length - 1 ||
          !completeStage() ||
          (transfer === "origin" && backupState !== 2))
      )
        throw Error("M9_JOURNAL_TERMINAL");
      if (
        (event.cleanup === "NOT_REQUIRED" && started) ||
        (event.cleanup === "CLEANED" && !targetSha256)
      )
        throw Error("M9_JOURNAL_CLEANUP_BINDING");
      terminal = event;
    }
    previousSha256 = hash(raw.bytes);
  }
  for (const [file, digest] of records) {
    await active();
    if (
      hash((await readLocalJson(guard.selected, file, 65536)).bytes) !== digest
    )
      throw Error("M9_JOURNAL_CHANGED");
  }
  if (JSON.stringify(await inventory()) !== JSON.stringify(files))
    throw Error("M9_JOURNAL_CHANGED");
  if (
    planFile !== undefined &&
    planInput &&
    !(await readLocalJson(guard.selected, planFile, 16384)).bytes.equals(
      planInput.bytes,
    )
  )
    throw Error("M9_JOURNAL_PLAN_BINDING");
  await active();
  return {
    kind: "m9-journal-review",
    family,
    runId,
    planSha256,
    sourceSha256,
    imageDigest,
    version,
    targetSha256,
    topology: family === "mongodb" ? topology : null,
    transfer,
    archiveSha256,
    originTargetSha256,
    backupObserved: backupState === 2,
    chainSha256: previousSha256,
    records: files.length,
    intents,
    observed,
    checks,
    failed,
    trace,
    pendingStatement: pending !== null,
    cancelled: terminal?.cancelled === true,
    provisionAttempted: started,
    claimedResult: terminal?.result ?? "INCONCLUSIVE",
    cleanup: terminal?.cleanup ?? "UNKNOWN",
    reason: terminal?.reason ?? null,
    complete: terminal !== null,
    planBound: boundStages !== null,
    provenance: "local-unverified",
    release: "INCONCLUSIVE",
    executable: false,
  };
}

/** Independent restore evidence is an exact pair of local journal chains.
 * A structurally consistent pair is still unsigned and cannot authorize release. */
export async function reviewM9RestorePair(
  root: string,
  familyInput: unknown,
  originInput: unknown,
  destinationInput: unknown,
  planFile: string,
  current: () => boolean = () => true,
) {
  if (!current()) throw Error("M9_JOURNAL_CANCELLED");
  const family = m9Family(familyInput),
    originId = m9RunId(originInput),
    destinationId = m9RunId(destinationInput);
  if (originId === destinationId) throw Error("M9_RESTORE_TARGET_REUSED");
  const guard = await rootGuard(root);
  const origin = await reviewM9Journal(
    guard.selected,
    family,
    originId,
    planFile,
    current,
    guard,
  );
  const destination = await reviewM9Journal(
    guard.selected,
    family,
    destinationId,
    planFile,
    current,
    guard,
  );
  const checks = [
    {
      id: "distinct-targets",
      passed:
        !!origin.targetSha256 &&
        !!destination.targetSha256 &&
        origin.targetSha256 !== destination.targetSha256,
    },
    {
      id: "plan-binding",
      passed:
        origin.planBound &&
        destination.planBound &&
        origin.planSha256 === destination.planSha256 &&
        origin.sourceSha256 === destination.sourceSha256,
    },
    {
      id: "profile-binding",
      passed:
        origin.version === destination.version &&
        origin.imageDigest === destination.imageDigest &&
        origin.topology === destination.topology,
    },
    {
      id: "archive-binding",
      passed:
        origin.transfer === "origin" &&
        destination.transfer === "destination" &&
        origin.backupObserved &&
        !!origin.archiveSha256 &&
        origin.archiveSha256 === destination.archiveSha256 &&
        destination.originTargetSha256 === origin.targetSha256,
    },
    {
      id: "origin-terminal",
      passed:
        origin.complete &&
        origin.claimedResult === "PASS" &&
        origin.cleanup === "CLEANED" &&
        !origin.cancelled,
    },
    {
      id: "destination-terminal",
      passed:
        destination.complete &&
        destination.claimedResult === "PASS" &&
        destination.cleanup === "CLEANED" &&
        !destination.cancelled,
    },
    {
      id: "temporal-order",
      passed:
        origin.complete &&
        Date.parse(origin.trace.at(-1)!.at) <=
          Date.parse(destination.trace[0]!.at),
    },
  ];
  await guard.verify();
  const a = await reviewM9Journal(
    guard.selected,
    family,
    originId,
    planFile,
    current,
    guard,
  );
  const b = await reviewM9Journal(
    guard.selected,
    family,
    destinationId,
    planFile,
    current,
    guard,
  );
  if (
    a.chainSha256 !== origin.chainSha256 ||
    b.chainSha256 !== destination.chainSha256
  )
    throw Error("M9_JOURNAL_CHANGED");
  await guard.verify();
  return {
    kind: "m9-restore-pair-review",
    family,
    originRunId: originId,
    destinationRunId: destinationId,
    originChainSha256: origin.chainSha256,
    destinationChainSha256: destination.chainSha256,
    planSha256: origin.planSha256,
    archiveSha256: origin.archiveSha256,
    checks,
    consistent: checks.every((c) => c.passed),
    verdict: "INCONCLUSIVE",
    provenance: "local-unverified",
    release: "INCONCLUSIVE",
    executable: false,
  };
}
