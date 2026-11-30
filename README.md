<div align="center">
  <img src="branding/assets/persistivo-icon-256.png" width="128" alt="Persistivo: protected layers of data and a migration path"/>
  <h1>Persistivo</h1>
  <p><strong>Database Migration &amp; Data Integrity Intelligence</strong></p>
  <p><em>Change the schema. Preserve the data.</em></p>
  <p><a href="https://armotusitio.com.ar">ArmoTuSitio</a> · Visual Studio Code · Local-first · MIT</p>
  <p><a href="docs/README_ES.md">Español</a> · <a href="docs/PRODUCT_SCOPE.md">Product scope</a> · <a href="docs/ROADMAP.md">Roadmap</a> · <a href="branding/README.md">Brand system</a></p>
</div>

> **Status: foundation / pre-development.** This repository contains the proposed product specification, engineering roadmap and original brand assets. No installable extension, CLI or verified runtime capabilities exist yet.

## Why Persistivo?

A migration can execute successfully and still lose data, violate an invariant, block a deployment or leave a schema that cannot be recovered. Persistivo is designed to help engineers examine database changes, rehearse them in an isolated disposable environment and verify explicit integrity expectations before release.

It distinguishes **static risk**, **observed rehearsal behavior**, **verified integrity assertions** and **unknowns**. Successful rehearsal is not a guarantee of production safety.

## Planned capabilities

| Area | Intended capability |
| --- | --- |
| Migration intelligence | Discover ordered migrations, inspect SQL, review destructive DDL and ledger inconsistencies |
| Schema intelligence | Versioned snapshots, dependency graph, schema drift and compatibility |
| Disposable rehearsal | Review exact plan, provision isolated local test database, apply and collect evidence |
| Integrity | Synthetic fixtures, counts, keys, constraints, backfills and explicit business invariants |
| Recovery | Authored rollback, compensating migration and backup/restore rehearsals; verify resulting state |
| Operational risk | Explain engine-specific locking/rewrite concerns and bounded observations |
| Evidence | Baseline comparison, redacted JSON/Markdown/JUnit and release-readiness policy |
| Automation | Shared VS Code/CLI engine and opt-in CI gates |
| Ecosystem | Independent operation with optional evidence exchange |

Target relational engines: PostgreSQL first, then MySQL, MariaDB and SQLite qualified independently. SQL Server and MongoDB are planned expansion tracks, not claimed support.

## Intended workflow

1. Click the Persistivo icon in the Activity Bar. The Control Center opens or focuses in the **main editor area**, never in a sidebar.
2. Select a project, migration source and engine; inspect the offline analysis.
3. Review a disposable rehearsal plan with exact files, identity, limits, fixtures and cleanup.
4. Approve and run the isolated migration; inspect before/after snapshots and integrity assertions.
5. Rehearse recovery when explicitly configured; compare compatible evidence and export a report.

![Animated conceptual Control Center walkthrough with synthetic data](branding/assets/control-center-demo.gif)

*Animated product concept · 12.2-second loop · synthetic data only. Migration analysis, static risk, explicit rehearsal approval, execution journal, integrity and recovery evidence. Not a live recording or proof of implemented features.*

[Static Control Center concept](branding/assets/control-center-concept.svg)

Design benchmark: [Vivativo](https://github.com/Drako01/vivativo). Concept only, not a real screenshot.

## Safety by design

- No automatic database connection, network execution, schema changes or migrations on activation.
- Source databases are read-only metadata sources only when explicitly authorized; **never execute migrations on production or an existing shared database**.
- Rehearsals run against verified, tool-owned disposable databases with synthetic fixtures by default.
- No raw customer data, arbitrary imported scripts or credentials in reports.
- Local-first, deterministic checks; no account or external AI required.
- No promise of zero downtime, automatic rollback correctness or production certification.

## Documentation

See the [documentation index](docs/README.md), [architecture](docs/ARCHITECTURE.md), [safety model](docs/SECURITY_PRIVACY.md), [acceptance checklist](docs/ACCEPTANCE_CHECKLIST.md) and [development mandate](docs/PROMPT_MAESTRO.md). Brand assets and editable sources live in [branding](branding/README.md).

## Development and distribution

Implementation has not started; build and install commands will be documented after the first functional milestone. Planned distribution: Visual Studio Marketplace and Open VSX, subject to qualification and publisher authorization. Contributions and use cases are welcome through [GitHub Issues](https://github.com/Drako01/persistivo/issues).

## License and credits

[MIT](LICENSE). Developed by **Alejandro Daniel Di Stefano** · [ArmoTuSitio.com.ar](https://armotusitio.com.ar). Independent project; no affiliation with database vendors or Microsoft. Trademark and registry name clearance pending.
