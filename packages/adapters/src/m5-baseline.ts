import { join } from "node:path";
import { lstat } from "node:fs/promises";
import { sha256 } from "../../core/src/rehearsal-contract.js";
import {
  compareM5Reports,
  importM5Report,
} from "../../core/src/m5-evidence.js";
import { rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { hash } from "./runtime-preflight.js";
import { readM5Selection } from "./m5-selection.js";
import type { FindingTarget } from "./finding-targets.js";

export async function readM5ArchivedBaseline(root: string, digest: string) {
  const expected = sha256(digest),
    guard = await rootGuard(root);
  const name = "m5-report-" + expected + ".json",
    path = join(guard.selected, name);
  const before = await lstat(path, { bigint: true });
  if (
    !before.isFile() ||
    before.isSymbolicLink() ||
    before.nlink !== 1n ||
    before.size > 262144n
  )
    throw Error("M5_BASELINE_UNSAFE");
  const raw = await readLocalJson(guard.selected, name, 262144),
    e = importM5Report(raw.value);
  const after = await lstat(path, { bigint: true });
  if (
    after.dev !== before.dev ||
    after.ino !== before.ino ||
    after.ctimeNs !== before.ctimeNs ||
    after.mtimeNs !== before.mtimeNs ||
    after.nlink !== 1n ||
    after.size !== BigInt(raw.bytes.length)
  )
    throw Error("M5_BASELINE_CHANGED");
  if (e.sha256 !== expected || e.report.projectSha256 !== hash(guard.selected))
    throw Error("M5_BASELINE_MISMATCH");
  await guard.verify();
  return { report: e.report, sha256: e.sha256 };
}
export async function compareM5ArchivedBaseline(
  root: string,
  selection: string,
  digest: string,
  onTargets?: (targets: readonly (FindingTarget | null)[]) => void,
) {
  const guard = await rootGuard(root);
  let targets: readonly (FindingTarget | null)[] = [];
  const current = await readM5Selection(guard.selected, selection, (v) => {
    targets = v;
  });
  const baseline = await readM5ArchivedBaseline(guard.selected, digest);
  const comparison = compareM5Reports(baseline, current, digest);
  if (
    (await readM5Selection(guard.selected, selection)).sha256 !==
      current.sha256 ||
    (await readM5ArchivedBaseline(guard.selected, digest)).sha256 !==
      baseline.sha256
  )
    throw Error("M5_BASELINE_CHANGED");
  const byId = new Map(
    current.report.findings.map((f, i) => [
      f.identitySha256,
      targets[i] ?? null,
    ]),
  );
  await guard.verify();
  onTargets?.(
    comparison.findingChanges.map((f) =>
      f.currentIdentitySha256
        ? (byId.get(f.currentIdentitySha256) ?? null)
        : null,
    ),
  );
  return {
    ...comparison,
    baselineProvenance: "archived-unverified" as const,
    publicationAuthorized: false as const,
  };
}
