import { enterpriseReview, enterpriseGate } from "./enterprise-review.js";
import { exactRecord } from "../../core/src/rehearsal-contract.js";
import type { rootGuard } from "./runtime-journal-store.js";

export const enterpriseApiVersion = "1";
export const enterpriseTool = {
  name: "persistivo_enterprise_review",
  description:
    "Review local declared metadata and policy. No database access, execution, release authority or writes.",
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  inputSchema: {
    type: "object",
    properties: {
      portfolio: {
        type: "string",
        maxLength: 85,
        pattern: "^[a-zA-Z0-9_-]{1,80}\\.json$",
      },
      policy: {
        type: "string",
        maxLength: 85,
        pattern: "^[a-zA-Z0-9_-]{1,80}\\.json$",
      },
    },
    required: ["portfolio", "policy"],
    additionalProperties: false,
  },
} as const;

export const enterpriseGateTool = {
  ...enterpriseTool,
  name: "persistivo_enterprise_gate",
  description:
    "Evaluate the organization policy against local declared metadata. Never grants release or execution authority.",
} as const;
export const enterpriseTools = [enterpriseTool, enterpriseGateTool] as const;

function relativeJson(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,80}\.json$/.test(value))
    throw Error("ENTERPRISE_API_PATH");
  return value;
}
export async function callEnterpriseTool(
  root: string,
  name: unknown,
  args: unknown,
  binding?: Awaited<ReturnType<typeof rootGuard>>,
) {
  if (name !== enterpriseTool.name && name !== enterpriseGateTool.name)
    throw Error("ENTERPRISE_API_TOOL");
  const a = exactRecord(args, ["portfolio", "policy"]);
  const report = await enterpriseReview(
    root,
    relativeJson(a.portfolio),
    relativeJson(a.policy),
    binding,
  );
  return name === enterpriseGateTool.name ? enterpriseGate(report) : report;
}
