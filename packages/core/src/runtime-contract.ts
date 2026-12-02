import { parseRehearsalConfig, sha256 } from "./rehearsal-contract.js";

export const runtimePolicyVersion = "postgres16-linux-probe-v2";
export const dataMount = "/var/lib/postgresql/data";
export const socketMount = "/run/postgresql";
export const tmpMount = "/tmp";
export const runtimeMounts = [dataMount, socketMount, tmpMount] as const;
export function runtimeConfig(input: unknown) {
  const config = parseRehearsalConfig(input);
  if (!/^16\.(0|[1-9]\d?)$/.test(config.engine.version))
    throw new Error("RUNTIME_ENGINE_UNSUPPORTED");
  if (config.budgets.memoryMiB < 256 || config.budgets.diskMiB < 128)
    throw new Error("RUNTIME_BUDGET_UNSUPPORTED");
  return config;
}
export type RuntimeConfig = ReturnType<typeof runtimeConfig>;
export function runtimeImage(config: RuntimeConfig) {
  return "docker.io/library/postgres@" + config.imageDigest;
}
export function runtimeTmpfs(config: RuntimeConfig) {
  const mount = (size: number) =>
    "rw,noexec,nosuid,nodev,size=" + size + "m,uid=999,gid=999,mode=0700";
  return {
    [dataMount]: mount(config.budgets.diskMiB - 32),
    [socketMount]: mount(8),
    [tmpMount]: mount(8),
  };
}
export function exactContainerId(value: unknown) {
  return sha256(value);
}
export function imageId(value: unknown) {
  if (typeof value !== "string" || !/^sha256:[a-f0-9]{64}$/.test(value))
    throw new Error("INVALID_IMAGE_ID");
  return value;
}
export function versionNumber(config: RuntimeConfig) {
  return 160000 + Number(config.engine.version.split(".")[1]);
}
