import {
  exactRecord,
  sha256,
  boundedInteger,
  parseRehearsalConfig,
} from "./rehearsal-contract.js";

export function parseTargetIdentity(value: unknown) {
  const r = exactRecord(value, [
    "kind",
    "containerId",
    "imageId",
    "planSha256",
    "ownerNonceSha256",
    "engineVersion",
  ]);
  if (
    r.kind !== "owned-disposable" ||
    typeof r.engineVersion !== "string" ||
    !/^(14|15|16|17|18)\.\d{1,3}$/.test(r.engineVersion)
  )
    throw new Error("INVALID_TARGET_KIND");
  if (typeof r.imageId !== "string" || !/^sha256:[a-f0-9]{64}$/.test(r.imageId))
    throw new Error("INVALID_TARGET_IMAGE");
  return {
    kind: "owned-disposable" as const,
    containerId: sha256(r.containerId),
    imageId: r.imageId,
    planSha256: sha256(r.planSha256),
    ownerNonceSha256: sha256(r.ownerNonceSha256),
    engineVersion: r.engineVersion,
  };
}
// Imported claims never attest a running resource. No authorization or cleanup capability is produced.
export function inspectDeclaredTarget(
  expectedInput: unknown,
  actualInput: unknown,
) {
  const expected = parseTargetIdentity(expectedInput);
  const a = exactRecord(actualInput, [
    "identity",
    "local",
    "network",
    "hostMounts",
    "privileged",
    "dockerSocket",
    "publishedPorts",
    "cpuMillis",
    "memoryMiB",
    "diskMiB",
  ]);
  const actual = parseTargetIdentity(a.identity);
  const reasons: string[] = [];
  for (const key of [
    "containerId",
    "imageId",
    "planSha256",
    "ownerNonceSha256",
    "engineVersion",
  ] as const)
    if (expected[key] !== actual[key])
      reasons.push("IDENTITY_MISMATCH_" + key.toUpperCase());
  if (a.local !== true) reasons.push("REMOTE_CONTEXT");
  if (a.network !== "none") reasons.push("NETWORK_NOT_ISOLATED");
  for (const [key, reason] of [
    ["hostMounts", "HOST_MOUNTS"],
    ["privileged", "PRIVILEGED"],
    ["dockerSocket", "DOCKER_SOCKET"],
    ["publishedPorts", "PUBLISHED_PORTS"],
  ] as const)
    if (a[key] !== false) reasons.push(reason);
  for (const [key, max] of [
    ["cpuMillis", 2000],
    ["memoryMiB", 2048],
    ["diskMiB", 4096],
  ] as const) {
    try {
      boundedInteger(a[key], 1, max);
    } catch {
      reasons.push("INVALID_" + key.toUpperCase());
    }
  }
  return {
    kind: "declared-target-inspection" as const,
    declaredMatch: reasons.length === 0,
    reasons: [...reasons, "EXTERNAL_CLAIMS_UNVERIFIED"],
    verdict: "BLOCKED" as const,
    executable: false as const,
    cleanupAuthorized: false as const,
  };
}

/** Compare claims against the exact draft binding and its resource ceilings, not actual Docker state. */
export function inspectDeclaredTargetForPlan(
  configInput: unknown,
  planDigest: unknown,
  expectedInput: unknown,
  actualInput: unknown,
) {
  const config = parseRehearsalConfig(configInput),
    planSha256 = sha256(planDigest);
  const expected = parseTargetIdentity(expectedInput);
  const inspected = inspectDeclaredTarget(expected, actualInput);
  const a = exactRecord(actualInput, [
    "identity",
    "local",
    "network",
    "hostMounts",
    "privileged",
    "dockerSocket",
    "publishedPorts",
    "cpuMillis",
    "memoryMiB",
    "diskMiB",
  ]);
  const reasons = inspected.reasons.filter(
    (r) => r !== "EXTERNAL_CLAIMS_UNVERIFIED",
  );
  if (expected.planSha256 !== planSha256) reasons.push("PLAN_BINDING_MISMATCH");
  if (expected.engineVersion !== config.engine.version)
    reasons.push("PLAN_ENGINE_MISMATCH");
  for (const key of ["cpuMillis", "memoryMiB", "diskMiB"] as const) {
    try {
      boundedInteger(a[key], 1, config.budgets[key]);
    } catch {
      reasons.push("PLAN_BUDGET_EXCEEDED_" + key.toUpperCase());
    }
  }
  // Image manifest digest and local image ID differ; no equivalence is inferred.
  return {
    ...inspected,
    declaredMatch: reasons.length === 0,
    reasons: [
      ...reasons,
      "IMAGE_MANIFEST_BINDING_UNVERIFIED",
      "EXTERNAL_CLAIMS_UNVERIFIED",
    ],
  };
}
