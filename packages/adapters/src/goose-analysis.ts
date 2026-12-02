import {
  gooseVersion,
  parseGooseSections,
  summarizeGooseSection,
} from "../../core/src/goose-native.js";
import { exactRecord } from "../../core/src/rehearsal-contract.js";
import { declaredPostgres, limits } from "../../core/src/migrations.js";
import { sqlPath } from "../../core/src/framework-manifest.js";
import { compareNativeVersions } from "../../core/src/native-framework.js";
import { readBounded, readLocalJson } from "./local-file.js";
import { checkedPath } from "./framework-analysis.js";
import { rootGuard } from "./runtime-journal-store.js";
import { hash } from "./runtime-preflight.js";
export async function reviewGoose(root: string, file: string) {
  const { selected, verify } = await rootGuard(root),
    raw = await readLocalJson(selected, file, 262144),
    r = exactRecord(raw.value, ["schemaVersion", "kind", "version", "paths"]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "goose-native-selection" ||
    typeof r.version !== "string" ||
    !Array.isArray(r.paths) ||
    r.paths.length < 1 ||
    r.paths.length > limits.files
  )
    throw Error("INVALID_GOOSE_SELECTION");
  declaredPostgres(r.version);
  const entries = r.paths
    .map((p) => {
      const path = sqlPath(p);
      return { path, id: gooseVersion(path) };
    })
    .sort((a, b) => compareNativeVersions(a.id, b.id));
  if (
    new Set(entries.map((e) => e.id)).size !== entries.length ||
    new Set(entries.map((e) => e.path.toLowerCase())).size !== entries.length
  )
    throw Error("AMBIGUOUS_GOOSE_VERSION");
  let bytes = 0,
    statements = 0;
  const files = [];
  for (const [i, e] of entries.entries()) {
    await verify();
    const data = await readBounded(
      await checkedPath(selected, e.path),
      limits.bytes - bytes,
    );
    bytes += data.length;
    const text = new TextDecoder("utf-8", {
        fatal: true,
        ignoreBOM: true,
      }).decode(data),
      sections = parseGooseSections(text),
      digest = hash(data),
      upSha256 = hash(sections.up.text),
      downSha256 = hash(sections.down.text);
    const up = summarizeGooseSection(sections.up, upSha256),
      down = summarizeGooseSection(sections.down, downSha256);
    statements += up.statements + down.statements;
    if (statements > 10000) throw Error("GOOSE_STATEMENT_LIMIT");
    files.push({
      ordinal: i + 1,
      sha256: digest,
      upSha256,
      downSha256,
      up,
      down,
    });
  }
  for (const [i, e] of entries.entries()) {
    await verify();
    if (
      hash(
        await readBounded(await checkedPath(selected, e.path), limits.bytes),
      ) !== files[i]!.sha256
    )
      throw Error("GOOSE_SOURCE_CHANGED");
  }
  if (
    hash((await readLocalJson(selected, file, 262144)).bytes) !==
    hash(raw.bytes)
  )
    throw Error("GOOSE_SELECTION_CHANGED");
  await verify();
  return {
    kind: "goose-native-review" as const,
    inputSha256: hash(raw.bytes),
    files,
    bytes,
    statements,
    upStatements: files.reduce((n, f) => n + f.up.statements, 0),
    downStatements: files.reduce((n, f) => n + f.down.statements, 0),
    executable: false as const,
    downAuthorized: false as const,
    verdict: "INCONCLUSIVE" as const,
  };
}
