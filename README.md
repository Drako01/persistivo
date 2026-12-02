# Persistivo

**Change the schema. Preserve the data.**

Inspect database migrations, rehearse changes on disposable databases and review evidence from one
Control Center in VS Code. PostgreSQL, MySQL, MariaDB and SQLite have independent capability profiles.

[Español](https://github.com/Drako01/persistivo/blob/main/docs/README_ES.md) · [Português](https://github.com/Drako01/persistivo/blob/main/docs/README_PT.md) ·
[Report an issue](https://github.com/Drako01/persistivo/issues)

![The installed Persistivo Control Center](https://raw.githubusercontent.com/Drako01/persistivo/5cbeff068ea596a799399b6149a9dcb894e8bd83/assets/screenshots/overview-en.jpg)

## Review before running

Analyze configured SQL migrations offline: order, exact hashes, destructive changes, dependencies,
schema differences and migration ledgers. Open findings in their verified source files.
Static findings describe potential risks, separately from observed execution outcomes.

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

These are real screenshots of the installed extension working with synthetic data in VS Code 1.149.0.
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
