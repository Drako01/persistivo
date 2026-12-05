import { parseEnterprisePortfolio } from "../../core/src/enterprise-intelligence.js";
import { verifyOrganizationPolicy } from "./enterprise-policy.js";
import { parseM9Source } from "../../core/src/m9-source-contract.js";
import { parseMongoFixturePlan } from "../../core/src/mongodb-plan.js";
import { parseSqlServerFixturePlan } from "../../core/src/sqlserver-fixture-plan.js";
import { parseFrameworkPhaseSelection } from "./framework-phase-review.js";
import { parseEngineFramework } from "./engine-framework.js";
import { parseSourceProfile } from "./postgres-source.js";
import { parseServerSource } from "./server-source.js";
import { createHash, randomBytes } from "node:crypto";
import { link, lstat, open, realpath, unlink } from "node:fs/promises";
import { join } from "node:path";
import { parseEngineProjectConfig } from "../../core/src/engine-project-config.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { rootGuard } from "./runtime-journal-store.js";
import { localPath } from "./local-path.js";

export const engineConfigFilename = "persistivo-engine.json";
/** Explicit create-only publication. No replacement of project or runtime files. */
export async function saveNewEngineConfiguration(
  root: string,
  input: unknown,
  current: () => boolean = () => true,
) {
  return saveNewReviewedConfiguration(
    root,
    engineConfigFilename,
    parseEngineProjectConfig(input, true),
    current,
  );
}
export async function saveNewReviewedConfiguration(
  root: string,
  file:
    | "persistivo-engine.json"
    | "postgres-source.json"
    | "server-source.json"
    | "framework.json"
    | "framework-phases.json"
    | "m9-source.json"
    | "mongo-plan.json"
    | "sqlserver-plan.json"
    | "organization-policy.json"
    | "enterprise-portfolio.json",
  config: unknown,
  current: () => boolean = () => true,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
  verifyInputs?: () => Promise<void>,
) {
  if (
    ![
      "persistivo-engine.json",
      "postgres-source.json",
      "server-source.json",
      "framework.json",
      "framework-phases.json",
      "m9-source.json",
      "mongo-plan.json",
      "sqlserver-plan.json",
      "organization-policy.json",
      "enterprise-portfolio.json",
    ].includes(file)
  )
    throw Error("INVALID_CONFIG_NAME");
  if (file === "persistivo-engine.json") parseEngineProjectConfig(config, true);
  else if (file === "postgres-source.json") parseSourceProfile(config);
  else if (file === "framework.json") parseEngineFramework(config);
  else if (file === "framework-phases.json") {
    if (!parseFrameworkPhaseSelection(config).bound)
      throw Error("FRAMEWORK_PHASE_BINDING");
  } else if (file === "m9-source.json") parseM9Source(config);
  else if (file === "mongo-plan.json") parseMongoFixturePlan(config);
  else if (file === "sqlserver-plan.json") parseSqlServerFixturePlan(config);
  else if (file === "organization-policy.json")
    verifyOrganizationPolicy(config);
  else if (file === "enterprise-portfolio.json")
    config = parseEnterprisePortfolio(config);
  else parseServerSource(config);
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("ENGINE_CONFIG_ROOT_MISMATCH");
  const syncDirectory = async () => {
    if (process.platform !== "linux") return;
    const directory = await open(guard.selected, "r");
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
  };
  const bytes =
      (file === "enterprise-portfolio.json"
        ? JSON.stringify(config)
        : JSON.stringify(config, null, 2)) + "\n",
    sha256 = createHash("sha256").update(bytes).digest("hex");
  const temp = join(
    guard.selected,
    ".persistivo-config-" + randomBytes(16).toString("hex") + ".tmp",
  );
  const maxBytes =
    file === "enterprise-portfolio.json"
      ? 1024 * 1024
      : file === "framework.json" || file === "framework-phases.json"
        ? 262144
        : 16384;
  if (Buffer.byteLength(bytes) > maxBytes) throw Error("CONFIG_BYTE_LIMIT");
  const target = join(guard.selected, file);
  await guard.verify();
  if (!current()) throw Error("ENGINE_CONFIG_CANCELLED");
  const handle = await open(temp, "wx", 0o600);
  const identity = await handle.stat({ bigint: true });
  try {
    try {
      await handle.writeFile(bytes, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    const verifyTemp = async () => {
      await guard.verify();
      const named = await lstat(temp, { bigint: true });
      if (
        !named.isFile() ||
        named.isSymbolicLink() ||
        (await realpath(temp)) !== temp
      )
        throw Error("ENGINE_CONFIG_TEMP_CHANGED");
      const check = await open(temp, "r");
      try {
        const actual = await check.stat({ bigint: true });
        if (
          !actual.isFile() ||
          !actual.ino ||
          actual.dev !== identity.dev ||
          actual.ino !== identity.ino ||
          actual.size !== BigInt(Buffer.byteLength(bytes)) ||
          (process.platform !== "win32" &&
            (actual.dev !== named.dev || actual.ino !== named.ino))
        )
          throw Error("ENGINE_CONFIG_TEMP_CHANGED");
      } finally {
        await check.close();
      }
      if (
        createHash("sha256")
          .update(await readBounded(temp, maxBytes))
          .digest("hex") !== sha256
      )
        throw Error("ENGINE_CONFIG_TEMP_CHANGED");
      await guard.verify();
    };
    await verifyTemp();
    if (!current()) throw Error("ENGINE_CONFIG_CANCELLED");
    await verifyInputs?.();
    await verifyTemp();
    if (!current()) throw Error("ENGINE_CONFIG_CANCELLED");
    await link(temp, target);
    const written = await readLocalJson(guard.selected, file, maxBytes);
    if (createHash("sha256").update(written.bytes).digest("hex") !== sha256)
      throw Error("ENGINE_CONFIG_PUBLISH_CHANGED");
    await syncDirectory();
    await guard.verify();
    return { file, sha256, created: true as const };
  } finally {
    // Never remove a file whose identity cannot still be established.
    await guard.verify();
    const cleanup = await open(temp, "r");
    try {
      const s = await cleanup.stat({ bigint: true });
      if (
        !s.isFile() ||
        !s.ino ||
        s.dev !== identity.dev ||
        s.ino !== identity.ino
      )
        throw Error("ENGINE_CONFIG_TEMP_RESIDUAL");
    } finally {
      await cleanup.close();
    }
    if ((await lstat(temp)).isSymbolicLink() || (await realpath(temp)) !== temp)
      throw Error("ENGINE_CONFIG_TEMP_RESIDUAL");
    await unlink(temp);
    await syncDirectory();
  }
}
