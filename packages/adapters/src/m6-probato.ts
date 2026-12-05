import { analyzeEngineFramework } from "./engine-framework.js";
import type { FindingTarget } from "./finding-targets.js";
import { riskDescriptor } from "../../core/src/risk-descriptors.js";

/** Explicitly requested paths are necessary for Probato PR to match changed files. */
export async function exportProbatoSarif(root: string, file: string) {
  let targets: readonly (FindingTarget | null)[] = [];
  const report = await analyzeEngineFramework(
    root,
    file,
    undefined,
    (value) => {
      targets = value;
    },
  );
  const findings = report.files.flatMap((entry) => entry.findings);
  if (findings.length > 10000 || findings.length > targets.length)
    throw Error("SARIF_SOURCE_LIMIT");
  const results = findings.map((finding, index) => {
    const target = targets[index];
    const rule = riskDescriptor(finding);
    if (!target || !rule || finding.sourceHash !== target.sha256)
      throw Error("SARIF_SOURCE_NOT_VERIFIED");
    return {
      ruleId: "persistivo/" + rule.id,
      level:
        rule.severity === "critical" || rule.severity === "high"
          ? "error"
          : rule.severity === "medium"
            ? "warning"
            : "note",
      message: {
        text:
          rule.id +
          ": static migration finding; execution and baseline unverified.",
      },
      locations: [
        {
          physicalLocation: {
            artifactLocation: {
              uri: target.relativePath
                .split("/")
                .map(encodeURIComponent)
                .join("/"),
            },
            region: { startLine: target.line, startColumn: target.column },
          },
        },
      ],
    };
  });
  return {
    version: "2.1.0",
    runs: [
      {
        tool: { driver: { name: "Persistivo" } },
        results,
      },
    ],
  };
}
