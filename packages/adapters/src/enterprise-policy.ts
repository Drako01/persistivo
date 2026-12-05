import { exactRecord } from "../../core/src/rehearsal-contract.js";
import { parseOrganizationPolicy } from "../../core/src/enterprise-intelligence.js";
import { hash } from "./runtime-preflight.js";
import { rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";

export function prepareOrganizationPolicy(input: unknown) {
  const d = exactRecord(input, [
    "schemaVersion",
    "kind",
    "maxCritical",
    "maxHigh",
    "maxDrift",
    "requireComplete",
  ]);
  if (
    d.schemaVersion !== 1 ||
    d.kind !== "persistivo-organization-policy-draft"
  )
    throw Error("ENTERPRISE_POLICY_DRAFT");
  const validated = parseOrganizationPolicy({
    ...d,
    kind: "persistivo-organization-policy",
    policySha256: "0".repeat(64),
  });
  const { policySha256: _, ...body } = validated;
  return { ...body, policySha256: hash(JSON.stringify(body)) };
}

export function verifyOrganizationPolicy(input: unknown) {
  const policy = parseOrganizationPolicy(input);
  const { policySha256, ...body } = policy;
  if (hash(JSON.stringify(body)) !== policySha256)
    throw Error("ENTERPRISE_POLICY_DIGEST");
  return policy;
}

export async function previewOrganizationPolicy(root: string, file: string) {
  const guard = await rootGuard(root);
  const raw = await readLocalJson(guard.selected, file, 16384);
  const policy = prepareOrganizationPolicy(raw.value);
  await guard.verify();
  if (
    !(await readLocalJson(guard.selected, file, 16384)).bytes.equals(raw.bytes)
  )
    throw Error("ENTERPRISE_POLICY_CHANGED");
  await guard.verify();
  return policy;
}
