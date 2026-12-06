import { exactRecord, sha256 } from "../../core/src/rehearsal-contract.js";
import { parseOrganizationPolicy } from "../../core/src/enterprise-intelligence.js";
import { hash } from "./runtime-preflight.js";
import { rootGuard } from "./runtime-journal-store.js";
import { readLocalJson } from "./local-file.js";
import { localPath } from "./local-path.js";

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

export async function previewOrganizationPolicyPublication(
  root: string,
  file: string,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const guard = binding ?? (await rootGuard(root));
  if (guard.selected !== localPath(root))
    throw Error("ENTERPRISE_ROOT_MISMATCH");
  await guard.verify();
  const raw = await readLocalJson(guard.selected, file, 16384);
  const policy = prepareOrganizationPolicy(raw.value);
  await guard.verify();
  if (
    !(await readLocalJson(guard.selected, file, 16384)).bytes.equals(raw.bytes)
  )
    throw Error("ENTERPRISE_POLICY_CHANGED");
  await guard.verify();
  const draftSha256 = hash(raw.bytes);
  return {
    kind: "enterprise-policy-preview",
    policy,
    draftSha256,
    approvalSha256: hash(
      JSON.stringify({
        action: "create-organization-policy",
        workspaceSha256: guard.identitySha256,
        draftSha256,
        policySha256: policy.policySha256,
      }),
    ),
    release: "INCONCLUSIVE",
    executable: false,
  };
}

export async function previewOrganizationPolicy(root: string, file: string) {
  return (await previewOrganizationPolicyPublication(root, file)).policy;
}

export async function publishOrganizationPolicy(
  root: string,
  file: string,
  approval: unknown,
  current: () => boolean = () => true,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  const approved = sha256(approval);
  const guard = binding ?? (await rootGuard(root));
  if (!current()) throw Error("ENGINE_CONFIG_CANCELLED");
  const preview = await previewOrganizationPolicyPublication(root, file, guard);
  const verifyInputs = async () => {
    if (
      (await previewOrganizationPolicyPublication(root, file, guard))
        .approvalSha256 !== approved
    )
      throw Error("ENTERPRISE_POLICY_CHANGED");
  };
  if (preview.approvalSha256 !== approved)
    throw Error("ENTERPRISE_POLICY_CHANGED");
  const { saveNewReviewedConfiguration } = await import(
    "./engine-config-publication.js"
  );
  const saved = await saveNewReviewedConfiguration(
    root,
    "organization-policy.json",
    preview.policy,
    current,
    guard,
    verifyInputs,
  );
  return { ...preview, ...saved };
}
