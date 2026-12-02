import { createHash } from "node:crypto";
import {
  config,
  image,
  daemon,
  imageInfo,
  container,
  liveMounts,
  liveStatus,
} from "./runtime-test-fixtures.mjs";
import { splitRecoveryBudget } from "../dist/packages/core/src/independent-recovery-contract.js";
import { runtimeTmpfs } from "../dist/packages/core/src/runtime-contract.js";
import {
  fixtureProgram,
  startupCommand,
} from "../dist/packages/adapters/src/postgres-runtime-program.js";
import { independentProgram } from "../dist/packages/adapters/src/independent-backup-program.js";
export const ids = { origin: "1".repeat(64), destination: "2".repeat(64) };
export const archive = Buffer.from("PGDMPsynthetic archive").toString("base64");
export const archiveSha256 = createHash("sha256")
  .update(Buffer.from(archive, "base64"))
  .digest("hex");
export const snapshot = {
  rows: [
    [1, 10, "synthetic"],
    [2, 20, "synthetic"],
    [3, 30, "fixed"],
    [4, 40, "fixed"],
  ],
  columns: [
    ["id", "integer", "NO"],
    ["amount", "integer", "NO"],
    ["reference", "text", "NO"],
  ],
  constraints: ["CHECK ((amount >= 0))", "PRIMARY KEY (id)"],
};
export function independentMock(options = {}) {
  const c = splitRecoveryBudget(config),
    calls = [],
    reviews = [],
    targets = new Map();
  let creates = 0;
  const run = async (args, timeout, input) => {
    calls.push({ args: [...args], hasInput: input !== undefined });
    if (timeout < 1 || timeout > 60000) throw Error("INVALID_TIMEOUT");
    if (args[0] === "info") return JSON.stringify(daemon());
    if (args[0] === "image") return JSON.stringify(imageInfo());
    if (args[1] === "create") {
      const side = creates++ === 0 ? "origin" : "destination";
      if (options.unknownCreate === side) throw Error("CANARY_CREATE");
      const id =
          options.sameTarget && side === "destination" ? ids.origin : ids[side],
        nonce = args[args.indexOf("--label") + 1].split("=")[1];
      if (!targets.has(id))
        targets.set(id, {
          side,
          nonce,
          running: false,
          removed: false,
          written: false,
        });
      return id;
    }
    const id =
        args[1] === "rm" ? args[3] : args[2] === "-i" ? args[3] : args[2],
      t = targets.get(id);
    if (args[1] === "ls") {
      const target = targets.get(args.at(-1).slice(3));
      return target && !target.removed ? args.at(-1).slice(3) : "";
    }
    if (!t || t.removed) throw Error("MISSING_TARGET");
    if (args[1] === "inspect") {
      const d = container(
        options.wrongOwner === t.side ? "e".repeat(64) : t.nonce,
        t.running,
      );
      d[0].Id = id;
      d[0].Config.Cmd = ["-ec", startupCommand(c)];
      Object.assign(d[0].HostConfig, {
        Tmpfs: runtimeTmpfs(c),
        NanoCpus: c.budgets.cpuMillis * 1000000,
        Memory: c.budgets.memoryMiB * 1048576,
        MemorySwap: c.budgets.memoryMiB * 1048576,
      });
      return JSON.stringify(d);
    }
    if (args[1] === "start") {
      t.running = true;
      return id;
    }
    if (args[1] === "rm") {
      if (options.cleanupError === t.side) throw Error("CANARY_CLEANUP");
      t.removed = true;
      return id;
    }
    if (args[1] !== "exec") throw Error("UNEXPECTED_COMMAND");
    const argv = args.slice(args[2] === "-i" ? 4 : 3),
      [exe, first] = argv;
    if (exe === "pg_isready") return "";
    if (exe === "cat" && first === "/proc/self/mountinfo") return liveMounts;
    if (exe === "ls") return options.badNetwork === t.side ? "eth0\nlo" : "lo";
    if (exe === "cat" && first === "/proc/self/status") return liveStatus;
    if (exe === "cat" && first === "/sys/fs/cgroup/cpu.max")
      return "50000 100000\n268435456\n0\n64\n";
    if (exe === "readlink")
      return (
        first.split("/").at(-1) +
        ":[" +
        (options.sharedNamespace || t.side === "origin" ? 111 : 222) +
        "]"
      );
    if (exe === "psql") {
      const sql = argv.at(-1);
      if (sql.startsWith("SELECT current_setting")) return "160004||20000|3000";
      if (sql === independentProgram.snapshot)
        return JSON.stringify(
          options.badSnapshot === t.side ? { ...snapshot, rows: [] } : snapshot,
        );
      if (sql === independentProgram.role) {
        if (t.side !== "destination") throw Error("ROLE_WRONG_TARGET");
        return "";
      }
      const step = fixtureProgram.find((s) => s.sql === sql);
      if (step && t.side === "origin") return step.expected;
    }
    if (exe === "pg_dump" && t.side === "origin") return "";
    if (exe === "base64" && t.side === "origin")
      return options.badArchive ? "not base64" : archive;
    if (exe === "/bin/sh" && t.side === "destination") {
      if (input !== archive) throw Error("INVALID_TRANSFER");
      t.written = true;
      return "";
    }
    if (exe === "sha256sum")
      return (
        (options.digestMismatch === t.side ? "f".repeat(64) : archiveSha256) +
        "  /tmp/persistivo-independent.dump\n"
      );
    if (exe === "pg_restore" && t.side === "destination" && t.written) {
      if (options.restoreError) throw Error("CANARY_RESTORE");
      return "";
    }
    throw Error("UNEXPECTED_COMMAND");
  };
  const approve = async (review) => {
    reviews.push(review);
    return options.deny !== review.phase;
  };
  return {
    run,
    calls,
    reviews,
    approve,
    guard: { current: async () => !options.stale, cancelled: () => false },
  };
}
