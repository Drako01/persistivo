import { runtimeConfig, type RuntimeConfig } from "./runtime-contract.js";
export const independentPolicy = "postgres16-independent-recovery-v1";
export const archiveMaxBytes = 384 * 1024;
export function splitRecoveryBudget(input: unknown): RuntimeConfig {
  const c = runtimeConfig(input);
  const budgets = {
    ...c.budgets,
    cpuMillis: Math.floor(c.budgets.cpuMillis / 2),
    memoryMiB: Math.floor(c.budgets.memoryMiB / 2),
    diskMiB: Math.floor(c.budgets.diskMiB / 2),
  };
  return runtimeConfig({ ...c, budgets });
}
export const namespaces = ["net", "pid", "ipc", "mnt"] as const;
export function parseNamespace(raw: string, kind: (typeof namespaces)[number]) {
  const v = raw.trim();
  if (!new RegExp("^" + kind + ":\\[[1-9][0-9]{0,19}\\]$").test(v))
    throw new Error("INVALID_NAMESPACE");
  return v;
}
export function distinctNamespaces(a: readonly string[], b: readonly string[]) {
  if (a.length !== namespaces.length || b.length !== namespaces.length)
    return false;
  try {
    return namespaces.every(
      (kind, i) => parseNamespace(a[i]!, kind) !== parseNamespace(b[i]!, kind),
    );
  } catch {
    return false;
  }
}
export const independentPhases = [
  "preflight",
  "provision-review",
  "create-origin",
  "create-destination",
  "execute-review",
  "start-origin",
  "start-destination",
  "namespace-isolation",
  "fixture",
  "origin-snapshot",
  "dump",
  "read-archive",
  "write-archive",
  "verify-archive",
  "restore-role",
  "restore",
  "destination-snapshot",
  "compare",
  "completed",
] as const;
export type IndependentPhase = (typeof independentPhases)[number];
