# M10 — Enterprise Database Intelligence & Automation

Candidate only, not qualified. Portfolio JSON accepts bounded, digest-redacted declared snapshots from six engine families. Review compares only equal project, scope, engine and version; partial absence is unknown. Policy is content-bound and read-only. A local or imported report never grants execution or release authority.

CLI: `pnpm persistivo enterprise-review ROOT PORTFOLIO POLICY [json|markdown]`. Exit 4 blocks, 3 is inconclusive. The Control Center exposes the same use case in EN/es-AR/pt-BR.

MCP stdio: `node dist/packages/cli/src/main.js mcp-stdio ROOT`. An explicitly configured root is required; two tools (enterprise review and gate), no server network listener, mutations, credential reads, shell, arbitrary SQL or document execution. Harness clients use the standard initialize/notifications/initialized/tools/list/tools/call flow. Input is two project-relative JSON files. No native Harness acceptance has yet been run.

Since 1.1.0 the extension also ships `dist/mcp.mjs`, a server built with `@armotusitio/mcp-kit` that ArmotuSitio IDE starts by itself from the `armotusitio.mcp` declaration, with the open project as root. It offers the same two enterprise tools (same name, description and input schema, taken from `enterpriseTools`) plus `persistivo_analyze_migrations`. The `mcp-stdio ROOT` server above stays for clients configured by hand.

The input schema is defined in enterprise-intelligence.ts; policySha256 is SHA-256 of the normalized policy object excluding policySha256. Tests use synthetic documents only. Native catalog projection and Harness process runner are implemented as candidates; actual Harness qualification remains pending.

## Portfolio and Harness integration

`enterprise-portfolio ROOT SELECTION` prepares an imported, redacted portfolio using all six native catalog formats. The selection is a bounded JSON object with schemaVersion 1, kind persistivo-enterprise-selection and sources (file, projectSha256, environment, capturedAt). Each source is a project-root JSON file. It is always classified partial; it does not authenticate a production snapshot.

`mcp-harness-config ROOT` previews a stdio configuration for the installed CLI, compatible with the mcpServers layout. It does not change the IDE, start a process or connect to any database. Review the exact path and command before adding its config object to the trusted Harness configuration. The tests exercise the actual compiled server as a subprocess; the IDE itself still needs native host acceptance.


## Policy coverage across scopes

Strict organization policies now require complete declared coverage for every historical comparison, not only the latest snapshot. Cross-environment comparisons expose version, timestamps, known/unknown drift, explicit violations and their own verdict. The consolidated gate counts both health and comparison violations; a comparison-only violation can never report zero violations. Declared coverage is not authenticated evidence, and no enterprise outcome authorizes publication.


The Control Center also exposes the same organization gate, redacted history/impact/remediation views and an explicit MCP configuration preview in Settings. The MCP gate tool returns the same non-authorizing result as the CLI gate. No agent or IDE configuration is changed automatically.


MongoDB metadata capture document findings are retained in portfolio snapshots using stable collection/rule digests after binding version, scope, collection and index identities. A declared disappearance from partial findings is unknown, not a verified resolution. The organization gate can reject even partial captures containing known high-severity findings.


Enterprise review now supports consolidated JUnit in addition to JSON and Markdown. Unverified cases are skipped, policy violations fail, and the release case remains an error. Cross-environment version mismatches are reported separately, and strict coverage policies block them. Aggregate historical drift and partial unresolved findings remain distinct from the latest comparison. Core portfolio and output budgets reject excessive input rather than silently truncate evidence.


Portfolio publication is optional and create-only: `enterprise-portfolio-preview ROOT SELECTION` produces the exact approval SHA-256, and `enterprise-portfolio-publish ROOT SELECTION APPROVAL_SHA256` rechecks source bytes, selected workspace and normalized portfolio before creating enterprise-portfolio.json. Control Center follows the same preview/confirmation flow. Existing evidence is never overwritten. No database connection, release authority or implicit publication.

Coverage is evaluated on the side where an identity is absent: a known complete earlier capture establishes addition even if the later inventory is partial, and a complete later capture establishes removal even if the earlier inventory is partial. Overall comparison coverage still requires both inventories to be complete. The MCP session binds workspace directory identity at initialization and rechecks it during review and before returning results; replacing the selected directory requires a new session. This does not claim protection against arbitrary transient filesystem replacement on hostile hosts.

Portfolio approval also binds the workspace directory identity (not just its path). The publisher reuses the same root guard and rechecks the selection and imported metadata before its create-only hard link; Linux directory entries are synced. A replaced workspace requires fresh approval.

### RF-45.2 / RF-47–49 candidate integration

SQL Server dependency review retains ambiguous definitions instead of resurrecting their identity after a third CREATE, exposes unique forward candidates as unresolved, and projects dependency diagnostics in Control Center. Enterprise timelines expose version changes and reject ambiguous timestamps; strict coverage gates block uncomparable transitions. JSON, Markdown, JUnit and Control Center carry the result. Regression tests written, exact-head NOT_RUN; CODE_COMPLETE=NO. No PR or release.

### Integrated candidate evidence — 2026-12-05

Portfolio histories now use contiguous engine-version epochs. Returning to an older version starts a new epoch rather than comparing across intervening incompatible deployments. Cross-environment comparison uses current snapshots only. Typed catalog findings bind scope/object/rule digests and review-only remediation, including declared SQL Server constraint/index risks, PostgreSQL constraint/index observations, MongoDB validator/index findings and unresolved/cyclic dependencies. UI and Markdown identify scope, version and observation times. JSON, JUnit and MCP remain non-authorizing. Exact-head tests NOT_RUN.


### RF-47–49 — historical policy observations

Organization policy now evaluates known critical/high counts throughout each contiguous version epoch, not only its most recent snapshot. Per-snapshot observations retain exact timestamps, drift, coverage and verdict; the gate exposes blocked observation totals while keeping epoch-level violations deduplicated. Markdown and Control Center show the historical observations and scoped impact contexts; JUnit and MCP inherit the same non-authorizing aggregate. Tests written; owner execution pending. No release authority.

### Reviewed policy publication

`enterprise-policy-preview ROOT DRAFT` returns the normalized policy, exact draft digest and workspace-bound approval digest without writing. `enterprise-policy-publish ROOT DRAFT APPROVAL_SHA256` creates only `organization-policy.json` after rechecking the same inputs; changes to whitespace, contents or workspace invalidate the approval. The UI uses the same adapter and explicit digest confirmation. The compatibility command `enterprise-policy-prepare` remains read-only. Neither publication confers execution or release authority.

### RF-47–50 / RNF-04 — exact enterprise observation and transport attribution

Historical missing dependencies now block the exact observation where they are present, even when repaired later; epoch violations remain deduplicated. Incompatible environment versions retain scope and both capture timestamps in JSON, Markdown and the localized Control Center. MCP validates optional initialization, ping and tool metadata without breaking the minimal legacy handshake, and bounds the serialized wire response rather than the unescaped report alone. Regression tests written, NOT_RUN. No change to execution or release authority; CODE_COMPLETE remains NO. Baseline a373ad0bc328e5419e78fc6b1be3c3c94919030e.

### RF-47–50 — scoped unresolved dependency edges and historical coverage

Enterprise comparisons retain each unresolved consumer-to-target edge and its exact before/after observation instead of only a deduplicated missing-target count. Historical observations expose the original consumers, scope, environment and timestamp in JSON, Markdown and the three-locale Control Center. A complete later observation following a partial baseline is explicitly blocked by strict history coverage. Aggregate gate compatibility and non-authorizing semantics remain unchanged. Regression tests written; NOT_RUN. Baseline 7750739e335b299a82b7899a590f8a228a53824b.

### RF-47/48 — component-level catalog evidence in enterprise comparison

SQL Server enterprise projection retains a separate optional canonical component digest. Direct component-only changes are detectable even with unchanged historical table digest; absent legacy component coverage is explicitly unknown and produces metadata collection guidance, never a fabricated drift event. JSON, Markdown and localized Control Center retain this distinction. Regression written, NOT_RUN. Baseline cdb8753d79d77fbbe3941b684a80d762765b432a. No publication authority.

### RF-50 / RNF-04 — bounded MCP framing and explicit read-only tool contracts

MCP uses one fixed-size request buffer with independent output frames instead of quadratic concatenation for fragmented input. Concurrent direct-handler tool calls are bounded to one active review. Generated descriptors declare read-only/non-destructive/local hints and the same filename grammar enforced by the adapter. Workspace mismatch is distinguished from invalid JSON at stdio transport; injected root bindings must match. Added exact-limit and fragmented-input regressions; NOT_RUN. Baseline 8473cf6a4ed796292c8883a1d374a648da2e73d1. No runtime, provider or release authority.
