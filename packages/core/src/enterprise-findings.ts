import { createHash } from "node:crypto";
import { exactRecord, sha256 } from "./rehearsal-contract.js";

export const enterpriseSeverities = [
  "critical",
  "high",
  "medium",
  "low",
  "info",
] as const;
export type EnterpriseSeverity = (typeof enterpriseSeverities)[number];
export const enterpriseRules = {
  VALIDATION_NOT_ENFORCED: { severity: "high", action: "review-validation" },
  VALIDATION_PARTIAL: { severity: "medium", action: "review-validation" },
  TTL_DELETION_POLICY: { severity: "high", action: "review-retention" },
  UNSUPPORTED_METADATA: { severity: "medium", action: "collect-metadata" },
  CONSTRAINT_UNVALIDATED: { severity: "high", action: "review-constraint" },
  INDEX_NOT_READY: { severity: "high", action: "review-index" },
  SQLSERVER_CONSTRAINT_DISABLED: {
    severity: "high",
    action: "review-constraint",
  },
  SQLSERVER_CONSTRAINT_UNTRUSTED: {
    severity: "high",
    action: "review-constraint",
  },
  SQLSERVER_INDEX_DISABLED: { severity: "high", action: "review-index" },
  DEPENDENCY_OUTSIDE_SCOPE: { severity: "medium", action: "collect-metadata" },
  DEPENDENCY_CYCLE: { severity: "medium", action: "review-dependencies" },
} as const;
export type EnterpriseRule = keyof typeof enterpriseRules;
export type EnterpriseFinding = {
  identitySha256: string;
  severity: EnterpriseSeverity;
  objectSha256?: string;
  rule?: EnterpriseRule;
};
export function enterpriseRule(value: unknown): EnterpriseRule {
  if (typeof value !== "string" || !Object.hasOwn(enterpriseRules, value))
    throw Error("ENTERPRISE_RULE");
  return value as EnterpriseRule;
}
export function catalogFinding(
  scope: string,
  object: string,
  rule: EnterpriseRule,
): EnterpriseFinding {
  const scopeSha256 = sha256(scope),
    objectSha256 = sha256(object),
    checked = enterpriseRule(rule);
  return {
    identitySha256: createHash("sha256")
      .update(JSON.stringify([scopeSha256, objectSha256, checked]))
      .digest("hex"),
    severity: enterpriseRules[checked].severity,
    objectSha256,
    rule: checked,
  };
}
export function parseEnterpriseFinding(
  value: unknown,
  scope: string,
  objects: ReadonlySet<string>,
): EnterpriseFinding {
  const detailed =
    !!value &&
    typeof value === "object" &&
    (Object.hasOwn(value, "rule") || Object.hasOwn(value, "objectSha256"));
  const f = exactRecord(value, [
    "identitySha256",
    "severity",
    ...(detailed ? ["objectSha256", "rule"] : []),
  ]);
  if (
    typeof f.severity !== "string" ||
    !enterpriseSeverities.includes(f.severity as EnterpriseSeverity)
  )
    throw Error("ENTERPRISE_ENUM");
  const identitySha256 = sha256(f.identitySha256);
  if (!detailed)
    return { identitySha256, severity: f.severity as EnterpriseSeverity };
  const expected = catalogFinding(
    scope,
    sha256(f.objectSha256),
    enterpriseRule(f.rule),
  );
  if (
    expected.identitySha256 !== identitySha256 ||
    expected.severity !== f.severity ||
    !objects.has(expected.objectSha256!)
  )
    throw Error("ENTERPRISE_FINDING_BINDING");
  return expected;
}
/** Review-only action. No DDL, commands, or arbitrary imported instructions. */
export function findingRemediation(finding: EnterpriseFinding) {
  return {
    identitySha256: finding.identitySha256,
    objectSha256: finding.objectSha256 ?? null,
    severity: finding.severity,
    rule: finding.rule ?? null,
    action: finding.rule
      ? enterpriseRules[finding.rule].action
      : "review-finding",
    requiresApproval: true as const,
    executable: false as const,
  };
}
