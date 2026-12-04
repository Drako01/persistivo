import {
  parseWorkspaceCompensation,
  type WorkspaceCompensation,
} from "./m4-workspace-compensation.js";
import {
  compilePostgresInvariantChecks,
  type CompiledCheck,
} from "./relational-plan.js";
import { exactRecord } from "./rehearsal-contract.js";
import { declaredPostgres } from "./migrations.js";
export type ProjectConfig = {
  schemaVersion: 1;
  engine: "postgresql";
  version: string;
  directory: string;
  mode: "offline";
  integrity?: {
    up: CompiledCheck[];
    down?: CompiledCheck[];
    forward?: CompiledCheck[];
    policy?: unknown;
    downPolicy?: unknown;
    forwardPolicy?: unknown;
    compensation?: WorkspaceCompensation;
  };
};
export function parseProjectConfig(input: unknown): ProjectConfig {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input))
  )
    throw new Error("INVALID_CONFIG");
  const row = input as Record<string, unknown>;
  const keys = [
    "schemaVersion",
    "engine",
    "version",
    "directory",
    "mode",
    ...(Object.hasOwn(row, "integrity") ? ["integrity"] : []),
  ];
  if (
    Object.keys(row).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(row, k))
  )
    throw new Error("INVALID_CONFIG_FIELDS");
  if (
    row.schemaVersion !== 1 ||
    row.engine !== "postgresql" ||
    row.mode !== "offline" ||
    typeof row.version !== "string" ||
    typeof row.directory !== "string" ||
    !/^[a-zA-Z0-9_-]{1,80}$/.test(row.directory)
  )
    throw new Error("INVALID_CONFIG");
  declaredPostgres(row.version);
  let integrity: ProjectConfig["integrity"];
  if (row.integrity !== undefined) {
    if (!row.integrity || typeof row.integrity !== "object")
      throw Error("INVALID_POSTGRES_INTEGRITY");
    const recovery =
      Object.hasOwn(row.integrity, "down") ||
      Object.hasOwn(row.integrity, "forward");
    const spec = exactRecord(row.integrity, [
      "schemaVersion",
      "up",
      ...(recovery ? ["down", "forward"] : []),
      ...["policy", "downPolicy", "forwardPolicy", "compensation"].filter((k) =>
        Object.hasOwn(row.integrity as object, k),
      ),
    ]);
    if (
      spec.schemaVersion !== 1 ||
      (!recovery &&
        (Object.hasOwn(spec, "downPolicy") ||
          Object.hasOwn(spec, "forwardPolicy"))) ||
      (Object.hasOwn(spec, "compensation") && !Object.hasOwn(spec, "policy"))
    )
      throw Error("INVALID_POSTGRES_INTEGRITY");
    integrity = {
      up: compilePostgresInvariantChecks(spec.up),
      ...(Object.hasOwn(spec, "policy") ? { policy: spec.policy } : {}),
      ...(Object.hasOwn(spec, "downPolicy")
        ? { downPolicy: spec.downPolicy }
        : {}),
      ...(Object.hasOwn(spec, "forwardPolicy")
        ? { forwardPolicy: spec.forwardPolicy }
        : {}),
      ...(Object.hasOwn(spec, "compensation")
        ? { compensation: parseWorkspaceCompensation(spec.compensation) }
        : {}),
      ...(recovery
        ? {
            down: compilePostgresInvariantChecks(spec.down),
            forward: compilePostgresInvariantChecks(spec.forward),
          }
        : {}),
    };
  }
  return {
    schemaVersion: 1,
    engine: "postgresql",
    version: row.version,
    directory: row.directory,
    mode: "offline",
    ...(integrity ? { integrity } : {}),
  };
}
