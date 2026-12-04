import { exactRecord, sha256 } from "../../core/src/rehearsal-contract.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";

// Native Contractivo consumer-check v1, not a fabricated compatibility claim.
// External evidence is supplemental; local projection checks remain mandatory.
export function validateContractivoConsumerReport(
  value: unknown,
  consumerSha256: string,
  providerSha256: string,
  count: number,
) {
  const r = exactRecord(value, [
    "schemaVersion",
    "kind",
    "consumerSha256",
    "providerSha256",
    "rows",
    "exitCode",
    "limitations",
    "digest",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.kind !== "consumer-wire-compatibility" ||
    r.consumerSha256 !== consumerSha256 ||
    r.providerSha256 !== providerSha256 ||
    r.exitCode !== 0 ||
    !Array.isArray(r.rows) ||
    r.rows.length !== count ||
    count < 1 ||
    count > 32 ||
    JSON.stringify(r.limitations) !==
      JSON.stringify([
        "explicit wire declarations only; no schema subtyping, no provider observation",
        "use consumer-plan/run with explicit independent data assertions",
      ])
  )
    throw Error("M4_CONTRACTIVO_INCOMPATIBLE");
  const rows = r.rows.map((value, i) => {
    const row = exactRecord(value, ["index", "outcome", "reason"]);
    if (
      row.index !== i + 1 ||
      row.outcome !== "PASS" ||
      row.reason !== "explicitWireRequirementsMatched"
    )
      throw Error("M4_CONTRACTIVO_INCOMPATIBLE");
    return {
      index: i + 1,
      outcome: "PASS",
      reason: "explicitWireRequirementsMatched",
    };
  });
  const body = {
    schemaVersion: 1,
    kind: "consumer-wire-compatibility",
    consumerSha256: sha256(r.consumerSha256),
    providerSha256: sha256(r.providerSha256),
    rows,
    exitCode: 0,
    limitations: r.limitations,
  };
  if (sha256(r.digest) !== hash(JSON.stringify(body)))
    throw Error("M4_CONTRACTIVO_REPORT_DIGEST");
  return {
    digest: r.digest as string,
    provenance: "external-unverified" as const,
  };
}
export async function verifyContractivoCompatibility(
  root: string,
  file: string,
  expected: string,
  legacy: string[],
  modern: string[],
) {
  const raw = await readLocalJson(root, file, 16384);
  if (hash(raw.bytes) !== expected) throw Error("M4_CONTRACTIVO_CHANGED");
  const r = exactRecord(raw.value, [
    "schemaVersion",
    "producer",
    "kind",
    "legacy",
    "modern",
  ]);
  if (
    r.schemaVersion !== 1 ||
    r.producer !== "contractivo" ||
    r.kind !== "consumer-compatibility"
  )
    throw Error("M4_CONTRACTIVO_INCOMPATIBLE");
  const read = async (value: unknown, ids: string[]) => {
    const spec = exactRecord(value, [
      "file",
      "sha256",
      "consumerSha256",
      "providerSha256",
      "checks",
    ]);
    if (
      typeof spec.file !== "string" ||
      !/^[a-zA-Z0-9_-]{1,80}\.json$/.test(spec.file) ||
      spec.file === file ||
      JSON.stringify(spec.checks) !== JSON.stringify(ids)
    )
      throw Error("M4_CONTRACTIVO_SCOPE");
    const report = await readLocalJson(root, spec.file, 32768);
    if (hash(report.bytes) !== sha256(spec.sha256))
      throw Error("M4_CONTRACTIVO_CHANGED");
    return {
      ...validateContractivoConsumerReport(
        report.value,
        sha256(spec.consumerSha256),
        sha256(spec.providerSha256),
        ids.length,
      ),
      file: spec.file,
      consumerSha256: spec.consumerSha256,
      providerSha256: spec.providerSha256,
    };
  };
  const a = await read(r.legacy, legacy),
    b = await read(r.modern, modern);
  if (
    a.file === b.file ||
    a.consumerSha256 === b.consumerSha256 ||
    a.providerSha256 !== b.providerSha256
  )
    throw Error("M4_CONTRACTIVO_SCOPE");
  return {
    legacy: a.digest,
    modern: b.digest,
    provenance: "external-unverified" as const,
    execution: "NOT_RUN" as const,
  };
}
