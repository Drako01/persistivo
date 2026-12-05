import { readLocalJson, readBounded } from "./local-file.js";
import { checkedPath } from "./framework-analysis.js";
import { rootGuard } from "./runtime-journal-store.js";
import { hash } from "./runtime-preflight.js";
import { parseEngineFramework } from "./engine-framework.js";
import { exactRecord } from "../../core/src/rehearsal-contract.js";
import { limits } from "../../core/src/migrations.js";
import {
  compareNativeVersions,
  nativeVersion,
} from "../../core/src/native-framework.js";
import { gooseVersion } from "../../core/src/goose-native.js";
import { parseNativeRevisionPhases } from "../../core/src/native-revisions.js";
import { localPath } from "./local-path.js";

async function previewNativeRevisionSelection(
  guard: Awaited<ReturnType<typeof rootGuard>>,
  file: string,
  raw: Awaited<ReturnType<typeof readLocalJson>>,
) {
  const selection = parseNativeRevisionPhases(raw.value);
  const digests = new Map<string, string>();
  let totalBytes = 0;
  const bind = async (path: string) => {
    await guard.verify();
    const bytes = await readBounded(
      await checkedPath(guard.selected, path),
      limits.bytes - totalBytes,
    );
    totalBytes += bytes.length;
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const digest = hash(bytes);
    digests.set(path, digest);
    return digest;
  };
  const entries = [];
  for (const entry of selection.entries) {
    entries.push({
      id: entry.id,
      up: entry.path,
      down: entry.down,
      dependsOn: entry.dependsOn,
      nativeCombined: false,
      upSha256: await bind(entry.path),
      downSha256: entry.down ? await bind(entry.down) : null,
    });
  }
  const manifest = {
    schemaVersion: 2,
    kind: "framework-phase-selection",
    framework: selection.framework,
    engine: selection.engine,
    version: selection.version,
    entries,
  };
  const { parseFrameworkPhaseSelection } = await import(
    "./framework-phase-review.js"
  );
  parseFrameworkPhaseSelection(manifest);
  for (const [path, digest] of digests) {
    await guard.verify();
    if (
      hash(
        await readBounded(
          await checkedPath(guard.selected, path),
          limits.bytes,
        ),
      ) !== digest
    )
      throw Error("FRAMEWORK_SOURCE_CHANGED");
  }
  if (
    !(await readLocalJson(guard.selected, file, 262144)).bytes.equals(raw.bytes)
  )
    throw Error("FRAMEWORK_SELECTION_CHANGED");
  await guard.verify();
  return {
    manifest,
    selectionSha256: hash(raw.bytes),
    manifestSha256: hash(JSON.stringify(manifest)),
    executable: false as const,
  };
}

export async function previewFrameworkSelection(
  root: string,
  file: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("FRAMEWORK_ROOT_MISMATCH");
  await guard.verify();
  const raw = await readLocalJson(guard.selected, file, 262144);
  if (
    raw.value &&
    typeof raw.value === "object" &&
    "kind" in raw.value &&
    raw.value.kind === "native-revision-phase-selection"
  )
    return previewNativeRevisionSelection(guard, file, raw);
  const input = exactRecord(raw.value, [
    "schemaVersion",
    "kind",
    "framework",
    "engine",
    "version",
    "entries",
  ]);
  if (
    input.schemaVersion !== 1 ||
    input.kind !== "engine-framework-selection" ||
    !Array.isArray(input.entries) ||
    input.entries.length < 1 ||
    input.entries.length > limits.files
  )
    throw Error("INVALID_FRAMEWORK_SELECTION");
  const selected = parseEngineFramework({
    ...input,
    kind: "framework-sql-export",
    entries: input.entries.map((value) => ({
      ...exactRecord(value, ["id", "path", "dependsOn"]),
      sha256: "0".repeat(64),
    })),
  });
  const entries = [];
  let totalBytes = 0;
  let previous: string | undefined;
  for (const entry of selected.entries) {
    const framework = selected.framework;
    const native =
      framework === "flyway" ||
      framework === "prisma" ||
      framework === "go-migrate"
        ? nativeVersion(framework, entry.path)
        : framework === "goose"
          ? gooseVersion(entry.path)
          : undefined;
    if (
      native !== undefined &&
      (entry.id !== native ||
        (previous !== undefined &&
          compareNativeVersions(previous, native) >= 0))
    )
      throw Error("FRAMEWORK_NATIVE_ORDER");
    previous = native;
    await guard.verify();
    const bytes = await readBounded(
      await checkedPath(guard.selected, entry.path),
      limits.bytes - totalBytes,
    );
    const sql = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    // Native goose scripts combine phases. Only explicit single-phase SQL exports
    // belong in this manifest; native review is available separately.
    if (
      framework === "goose" &&
      /--\s*\+goose\s+(?:Up|Down|StatementBegin|StatementEnd|NO TRANSACTION)\b/i.test(
        sql,
      )
    )
      throw Error("GOOSE_NATIVE_PHASES_REQUIRE_SEPARATE_REVIEW");
    totalBytes += bytes.length;
    entries.push({ ...entry, sha256: hash(bytes) });
  }
  const manifest = {
    schemaVersion: 1,
    kind: "framework-sql-export",
    framework: selected.framework,
    engine: selected.profile.family,
    version: selected.profile.version,
    entries,
  };
  parseEngineFramework(manifest);
  for (const entry of entries) {
    await guard.verify();
    if (
      hash(
        await readBounded(
          await checkedPath(guard.selected, entry.path),
          limits.bytes,
        ),
      ) !== entry.sha256
    )
      throw Error("FRAMEWORK_SOURCE_CHANGED");
  }
  if (
    hash((await readLocalJson(guard.selected, file, 262144)).bytes) !==
    hash(raw.bytes)
  )
    throw Error("FRAMEWORK_SELECTION_CHANGED");
  await guard.verify();
  return {
    manifest,
    selectionSha256: hash(raw.bytes),
    manifestSha256: hash(JSON.stringify(manifest)),
    executable: false as const,
  };
}
