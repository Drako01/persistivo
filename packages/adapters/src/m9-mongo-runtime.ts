import { notifyM9Progress, type M9ProgressObserver } from "./m9-progress.js";
import { relationalFailure } from "../../core/src/relational-failure.js";
import { mongoObservationExpression } from "../../core/src/mongodb-observation.js";
import { randomBytes } from "node:crypto";
import { compileMongoFixturePlan } from "../../core/src/mongodb-plan.js";
import {
  exactRecord,
  boundedInteger,
} from "../../core/src/rehearsal-contract.js";
import {
  mongoRuntimePolicy,
  inspectMongoImage,
  mongoCreateArgs,
  verifyMongoTarget,
  verifyMongoLive,
  mongoShellArgs,
  mongoshFileProgram,
} from "../../core/src/mongodb-runtime-policy.js";
import { parseStrictJson } from "../../core/src/strict-json.js";
import { record, type OwnedTarget } from "../../core/src/docker-inspection.js";
import { withLocalDocker, type DockerCommand } from "./docker-local.js";
import { daemonObservation, hash } from "./runtime-preflight.js";
import { readLocalJson } from "./local-file.js";
import { rootGuard, publishRuntimeArtifact } from "./runtime-journal-store.js";
import { withOwnedRun, verifyOwnedRun } from "./owned-run.js";
import { ownedApproval } from "./owned-approval.js";
import { provisionOwnedTarget } from "./provision-owned-target.js";
import { ownedDisposable, useOwned } from "./runtime-authority.js";
import { privateStore } from "./workspace-owned-recovery.js";
import { publishPrivateReceipt } from "./private-receipt-publication.js";
import type { Approve } from "./runtime-qualification.js";
import { readOwnedArchive, writeOwnedArchive } from "./m9-native-archive.js";
import {
  runIndependentM9,
  transferReview,
  verifyTransfer,
  type TransferMode,
} from "./m9-independent.js";

const digest = (value: unknown) => hash(JSON.stringify(value));
const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
const role = "persistivo_runner";
const database = "persistivo_fixture";
const prefix = "PERSISTIVO_MONGO ";
const connect =
  'const conn = new Mongo("mongodb://127.0.0.1:27017/?directConnection=true&serverSelectionTimeoutMS=2000");';
const print = (expression: string) =>
  "print(" +
  JSON.stringify(prefix) +
  " + EJSON.stringify(" +
  expression +
  "));";
const resultOf = (output: string) => {
  const lines = output
    .trim()
    .split(/\r?\n/)
    .filter((line) => line.startsWith(prefix));
  if (lines.length !== 1 || lines[0]!.length > 16384)
    throw Error("MONGO_RESPONSE_INVALID");
  return record(parseStrictJson(lines[0]!.slice(prefix.length)));
};
const assertOk =
  'if (Number(result.ok) !== 1 || result.writeErrors?.length || result.writeConcernError) throw Error("MONGO_COMMAND_REJECTED");';
const auth = (name: string, password: string, dbName: string) =>
  "const session = conn.getDB(" +
  JSON.stringify(dbName) +
  ");" +
  "await session.auth(" +
  JSON.stringify(name) +
  "," +
  JSON.stringify(password) +
  ");";
function checkedCommand(command: object, password: string, field?: string) {
  // Only internally compiled commands are accepted by this module. Imported
  // scripts, URIs, operator names and credentials are never evaluated.
  const value = JSON.stringify(command);
  return (
    connect +
    auth(role, password, database) +
    "const command = EJSON.parse(" +
    JSON.stringify(value) +
    ");" +
    "if(command.insert){command.documents=command.documents.map(d=>({_id:Int32(d._id),amount:Int32(d.amount)}));}" +
    'if(command.update){for(const change of command.updates){if(Object.hasOwn(change.u.$set??{},"amount"))change.u.$set.amount=Int32(change.u.$set.amount);}}' +
    "const result = await session.runCommand(command);" +
    assertOk +
    (field === undefined
      ? print("{ok:1}")
      : print("{ok:1,value:" + mongoObservationExpression(field) + "}"))
  );
}

/** Fixed synthetic probe: no retries of writes, no user-provided commands.
 * A lost commit response is inconclusive; the caller cleans up only the exact owned target. */
function transactionProbeProgram(input: unknown, password: string) {
  const command = exactRecord(input, ["transactionProbe", "documents"]);
  if (
    command.transactionProbe !== "abort-and-commit" ||
    !Array.isArray(command.documents) ||
    command.documents.length !== 2
  )
    throw Error("MONGO_TRANSACTION_PROBE");
  const documents = command.documents.map((value) => {
    const row = exactRecord(value, ["_id", "amount"]);
    return {
      _id: boundedInteger(row._id, 1, 2),
      amount: boundedInteger(row.amount, 1, 10000),
    };
  });
  if (documents[0]!._id !== 1 || documents[1]!._id !== 2)
    throw Error("MONGO_TRANSACTION_PROBE");
  return (
    connect +
    auth(role, password, database) +
    "const expected=" +
    JSON.stringify(documents) +
    ";" +
    'const tx=conn.startSession();const collection=tx.getDatabase("persistivo_fixture").getCollection("orders");' +
    'const outside=session.getCollection("orders");' +
    'const verify=async(delta)=>{for(const d of expected){const row=await outside.findOne({_id:Int32(d._id)});if(!row||Number(row.amount)!==d.amount+delta)throw Error("MONGO_TRANSACTION_INVARIANT");}};' +
    'const mutate=async(delta)=>{for(const d of expected){const response=await collection.updateOne({_id:Int32(d._id)},{$set:{amount:Int32(d.amount+delta)}});if(response.matchedCount!==1||response.modifiedCount!==1)throw Error("MONGO_TRANSACTION_WRITE");}};' +
    'const options={readConcern:{level:"snapshot"},writeConcern:{w:"majority"}};' +
    "try{await verify(0);tx.startTransaction(options);await mutate(1);await tx.abortTransaction();await verify(0);" +
    "tx.startTransaction(options);await mutate(1);await tx.commitTransaction();await verify(1);" +
    "tx.startTransaction(options);await mutate(0);await tx.commitTransaction();await verify(0);}finally{await tx.endSession();}" +
    print("{ok:1}")
  );
}

async function runMongoFixture(
  root: string,
  file: string,
  imageDigest: string,
  approve: Approve,
  signal: AbortSignal | undefined,
  mode: TransferMode,
  observer?: M9ProgressObserver,
) {
  await verifyOwnedRun(root);
  const guard = await rootGuard(root);
  const raw = await readLocalJson(guard.selected, file, 16384);
  const compiled = compileMongoFixturePlan(raw.value);
  const policy = mongoRuntimePolicy(
    compiled.plan.version,
    imageDigest,
    compiled.topology,
  );
  const sourceSha256 = hash(raw.bytes);
  const planSha256 = digest({ sourceSha256, compiled, policy });
  verifyTransfer(mode, sourceSha256, planSha256);
  const transfer = transferReview(mode);
  const runId = randomBytes(16).toString("hex");
  const nonce = randomBytes(16).toString("hex");
  const deadline = mode.kind === "none" ? Date.now() + 300000 : mode.deadline;
  const active = async () => {
    if (signal?.aborted || Date.now() >= deadline)
      throw Error("MONGO_INTERRUPTED");
    await guard.verify();
    await verifyOwnedRun(guard.selected);
    if (
      hash((await readLocalJson(guard.selected, file, 16384)).bytes) !==
      sourceSha256
    )
      throw Error("MONGO_PLAN_CHANGED");
  };
  const review = ownedApproval(runId, deadline, approve, active);
  const privateReceipts = await privateStore();
  let seq = 0,
    previousSha256: string | null = null;
  const state: {
    result: "PASS" | "FAIL" | "BLOCKED" | "INCONCLUSIVE";
    cleanup: "NOT_REQUIRED" | "CLEANED" | "UNKNOWN";
  } = { result: "BLOCKED", cleanup: "NOT_REQUIRED" };
  let target: OwnedTarget | undefined;
  let attempted = false;
  let targetRecorded = false;
  let journalPersisted = true;
  let reason: ReturnType<typeof relationalFailure> | null = null;
  let transactionProbeObserved = false;
  const stages: {
    name: string;
    checks: {
      id: string;
      expected: number;
      actual: number;
      result: "PASS" | "FAIL";
    }[];
  }[] = [];
  const append = async (event: Record<string, unknown>) => {
    if (!journalPersisted || seq >= 128) throw Error("MONGO_JOURNAL_BLOCKED");
    try {
      const entry = {
        schemaVersion: 1,
        kind: "mongodb-owned-checkpoint",
        runId,
        seq: seq + 1,
        previousSha256,
        planSha256,
        at: new Date().toISOString(),
        event,
      };
      const bytes = JSON.stringify(entry) + "\n";
      await guard.verify();
      await verifyOwnedRun(guard.selected);
      await publishRuntimeArtifact(
        guard.selected,
        "m9-mongo-" + runId + "-" + String(seq + 1).padStart(3, "0") + ".json",
        bytes,
        guard,
      );
      previousSha256 = hash(bytes);
      seq++;
    } catch (error) {
      journalPersisted = false;
      throw error;
    }
    notifyM9Progress(observer, event, seq);
  };
  await append({
    phase: "review",
    sourceSha256,
    version: policy.version,
    imageDigest: policy.digest,
    topology: compiled.topology,
    ...transfer,
  });
  try {
    await withLocalDocker(async (run) => {
      const daemon = await daemonObservation(run);
      if (!daemon.ready) throw Error("MONGO_DAEMON_BLOCKED");
      const call: DockerCommand = async (args, timeout, input) => {
        await active();
        return run(
          args,
          Math.max(1, Math.min(timeout, deadline - Date.now())),
          input,
          signal,
        );
      };
      const inspect = async (t: OwnedTarget, transport: DockerCommand = call) =>
        parseStrictJson(await transport(["container", "inspect", t.id], 10000));
      const verify = async (
        t: OwnedTarget,
        running: boolean,
        transport: DockerCommand = call,
      ) => {
        const observed = await daemonObservation(transport);
        if (
          !observed.ready ||
          observed.id !== daemon.id ||
          verifyMongoTarget(
            await inspect(t, transport),
            t,
            compiled.topology,
          ) !== running
        )
          throw Error("MONGO_TARGET_CHANGED");
      };
      const image = inspectMongoImage(
        parseStrictJson(await call(["image", "inspect", policy.image], 10000)),
        policy,
      );
      const binding = {
        runId,
        projectSha256: hash(guard.selected),
        sourceSha256,
        planSha256,
        daemonSha256: hash(daemon.id),
        pid: process.pid,
        imageId: image,
        nonce,
      };
      try {
        const provisionApprovalSha256 = await review("provision", {
          engine: "mongodb",
          version: policy.version,
          imageDigest: policy.digest,
          imageId: image,
          planSha256,
          topology: compiled.topology,
          network: "none",
          cpu: 2,
          memoryMiB: 2048,
          syntheticOnly: true,
          ...transfer,
        });
        await append({
          phase: "provision-approved",
          approvalSha256: provisionApprovalSha256,
        });
        const t = await provisionOwnedTarget({
          imageId: image,
          nonce,
          intent: async () => {
            await publishPrivateReceipt(
              privateReceipts,
              "m9-mongo-" + runId + "-intent.json",
              JSON.stringify({ ...binding, targetId: null }) + "\n",
            );
            await append({ phase: "create-intent", imageSha256: hash(image) });
          },
          current: active,
          create: async () => {
            attempted = true;
            state.cleanup = "UNKNOWN";
            return call(
              mongoCreateArgs(image, nonce, compiled.topology),
              30000,
            );
          },
          observed: (owned) => {
            target = owned;
          },
          verify: (owned) => verify(owned, false),
          receipt: async (owned) => {
            await publishPrivateReceipt(
              privateReceipts,
              "m9-mongo-" + runId + "-target.json",
              JSON.stringify({ ...binding, targetId: owned.id }) + "\n",
            );
            await append({ phase: "created", targetSha256: hash(owned.id) });
            targetRecorded = true;
          },
        });
        if (
          mode.kind === "destination" &&
          hash(t.id) === mode.captured.binding.targetSha256
        )
          throw Error("M9_RESTORE_TARGET_REUSED");
        await call(["container", "start", t.id], 30000);
        await verify(t, true);
        const live = async () => {
          await verify(t, true);
          const shell = (code: string) =>
            call(["container", "exec", t.id, "/bin/sh", "-ec", code], 5000);
          verifyMongoLive(
            await shell("cat /proc/1/mountinfo"),
            await shell("ls -1 /sys/class/net"),
            await shell("cat /proc/1/status"),
            await shell(
              "cat /sys/fs/cgroup/cpu.max /sys/fs/cgroup/memory.max /sys/fs/cgroup/memory.swap.max /sys/fs/cgroup/pids.max",
            ),
          );
        };
        const authority = await ownedDisposable(digest(t), live);
        const archiveCall: DockerCommand = (args, timeout, input) =>
          useOwned(authority, digest(t), () => call(args, timeout, input));
        const shell = (script: string) =>
          useOwned(authority, digest(t), async () =>
            resultOf(
              await call(
                mongoShellArgs(t.id),
                15000,
                mongoshFileProgram(script),
              ),
            ),
          );
        let ready = false;
        for (let i = 0; i < 20; i++) {
          await active();
          try {
            const observed = await shell(
              connect +
                'const result=await conn.getDB("admin").runCommand({ping:1});' +
                assertOk +
                print("{ok:1}"),
            );
            if (observed.ok === 1) {
              ready = true;
              break;
            }
          } catch {
            await active();
            await pause(500);
          }
        }
        if (!ready) throw Error("MONGO_READY_BLOCKED");
        const executionApprovalSha256 = await review("execute", {
          engine: "mongodb",
          targetSha256: hash(t.id),
          planSha256,
          sourceSha256,
          fixtureSha256: digest(compiled.setup),
          phases:
            mode.kind === "destination"
              ? ["restore"]
              : ["setup", "up", "down", "forward"],
          topology: compiled.topology,
          independentRestore: mode.kind !== "none",
          ...transfer,
        });
        await append({
          phase: "execute-approved",
          approvalSha256: executionApprovalSha256,
        });
        // Random disposable credentials are stdin only, never command args or evidence.
        const adminPassword = randomBytes(32).toString("hex");
        const runnerPassword = randomBytes(32).toString("hex");
        const bootstrap =
          connect +
          'const admin=conn.getDB("admin");' +
          'let result=await admin.runCommand({createUser:"persistivo_bootstrap",pwd:' +
          JSON.stringify(adminPassword) +
          ',roles:[{role:"userAdminAnyDatabase",db:"admin"}]});' +
          assertOk +
          'await admin.auth("persistivo_bootstrap",' +
          JSON.stringify(adminPassword) +
          ");" +
          "result=await conn.getDB(" +
          JSON.stringify(database) +
          ").runCommand({createUser:" +
          JSON.stringify(role) +
          ",pwd:" +
          JSON.stringify(runnerPassword) +
          ',roles:[{role:"readWrite",db:' +
          JSON.stringify(database) +
          '},{role:"dbAdmin",db:' +
          JSON.stringify(database) +
          "}]});" +
          assertOk +
          print("{ok:1}");
        await append({ phase: "bootstrap-intent" });
        if (compiled.topology === "single-node-replica") {
          const initiated = await shell(
            connect +
              'const result=await conn.getDB("admin").runCommand({replSetInitiate:{_id:"persistivo_rs",members:[{_id:0,host:"localhost:27017"}]}});' +
              assertOk +
              print("{ok:1}"),
          );
          if (initiated.ok !== 1) throw Error("MONGO_REPLICA_INIT");
          let primary = false;
          for (let i = 0; i < 30; i++) {
            await active();
            const observed = await shell(
              connect +
                'const result=await conn.getDB("admin").runCommand({hello:1});' +
                assertOk +
                print(
                  "{ok:1,primary:result.isWritablePrimary===true,set:result.setName,hosts:result.hosts}",
                ),
            );
            if (
              observed.primary === true &&
              observed.set === "persistivo_rs" &&
              JSON.stringify(observed.hosts) === '["localhost:27017"]'
            ) {
              primary = true;
              break;
            }
            await pause(500);
          }
          if (!primary) throw Error("MONGO_REPLICA_NOT_PRIMARY");
        }
        if ((await shell(bootstrap)).ok !== 1)
          throw Error("MONGO_BOOTSTRAP_BLOCKED");
        const identity = await shell(
          connect +
            auth(role, runnerPassword, database) +
            "const result=await session.runCommand({connectionStatus:1});" +
            assertOk +
            "const build=await session.runCommand({buildInfo:1});" +
            print(
              "{ok:1,version:build.version,users:result.authInfo.authenticatedUsers,roles:result.authInfo.authenticatedUserRoles}",
            ),
        );
        if (
          identity.ok !== 1 ||
          identity.version !== policy.version ||
          !Array.isArray(identity.users) ||
          identity.users.length !== 1 ||
          record(identity.users[0]).user !== role ||
          record(identity.users[0]).db !== database ||
          !Array.isArray(identity.roles) ||
          identity.roles.length !== 2 ||
          !identity.roles.every((raw) => {
            const value = record(raw);
            return (
              value.db === database &&
              (value.role === "readWrite" || value.role === "dbAdmin")
            );
          }) ||
          new Set(identity.roles.map((raw) => record(raw).role)).size !== 2
        )
          throw Error("MONGO_ROLE_OR_VERSION_MISMATCH");
        await append({
          phase: "bootstrap-observed",
          roleVerified: true,
          versionVerified: true,
        });
        const nativeTool = async (tool: "mongodump" | "mongorestore") => {
          if (!/^[a-f0-9]{64}$/.test(runnerPassword))
            throw Error("M9_CREDENTIAL_FORMAT");
          const config = "/tmp/persistivo-tool.yml";
          const script =
            "umask 077; set -C; cat > " +
            config +
            "; trap 'rm -f " +
            config +
            "' EXIT; exec_tool=/usr/bin/" +
            tool +
            '; test -x "$exec_tool"; "$exec_tool" --config=' +
            config +
            " --host 127.0.0.1 --port 27017 --username persistivo_runner --authenticationDatabase persistivo_fixture" +
            (tool === "mongodump"
              ? " --db persistivo_fixture --collection orders --archive=/tmp/persistivo-fixture.archive --gzip"
              : " --nsInclude=persistivo_fixture.orders --archive=/tmp/persistivo-fixture.archive --gzip --stopOnError");
          await archiveCall(
            ["container", "exec", "-i", t.id, "/bin/sh", "-ec", script],
            45000,
            "password: " + JSON.stringify(runnerPassword) + "\n",
          );
        };
        if (mode.kind === "destination") {
          const archive = mode.captured.archive;
          await append({
            phase: "restore-intent",
            archiveSha256: archive.sha256,
          });
          await writeOwnedArchive(archiveCall, t.id, "mongodb", archive);
          await nativeTool("mongorestore");
          await append({
            phase: "restore-observed",
            archiveSha256: archive.sha256,
          });
        }
        const phasePlans =
          mode.kind === "destination"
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
        state.result = "INCONCLUSIVE";
        for (const phase of phasePlans) {
          const stage: (typeof stages)[number] = {
            name: phase.name,
            checks: [],
          };
          stages.push(stage);
          for (const [i, command] of phase.commands.entries()) {
            await active();
            const statementSha256 = digest(command);
            await append({
              phase: "statement-intent",
              stage: phase.name,
              ordinal: i + 1,
              statementSha256,
            });
            const probe =
              "transactionProbe" in command &&
              command.transactionProbe === "abort-and-commit";
            const program = probe
              ? transactionProbeProgram(command, runnerPassword)
              : checkedCommand(command, runnerPassword);
            if ((await shell(program)).ok !== 1)
              throw Error("MONGO_COMMAND_FAILED");
            await append({
              phase: "statement-observed",
              stage: phase.name,
              ordinal: i + 1,
              statementSha256,
            });
            if (probe) transactionProbeObserved = true;
          }
          for (const check of phase.checks) {
            await active();
            const response = await shell(
              checkedCommand(check.command, runnerPassword, check.field),
            );
            if (
              response.ok !== 1 ||
              typeof response.value !== "number" ||
              !Number.isSafeInteger(response.value)
            )
              throw Error("MONGO_CHECK_INVALID");
            const outcome = response.value === check.expected ? "PASS" : "FAIL";
            const observation = {
              id: check.id,
              expected: check.expected,
              actual: response.value,
              result: outcome,
            } as const;
            stage.checks.push(observation);
            await append({
              phase: "check-observed",
              stage: phase.name,
              ...observation,
            });
          }
          if (
            phase.name === "setup" &&
            stage.checks.some((check) => check.result === "FAIL")
          ) {
            state.result = "BLOCKED";
            break;
          }
        }
        if (state.result !== "BLOCKED")
          state.result = stages.every((stage) =>
            stage.checks.every((check) => check.result === "PASS"),
          )
            ? "PASS"
            : "FAIL";
        if (mode.kind === "origin" && state.result === "PASS") {
          state.result = "INCONCLUSIVE";
          await append({ phase: "backup-intent" });
          await nativeTool("mongodump");
          const archive = await readOwnedArchive(archiveCall, t.id, "mongodb");
          try {
            await append({
              phase: "backup-observed",
              archiveSha256: archive.sha256,
              bytes: archive.bytes.length,
            });
            mode.capture({
              archive,
              binding: { sourceSha256, planSha256, targetSha256: hash(t.id) },
            });
          } catch (error) {
            archive.bytes.fill(0);
            throw error;
          }
          state.result = "PASS";
        }
      } finally {
        // Cleanup is restricted to the exact freshly observed target. Unknown
        // create results are retained in the private intent, never retried.
        if (target) {
          try {
            await guard.verify();
            await verifyOwnedRun(guard.selected);
            const observed = await daemonObservation(run);
            if (!observed.ready || observed.id !== daemon.id)
              throw Error("MONGO_DAEMON_CHANGED");
            const current = verifyMongoTarget(
              await inspect(target, run),
              target,
              compiled.topology,
            );
            if (current)
              await run(["container", "stop", "--time", "2", target.id], 10000);
            await verify(target, false, run);
            await run(["container", "rm", target.id], 10000);
            const remaining = await run(
              [
                "container",
                "ls",
                "-a",
                "--no-trunc",
                "--filter",
                "id=" + target.id,
                "--format",
                "{{.ID}}",
              ],
              10000,
            );
            if (remaining.trim()) throw Error("MONGO_CLEANUP_UNVERIFIED");
            const finalDaemon = await daemonObservation(run);
            if (!finalDaemon.ready || finalDaemon.id !== daemon.id)
              throw Error("MONGO_DAEMON_CHANGED");
            state.cleanup = targetRecorded ? "CLEANED" : "UNKNOWN";
          } catch (error) {
            state.cleanup = "UNKNOWN";
            reason = relationalFailure(error);
          }
        } else if (attempted) state.cleanup = "UNKNOWN";
      }
    });
  } catch (error) {
    reason = relationalFailure(error);
    state.result =
      reason === "APPROVAL_DENIED" && !attempted ? "BLOCKED" : "INCONCLUSIVE";
  }
  if (state.cleanup === "UNKNOWN" || signal?.aborted || !journalPersisted)
    state.result = "INCONCLUSIVE";
  if (signal?.aborted) reason = "INTERRUPTED";
  else if (!journalPersisted) reason = "JOURNAL";
  else if (state.cleanup === "UNKNOWN" && !reason) reason = "UNCERTAIN";
  try {
    await append({
      phase: "terminal",
      result: state.result,
      cleanup: state.cleanup,
      cancelled: signal?.aborted === true,
      reason,
    });
  } catch {
    state.result = "INCONCLUSIVE";
    reason = "JOURNAL";
  }
  return {
    kind: "mongodb-owned-rehearsal",
    runId,
    planSha256,
    sourceSha256,
    version: policy.version,
    result: state.result,
    cleanup: state.cleanup,
    reason,
    journalPersisted,
    stages,
    topology: compiled.topology,
    transactionProbeObserved,
    independentRestore: false,
    release: "INCONCLUSIVE",
    executable: false,
  };
}

export function rehearseMongoFixture(
  root: string,
  file: string,
  imageDigest: string,
  approve: Approve,
  signal?: AbortSignal,
  observer?: M9ProgressObserver,
) {
  return withOwnedRun(root, () =>
    runMongoFixture(
      root,
      file,
      imageDigest,
      approve,
      signal,
      { kind: "none" },
      observer,
    ),
  );
}
export function rehearseMongoFixtureIndependent(
  root: string,
  file: string,
  imageDigest: string,
  approve: Approve,
  signal?: AbortSignal,
  observer?: M9ProgressObserver,
) {
  return withOwnedRun(root, () =>
    runIndependentM9(
      (mode) =>
        runMongoFixture(
          root,
          file,
          imageDigest,
          approve,
          signal,
          mode,
          observer,
        ),
      signal,
    ),
  );
}
