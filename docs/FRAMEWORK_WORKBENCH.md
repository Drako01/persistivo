# Framework and evidence workbench

## Supported inputs (offline only)

| Framework  | Supported offline inputs (no native tool execution)                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Flyway     | Native discovery of `V`, `R__` (repeatable) and paired `U` (undo) SQL; `flyway_schema_history` projection; checksums not comparable |
| Prisma     | 14-digit timestamp directory / migration.sql; exact `migration_lock.toml` provider binding                                          |
| Go Migrate | Paired numbered `.up.sql` / `.down.sql`; gaps reported; dirty version state only, no inferred history                               |
| Goose      | Numbered SQL with exactly one `-- +goose Up` and one `-- +goose Down` directive; other directives and SQL Server `GO` rejected       |
| Liquibase  | Local JSON/XML/YAML changelog subset: one relative `sqlFile` per changeset, optional explicit rollback; no includes or preconditions |
| TypeORM    | Reviewed SQL phase export and metadata history projection; no JavaScript or TypeScript invocation                                    |
| Alembic    | Reviewed SQL phase export and declared revision/head graph; no Python invocation                                                     |

A versioned Persistivo manifest explicitly declares order, IDs, SHA-256 of exact bytes and dependencies. No native tool execution or network. Paths are relative, bounded, with symlink rejection. The manifest is not a native framework format or proof that order matches a real applied ledger. Dependency analysis distinguishes missing edges, cycles, forward references and descendants. SQL remains partial grammar diagnostics, never applied. Native checksums cannot be compared with raw SHA-256; explicit ledger state and exact file digest are claims, not live observations.

## Try the fixtures

`pnpm build` then `pnpm persistivo framework-analyze fixtures framework-flyway.json` or any of the seven framework fixture manifests. `pnpm persistivo framework-ledger fixtures framework-flyway.json framework-ledger.json` demonstrates a raw digest match and a native checksum that is not comparable.

## Evidence exchange

`pnpm persistivo exchange-export fixtures framework-flyway.json probato-pr` emits a redacted JSON envelope on stdout, exit 4 by design. Consumers: probato-pr, contractivo, noditrivo, orquestivo, vinculivo, vivativo. The envelope is a proposed producer contract; actual consumer compatibility requires separate acceptance. No API, IPC, publication or write to another repository. To review a saved envelope, `pnpm persistivo exchange-import ROOT FILE [SHA256]`; `exchange-compare ROOT BEFORE AFTER` only compares the same consumer, framework and manifest. Both remain inconclusive. Names, paths, SQL and native checksums are excluded from reports.

The central editor now groups all operations by intent and exposes framework analysis, ledger and exchange review through host-mediated prompts. No execution controls. Real VS Code host and accessibility visual acceptance pending.

The [native ingestion candidate](NATIVE_RELEASE_ENGINEERING.md) adds bounded path/version draft generation and a strict Liquibase JSON sqlFile subset; the original export profiles and execution restrictions remain unchanged.

Framework phase create-only approvals are now bound to the canonical workspace directory identity and the exact reviewed bytes. Replacing the workspace or copying the draft to another directory requires a new approval; selected inputs are revalidated immediately before publication.

### RF-41/43/45.2 — SQL Server phase workbench

The existing phase selection, preview, create-only publication, discovery and Control Center contracts now accept SQL Server 2022 explicit SQL exports. Seven framework selection contracts share the restricted T-SQL inspector, statement spans, transaction groups, redacted forward/rollback dependencies and unknown coverage. Native discovery covers Flyway, Prisma, go-migrate and the supported two-directive Goose subset; Goose rejects GO inside combined phases. Prisma's provider lock binds SQL Server explicitly. The discovery confirmation reuses its original workspace identity and rechecks inventory before publication. No new runtime execution authority. Tests written; exact-head qualification NOT_RUN; CODE_COMPLETE=NO.


### RF-41/43 — Prisma provider binding

Prisma native discovery now emits phase selection schema 3, binding the exact migration_lock.toml SHA-256 or observed absence to the derived migration directory. Review and re-publication recheck provider and lock bytes; added, removed or modified locks invalidate the review. Legacy schema 1/2 selections remain readable without implying provider binding. The Control Center exposes the bound provider/digest/absence in three locales; regression covers CLI-shared review, changed bytes, wrong provider and formerly absent locks. No new execution authority. Tests written, exact-head NOT_RUN. CODE_COMPLETE=NO; no PR or release.


### RF-39/41/43 — framework onboarding and native discovery publication

Added one localized onboarding entry for the database wizard and all seven framework paths, reusing existing editor operations and source slots. Native discovery preview/publish is now a shared adapter with CLI parity, root identity, exact report/ledger/source digest consent and create-only publication. Regression coverage includes stale approval, no overwrite and localized routing. No execution authority or acceptance changes. Code written; owner execution pending.


### RF-39/41/43 — manifest publication parity

Explicit SQL selection and local Liquibase changelogs share a create-only digest approval adapter across CLI and UI. The approval binds the workspace identity, exact selection/changelog bytes and SQL manifest; publication rechecks immediately before linking and refuses stale, cancelled, cross-workspace and duplicate publication. The old read-only CLI commands retain output compatibility. New preview/publish commands and adversarial tests are written; owner execution pending. No execution or release permission granted.
