import { declaredPostgres } from "./migrations.js";

export const rehearsalPolicyVersion = "1.0.0";
export function exactRecord(
  value: unknown,
  keys: readonly string[],
): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    throw new Error("INVALID_PLAN_RECORD");
  const r = value as Record<string, unknown>;
  if (
    Object.keys(r).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(r, k))
  )
    throw new Error("INVALID_PLAN_FIELDS");
  return r;
}
export function boundedInteger(
  value: unknown,
  min: number,
  max: number,
): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    throw new Error("INVALID_PLAN_LIMIT");
  return value;
}
export function sha256(value: unknown): string {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value))
    throw new Error("INVALID_PLAN_DIGEST");
  return value;
}
export function syntheticFixture(value: unknown) {
  const f = exactRecord(value, [
    "kind",
    "fixtureVersion",
    "seed",
    "rows",
    "profile",
  ]);
  if (
    f.kind !== "synthetic" ||
    f.fixtureVersion !== 1 ||
    f.profile !== "orders-edge-cases"
  )
    throw new Error("UNSUPPORTED_FIXTURE");
  return {
    kind: "synthetic" as const,
    fixtureVersion: 1 as const,
    seed: boundedInteger(f.seed, 0, 4294967295),
    rows: boundedInteger(f.rows, 8, 10000),
    profile: "orders-edge-cases" as const,
  };
}
export function parseCommerceFixtureSpec(input: unknown) {
  const r = exactRecord(input, [
    "schemaVersion",
    "seed",
    "rows",
    "clock",
    "profile",
  ]);
  if (
    r.schemaVersion !== 1 ||
    (r.profile !== "commerce" && r.profile !== "duplicate-reference") ||
    typeof r.clock !== "string" ||
    !/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/.test(r.clock)
  )
    throw Error("RELATIONAL_FIXTURE_INVALID");
  const time = new Date(r.clock);
  if (!Number.isFinite(time.getTime()) || time.toISOString() !== r.clock)
    throw Error("RELATIONAL_FIXTURE_CLOCK");
  return {
    schemaVersion: 1 as const,
    seed: boundedInteger(r.seed, 0, 4294967295),
    rows: boundedInteger(r.rows, 8, 20),
    clock: r.clock,
    profile: r.profile,
  };
}
export function parseRehearsalConfig(input: unknown) {
  const r = exactRecord(input, [
    "schemaVersion",
    "kind",
    "engine",
    "imageDigest",
    "fixture",
    "budgets",
    "isolation",
    "cleanup",
    ...(input &&
    typeof input === "object" &&
    Object.hasOwn(input, "commerceFixture")
      ? ["commerceFixture"]
      : []),
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "offline-rehearsal-draft" ||
    r.cleanup !== "owned-only-explicit"
  )
    throw new Error("INVALID_REHEARSAL_CONFIG");
  const e = exactRecord(r.engine, ["family", "version"]);
  if (
    e.family !== "postgresql" ||
    typeof e.version !== "string" ||
    !/^(14|15|16|17|18)\.\d{1,3}$/.test(e.version)
  )
    throw new Error("INVALID_REHEARSAL_ENGINE");
  const version = declaredPostgres(e.version).version;
  if (
    typeof r.imageDigest !== "string" ||
    !/^sha256:[a-f0-9]{64}$/.test(r.imageDigest)
  )
    throw new Error("IMAGE_DIGEST_REQUIRED");
  const b = exactRecord(r.budgets, [
    "cpuMillis",
    "memoryMiB",
    "diskMiB",
    "runSeconds",
    "statementSeconds",
    "lockSeconds",
  ]);
  const budgets = {
    cpuMillis: boundedInteger(b.cpuMillis, 100, 2000),
    memoryMiB: boundedInteger(b.memoryMiB, 128, 2048),
    diskMiB: boundedInteger(b.diskMiB, 128, 4096),
    runSeconds: boundedInteger(b.runSeconds, 10, 600),
    statementSeconds: boundedInteger(b.statementSeconds, 1, 60),
    lockSeconds: boundedInteger(b.lockSeconds, 1, 10),
  };
  if (
    budgets.lockSeconds > budgets.statementSeconds ||
    budgets.statementSeconds > budgets.runSeconds
  )
    throw new Error("INVALID_TIMEOUT_ORDER");
  const i = exactRecord(r.isolation, [
    "localOnly",
    "network",
    "hostMounts",
    "privileged",
    "dockerSocket",
    "publishPorts",
    "imagePull",
  ]);
  if (
    i.localOnly !== true ||
    i.network !== "none" ||
    i.hostMounts !== false ||
    i.privileged !== false ||
    i.dockerSocket !== false ||
    i.publishPorts !== false ||
    i.imagePull !== false
  )
    throw new Error("ISOLATION_POLICY_BLOCKED");
  return {
    schemaVersion: 1 as const,
    kind: "offline-rehearsal-draft" as const,
    engine: { family: "postgresql" as const, version },
    imageDigest: r.imageDigest,
    fixture: syntheticFixture(r.fixture),
    ...(Object.hasOwn(r, "commerceFixture")
      ? { commerceFixture: parseCommerceFixtureSpec(r.commerceFixture) }
      : {}),
    budgets,
    isolation: {
      localOnly: true as const,
      network: "none" as const,
      hostMounts: false as const,
      privileged: false as const,
      dockerSocket: false as const,
      publishPorts: false as const,
      imagePull: false as const,
    },
    cleanup: "owned-only-explicit" as const,
  };
}
export type RehearsalConfig = ReturnType<typeof parseRehearsalConfig>;

// Offline product classification never promotes an unverified request into a writable target.
export function classifyEnvironment(request: unknown) {
  const r = exactRecord(request, ["kind"]);
  if (r.kind === "offline")
    return {
      kind: "offline",
      network: false,
      writes: false,
      verdict: "INCONCLUSIVE",
    } as const;
  if (r.kind === "source-read-only")
    return {
      kind: "source-read-only",
      network: false,
      writes: false,
      verdict: "BLOCKED",
      reason: "SOURCE_CONNECTOR_UNQUALIFIED",
    } as const;
  if (r.kind === "owned-disposable")
    return {
      kind: "owned-disposable",
      network: false,
      writes: false,
      verdict: "BLOCKED",
      reason: "RUNTIME_ISOLATION_UNVERIFIED",
    } as const;
  throw new Error("UNSUPPORTED_ENVIRONMENT");
}
