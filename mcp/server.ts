// MCP server of Persistivo for Lola (ArmotuSitio IDE) and any MCP client, built with @armotusitio/mcp-kit.
// Every tool only reads the open project: no database is contacted, nothing is executed or written.
// The older hand-configured server (`persistivo mcp-stdio ROOT`) stays as it is.
import {
  defineServer,
  defineTool,
  MAX_DATA_BYTES,
  ToolError,
  type ServerDefinition,
  type ToolContext,
} from "@armotusitio/mcp-kit";
import { analyzeEngineDirectory } from "../packages/adapters/src/engine-analysis.js";
import {
  callEnterpriseTool,
  enterpriseGateTool,
  enterpriseTool,
} from "../packages/adapters/src/enterprise-api.js";
import { localPath } from "../packages/adapters/src/local-path.js";
import { engineFamilies } from "../packages/core/src/engine-registry.js";
import type { Severity } from "../packages/core/src/risk-rules.js";

/** Risks listed one by one; the counts always cover all of them. */
const MAX_RISKS = 200;
const READ_ONLY = enterpriseTool.annotations;
const SEVERITIES: readonly Severity[] = [
  "critical",
  "high",
  "medium",
  "low",
  "info",
];

/** Persistivo signals failures with bare codes such as `INVALID_DIRECTORY`; the model gets them as kit codes. */
async function persistivoCall<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (/^[A-Z][A-Z0-9_]+$/.test(code))
      throw new ToolError(
        "EXT_PERSISTIVO_" + code,
        "Persistivo stopped: " + code + ".",
      );
    throw error;
  }
}

function withinDataLimit<T>(data: T): T {
  if (Buffer.byteLength(JSON.stringify(data)) > MAX_DATA_BYTES)
    throw new ToolError(
      "EXT_PERSISTIVO_OUTPUT_LIMIT",
      "The result is larger than an agent can receive; use the Persistivo Control Center or command line.",
    );
  return data;
}

type AnalyzeInput = { engine: string; version: string; directory: string };

async function analyzeMigrations(input: AnalyzeInput, context: ToolContext) {
  const report = await persistivoCall(() =>
    analyzeEngineDirectory(
      localPath(context.root),
      input.engine,
      input.version,
      input.directory,
    ),
  );
  const findings = report.migrations.flatMap((migration) =>
    migration.findings.map((finding) => ({
      migration: migration.name,
      id: finding.id,
      severity: finding.severity,
      rationale: finding.rationale,
      line: finding.line,
      column: finding.column,
      ...(finding.confidence ? { confidence: finding.confidence } : {}),
      ...(finding.scope ? { scope: finding.scope } : {}),
    })),
  );
  const bySeverity = Object.fromEntries(
    SEVERITIES.map((severity) => [
      severity,
      findings.filter((finding) => finding.severity === severity).length,
    ]),
  );
  const risks = findings.slice(0, MAX_RISKS);
  const summary = [
    input.engine +
      " " +
      input.version +
      ", " +
      input.directory +
      "/: " +
      report.migrations.length +
      " migration(s), " +
      report.totalStatements +
      " statement(s).",
    "Risks: " +
      SEVERITIES.map((severity) => bySeverity[severity] + " " + severity).join(
        ", ",
      ) +
      (findings.length > risks.length
        ? " (the first " +
          risks.length +
          " of " +
          findings.length +
          " are listed)."
        : "."),
    ...(report.gaps.length
      ? [
          "Gaps in the numbering: " +
            report.gaps.map((gap) => gap.after + "→" + gap.before).join(", ") +
            ".",
        ]
      : []),
    ...(report.duplicates.length
      ? ["Duplicate numbers: " + report.duplicates.join(", ") + "."]
      : []),
    "Static analysis: no database was contacted. Verdict " +
      report.verdict +
      ", not executable.",
  ].join("\n");
  return {
    summary,
    data: withinDataLimit({
      profile: report.profile,
      directory: input.directory,
      totalBytes: report.totalBytes,
      totalStatements: report.totalStatements,
      totalFindings: report.totalFindings,
      bySeverity,
      duplicates: report.duplicates,
      gaps: report.gaps,
      migrations: report.migrations.map((migration) => ({
        name: migration.name,
        relativePath: migration.relativePath,
        ordinal: migration.ordinal,
        sha256: migration.sha256,
        bytes: migration.bytes,
        status: migration.inspection.status,
        statements: migration.inspection.statements.length,
        findings: migration.findings.length,
        reviewChecks: migration.reviewChecks,
        reviewAlternatives: migration.reviewAlternatives,
      })),
      risks,
      dependencies: report.dependencies,
      verdict: report.verdict,
      executable: report.executable,
    }),
  };
}

type EnterpriseInput = { portfolio: string; policy: string };

/** The two enterprise tools keep the name, description and schema of the older server. */
function enterpriseKitTool(
  definition: typeof enterpriseTool | typeof enterpriseGateTool,
) {
  return defineTool<EnterpriseInput, Record<string, unknown>>({
    name: definition.name,
    description: definition.description,
    annotations: READ_ONLY,
    inputSchema: {
      ...definition.inputSchema,
      properties: { ...definition.inputSchema.properties },
      required: [...definition.inputSchema.required],
    },
    run: async (input, context) => {
      const report = (await persistivoCall(() =>
        callEnterpriseTool(localPath(context.root), definition.name, input),
      )) as Record<string, unknown>;
      return {
        summary:
          definition.name +
          ": " +
          String(report.verdict) +
          ". Local declared metadata only; this grants no execution or release authority.",
        data: withinDataLimit(report),
      };
    },
  });
}

export function createServer(version: string): ServerDefinition {
  return defineServer({
    name: "persistivo",
    version,
    // Widened until @armotusitio/mcp-kit 0.1.2, which types tool outputs as `unknown` for the list.
    tools: [
      defineTool<AnalyzeInput, Record<string, unknown>>({
        name: "persistivo_analyze_migrations",
        description:
          "Analyzes the .sql migrations of one top-level project folder (for example `migrations`, not `db/migrations`) without connecting to any database: order, gaps, statements, risks by severity, suggested manual checks and safer alternatives. SQL text and literals are never returned.",
        annotations: READ_ONLY,
        inputSchema: {
          type: "object",
          properties: {
            engine: { type: "string", enum: engineFamilies() },
            version: {
              type: "string",
              minLength: 1,
              maxLength: 32,
              description: "Engine version, for example 16.4 or 8.4.4.",
            },
            directory: {
              type: "string",
              pattern: "^[A-Za-z0-9_-]{1,80}$",
              description: "Top-level project folder with the .sql files.",
            },
          },
          required: ["engine", "version", "directory"],
          additionalProperties: false,
        },
        run: analyzeMigrations,
      }),
      enterpriseKitTool(enterpriseTool),
      enterpriseKitTool(enterpriseGateTool),
    ] as unknown as ServerDefinition["tools"],
  });
}
