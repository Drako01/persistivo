import { createHash } from "node:crypto";
import { readLocalJson } from "./local-file.js";
import {
  runtimeConfig,
  runtimeImage,
  runtimePolicyVersion,
  type RuntimeConfig,
} from "../../core/src/runtime-contract.js";
import {
  inspectDaemon,
  inspectImage,
} from "../../core/src/docker-inspection.js";
import { parseStrictJson } from "../../core/src/strict-json.js";
import { withLocalDocker, type DockerCommand } from "./docker-local.js";
export const hash = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export async function daemonObservation(run: DockerCommand, timeout = 10000) {
  return inspectDaemon(
    parseStrictJson(await run(["info", "--format", "{{json .}}"], timeout)),
  );
}
export async function imageObservation(
  run: DockerCommand,
  config: RuntimeConfig,
  timeout = 10000,
) {
  return inspectImage(
    parseStrictJson(
      await run(["image", "inspect", runtimeImage(config)], timeout),
    ),
    config,
  );
}
export async function probeRuntime(run: DockerCommand, config: RuntimeConfig) {
  const daemon = await daemonObservation(run);
  if (!daemon.ready) return { ready: false, daemon, image: null };
  const image = await imageObservation(run, config);
  return { ready: image.ready, daemon, image };
}
export async function loadRuntimeConfig(root: string, file: string) {
  const raw = await readLocalJson(root, file, 16384);
  return { config: runtimeConfig(raw.value), configSha256: hash(raw.bytes) };
}
export async function runtimePreflight(root: string, file: string) {
  const { config, configSha256 } = await loadRuntimeConfig(root, file);
  const base = {
    kind: "runtime-preflight" as const,
    policyVersion: runtimePolicyVersion,
    configSha256,
    version: config.engine.version,
    verdict: "BLOCKED" as const,
    executable: false as const,
  };
  try {
    const probe = await withLocalDocker((run) => probeRuntime(run, config));
    const checks = [
      ...Object.values(probe.daemon.checks),
      ...Object.values(probe.image?.checks ?? {}),
    ];
    return {
      ...base,
      readyForReview: probe.ready,
      checks: checks.length,
      passed: checks.filter(Boolean).length,
      reason: probe.ready
        ? "QUALIFICATION_REQUIRED"
        : "PREFLIGHT_POLICY_BLOCKED",
    };
  } catch {
    return {
      ...base,
      readyForReview: false,
      checks: 0,
      passed: 0,
      reason: "LOCAL_RUNTIME_UNAVAILABLE",
    };
  }
}
