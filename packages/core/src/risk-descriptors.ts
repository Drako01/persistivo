import { RULE_VERSION, riskConfidence, rules } from "./risk-rules.js";
import { relationalRuleRegistry } from "./relational-risk.js";

const descriptors = new Map(
  [...Object.values(rules).flat(), ...Object.values(relationalRuleRegistry)].map(
    (rule) => [
      JSON.stringify([rule.id, rule.severity, rule.rationale]),
      rule,
    ] as const,
  ),
);

// Only exact known descriptors; never serialize arbitrary source text.
export function riskDescriptor(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return null;
  const r = value as Record<string, unknown>;
  if (
    r.ruleVersion !== RULE_VERSION ||
    typeof r.id !== "string" ||
    typeof r.severity !== "string" ||
    typeof r.rationale !== "string"
  )
    return null;
  const descriptor = descriptors.get(
    JSON.stringify([r.id, r.severity, r.rationale]),
  );
  return descriptor
    ? {
        id: descriptor.id,
        severity: descriptor.severity,
        rationale: descriptor.rationale,
        confidence: riskConfidence(descriptor),
        ruleVersion: RULE_VERSION,
        waivable: descriptor.waivable,
      }
    : null;
}
