# Persistivo

**Change the schema. Preserve the data.**

Inspect database migrations, rehearse changes on disposable databases and review evidence from one
Control Center in VS Code. PostgreSQL, MySQL, MariaDB and SQLite have independent capability profiles.

[Español](https://github.com/Drako01/persistivo/blob/main/docs/README_ES.md) · [Português](https://github.com/Drako01/persistivo/blob/main/docs/README_PT.md) ·
[Report an issue](https://github.com/Drako01/persistivo/issues)

![The installed Persistivo Control Center](https://raw.githubusercontent.com/Drako01/persistivo/5cbeff068ea596a799399b6149a9dcb894e8bd83/assets/screenshots/overview-en.jpg)

## Persistivo 1.0

Version 1.0 adds SQL Server Developer 2022 and MongoDB 8.0 standalone and single-node replica synthetic rehearsal, journal review, cleanup and independent native restore, plus metadata-only TLS source capture for SQL Server 2025 (strict TDS 8.0) and MongoDB 8.0. Release 1.0.0 passed full Windows and WSL qualification, including real Docker engine matrices, before publication. Version 1.0.1 hardens distribution verification and the local qualification runners; extension behavior is unchanged.

### Demo and policy workflow

In a trusted empty project, use **Project setup → Synthetic demo** to review and create a new sample folder for any of the six engines. Choose a successful or deliberately regressed synthetic fixture. No service is started. The CLI equivalents are `demo-preview ROOT ENGINE VERSION safe|regressed`, `demo-publish ROOT ENGINE VERSION VARIANT APPROVAL_SHA256` and read-only `demo-verify ROOT ENGINE VERSION VARIANT`. Open the generated folder as its own workspace. For Enterprise policies, `enterprise-policy-preview ROOT DRAFT` and `enterprise-policy-publish ROOT DRAFT APPROVAL_SHA256` share the editor's create-only approval flow. All runtime operations still require separate approvals.

## AI agents (MCP)

Version 1.1 ships an MCP server, so AI agents such as Lola in ArmotuSitio IDE can use Persistivo without any setup. The IDE finds it inside the installed extension and passes the open project. Other MCP clients can start it with `node <extension folder>/dist/mcp.mjs mcp` and the project in `ARMOTUSITIO_PROJECT_ROOT`.

| Tool | What it does |
| --- | --- |
| `persistivo_analyze_migrations` | Analyzes the `.sql` migrations of one top-level folder (for example `migrations`) for PostgreSQL, MySQL, MariaDB or SQLite: order, gaps, statements, risks by severity, suggested checks and safer alternatives. |
| `persistivo_enterprise_review` | Reviews a declared portfolio against an organization policy, both JSON files of the project. |
| `persistivo_enterprise_gate` | Evaluates the organization policy and says whether it blocks. |

The three tools only read: they never connect to a database, run a migration or write a file, and they never return SQL text or literals. The earlier `mcp-stdio ROOT` command keeps working for clients configured by hand.

## Evidence and quality gates — M5 (0.5.0 candidate)

The cumulative development branch adds sealed redacted evidence, explicit baseline regression reviews, bounded archives and fail-closed gates. Local and imported evidence cannot authorize publication. The 0.5.0 candidate includes explicit native cancellation, archived baseline selection by SHA-256 and redacted review diagnostics. Local Windows and WSL qualification passed; official release requires exact-head CI and artifact verification. The branch includes journal timestamps, catalog comparisons, scoped policies, run history, and consent-bound exports. See [M5 implementation traceability](https://github.com/Drako01/persistivo/blob/main/docs/M5_EVIDENCE_QUALITY.md).

## Integrity and recovery — M4 (0.4.0)

Version 0.4.0 adds typed integrity checks, selected-value digests, phase checkpoints, separately approved restore and bounded lock probes on owned fixtures. Four-engine candidate with phase checks, compensation, restore evidence and negative tests; owner incremental local qualification passed for the supported subset; publication requires the final CI gates. See [M4 integrity and recovery](https://github.com/Drako01/persistivo/blob/main/docs/M4_INTEGRITY_RECOVERY.md).


## Review before running

Analyze configured SQL migrations offline: order, exact hashes, destructive changes, dependencies,
schema differences and migration ledgers. Open findings in their verified source files.
Static findings describe potential risks, separately from observed execution outcomes.

## Static Intelligence — M2 (0.2.0)

Review versioned risk rules with severity, qualitative confidence, source positions, manual
validation preconditions and alternatives. Compare declared schemas, inspect dependency graphs
and reconcile migration history without running migrations. The integrated review combines
these results with strict or regression-only risk policies and scope-bound, expiring waivers.

The four engine profiles are PostgreSQL, MySQL, MariaDB and SQLite. Native history projections
are available for Flyway, Liquibase, Prisma, TypeORM, Alembic, Goose and golang-migrate.
A declared history is not proof of complete application; missing entries and unavailable
checksums remain explicit. PostgreSQL capture v2 binds the approved connection scope by hash;
imported captures remain unverified and never authorize execution.

To use the integrated directory review, create a local `persistivo-engine.json`:

```json
{
  "schemaVersion": 2,
  "engine": "postgresql",
  "version": "16.16",
  "directory": "migrations",
  "mode": "offline",
  "evidence": {
    "ledger": "ledger.json",
    "before": "before.json",
    "after": "after.json"
  }
}
```

Select **Analyze selected project offline**. Review the risk and ledger tables, before/after
catalog graphs, drift filters, verified source navigation and redacted exports. The three
JSON evidence files must follow the documented engine-specific contracts. An optional `policy` JSON filename applies the same scoped policy in the CLI and Control Center.
Existing v1 configurations remain supported; v2 is exclusively for offline review.

From a built repository, use:

```bash
pnpm persistivo engine-static-gate . persistivo-engine.json
pnpm persistivo engine-framework-gate . manifest.json
```

Integrated gate exit codes: 1 = blocking risk policy; 3 = inconclusive static evidence;
4 = blocked input; 2 = invalid invocation. An offline policy-only PASS is not production
qualification. No SQL is executed by these gates. See the
[M2 contracts](https://github.com/Drako01/persistivo/blob/main/docs/M2_STATIC_INTELLIGENCE.md)
for evidence formats, policy wrappers, baselines and security boundaries.

## Rehearse and verify recovery

Review the exact plan, limits and cleanup policy. Approve provisioning and execution separately with
the displayed digests. Persistivo writes only to disposable resources it creates and verifies.
Authored down/forward stages, synthetic invariant checks and independent backup/restore have separate
observations. Cancellation preserves partial outcomes and cleanup state.

![A real SQLite rehearsal with verified backup and cleanup](https://raw.githubusercontent.com/Drako01/persistivo/5cbeff068ea596a799399b6149a9dcb894e8bd83/assets/screenshots/rehearsal-en.jpg)

## Keep evidence visible

Review journals and history, compare compatible runs and preview redacted JSON, Markdown or JUnit.
A local rehearsal result does not approve a production deployment; release qualification is independent.

![A redacted Markdown summary beside the Control Center](https://raw.githubusercontent.com/Drako01/persistivo/5cbeff068ea596a799399b6149a9dcb894e8bd83/assets/screenshots/evidence-es.jpg)

These are real screenshots of the previously installed version working with synthetic data in VS Code 1.149.0.
No customer database or production records are used.

## Get started

1. Install the supplied `.vsix` through **Extensions → … → Install from VSIX**.
2. Open a trusted local project in **VS Code 1.147.0 or later**.
3. Click Persistivo in the Activity Bar. Its Control Center opens in the main editor.
4. Choose **Configure a project**, review the generated configuration and select your SQL directory.
5. Analyze offline. Review the synthetic fixture and both approvals before starting a rehearsal.

Choose English, Spanish (Argentina) or Brazilian Portuguese in **Settings → Language**.

## Operating boundaries

| Area             | Scope                                                                        |
| ---------------- | ---------------------------------------------------------------------------- |
| Offline analysis | Local Windows/macOS/Linux projects; bounded, engine-specific SQL inspection  |
| Source metadata  | Explicitly approved read-only TLS connections or SQLite files                |
| SQLite rehearsal | Newly created synthetic databases; exact native SQLite version checked       |
| Server rehearsal | Trusted Linux Docker host, local digest-pinned images and verified isolation |
| Migration tools  | Explicit SQL exports/manifests; no execution of imported ORM scripts         |

PostgreSQL 16.16, MySQL 8.4.4 and MariaDB 11.4.5 have dedicated integration fixtures.
SQLite uses the editor's native runtime. Remote workspaces, SQL Server and MongoDB are not qualified.
See the [capability matrix](https://github.com/Drako01/persistivo/blob/main/docs/MULTI_ENGINE_QUALIFICATION.md).

## Privacy and safety

Offline by default, without telemetry or implicit source connections. Source access reads metadata only;
migrations never run on source databases. Credentials remain in SecretStorage and never cross the
webview bridge. Cleanup removes only verified owned resources. Unknown, blocked and cancelled outcomes
remain explicit; mutations are never replayed automatically.

[Security model](https://github.com/Drako01/persistivo/blob/main/docs/SECURITY_PRIVACY.md) · [Validation evidence](https://github.com/Drako01/persistivo/blob/main/docs/PRODUCTION_VALIDATION.md)

## Development and releases

Use the frozen pnpm lockfile, `pnpm typecheck`, `pnpm format:check` and `pnpm test:coverage:gate`.
The release workflow automatically publishes the same qualified VSIX to GitHub Releases and both registries (OIDC) when a new accepted version merges into main. Unchanged versions are skipped; tags and confirmed manual runs remain recovery options.
See [release preparation and publisher setup](https://github.com/Drako01/persistivo/blob/main/docs/RELEASING.md).

## License

[MIT](https://github.com/Drako01/persistivo/blob/main/LICENSE). Developed by **Alejandro Daniel Di Stefano** · [ArmotuSitio](https://armotusitio.com.ar).


### Isolated Migration Rehearsal — M3 (0.3.0)

The 0.3.0 candidate includes separate read-only source and disposable execution authority, two-phase approvals, four-engine synthetic rehearsals, bounded snapshots and drift, durable interruption evidence, and fresh-consent cleanup. PostgreSQL uses a restricted owned workspace; MySQL, MariaDB and SQLite execute their typed relational plans. No production SQL replay or automatic recovery. Windows interrupted cleanup is deliberately blocked without equivalent private ownership proof. Local qualification passed on Windows and WSL; publication requires the protected release pipeline.

[M3 contracts and qualification](https://github.com/Drako01/persistivo/blob/main/docs/M3_ISOLATED_REHEARSAL.md).
