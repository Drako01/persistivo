# M10 — Enterprise Database Intelligence & Automation

Candidate only, not qualified. Portfolio JSON accepts bounded, digest-redacted declared snapshots from six engine families. Review compares only equal project, scope, engine and version; partial absence is unknown. Policy is content-bound and read-only. A local or imported report never grants execution or release authority.

CLI: `pnpm persistivo enterprise-review ROOT PORTFOLIO POLICY [json|markdown]`. Exit 4 blocks, 3 is inconclusive. The Control Center exposes the same use case in EN/es-AR/pt-BR.

MCP stdio: `node dist/packages/cli/src/main.js mcp-stdio ROOT`. An explicitly configured root is required; one tool, no server network listener, mutations, credential reads, shell, arbitrary SQL or document execution. Harness clients use the standard initialize/notifications/initialized/tools/list/tools/call flow. Input is two project-relative JSON files. No native Harness acceptance has yet been run.

The input schema is defined in enterprise-intelligence.ts; policySha256 is SHA-256 of the normalized policy object excluding policySha256. Tests use synthetic documents only. Native snapshot producers and actual Harness integration remain pending.
