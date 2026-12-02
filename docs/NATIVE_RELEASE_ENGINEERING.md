# Native ingestion and release engineering

## Offline inputs

- `native-manifest ROOT SELECTION`: explicit native migration paths for Flyway versioned SQL, Prisma timestamp directories, golang-migrate up-only SQL. Numeric version order (BigInt), duplicate normalized versions rejected. No automatic discovery, dependency inference, native scripts, repeatables, implicit down or execution. The JSON manifest draft is emitted to stdout or an explicitly opened untitled editor; paths and IDs are local, not a redacted report. Save it manually if intended.
- `liquibase-manifest ROOT CHANGELOG VERSION`: strict native JSON databaseChangeLog with one sqlFile per changeSet and relativeToChangelogFile=true. Preserves declared order; IDs are author.id with dot-free components. No includes, contexts, rollback, inline SQL, property substitution or XML/YAML. Existing manifest requires exact bytes of referenced SQL.
- `native-ledger ROOT MANIFEST PROJECTION`: exact metadata-only projection. Flyway rows contain installed_rank, version, checksum, success; signed integer checksum is native, null is unavailable. Prisma rows contain migration_name, checksum, finished, rolled_back, explicitly ordered by exporter; unfinished/rolled back is unknown. No business data or database access. Golang-migrate current-version state is not a complete history and is rejected. Ledger checksums are not raw file hashes.
- `native-compare ROOT BEFORE AFTER`: verifies both manifests against current files; for distinct historic bytes use two disjoint roots via project index. Change classification is static and does not prove causation.
- `project-review ROOT INDEX ID`, `project-compare ROOT INDEX BEFORE:AFTER`: project-index v1 contains projects with id, directory and manifest. No overlapping roots, links or traversal; only explicitly selected projects are read. Reports expose ordinals, counts and digests, not paths or SQL. The root must be a trusted local workspace.
- `retention ROOT POLICY`: runtime-retention-review v1 with explicit UTC asOf, days 1–365 and keep 1–100. Protected: interrupted, corrupt, residual, evidence missing, future/invalid timestamp. Other records may be flagged for manual review only. No deletion or cleanup authorization.
- All these commands exit 4 (blocked/nonexecutable), even with structurally valid output. The central Control Center adds four localized host-mediated actions. Native manifest preview is untitled and requires manual save.

Examples after `pnpm build`:

```sh
pnpm persistivo native-manifest fixtures native-selection.json
pnpm persistivo liquibase-manifest fixtures liquibase-changelog.json 16.16
pnpm persistivo retention fixtures retention.json
```

## Local release candidate (not publication)

The project now pins `@vscode/vsce@4.1.1` as a development dependency. Use
`pnpm package:candidate node_modules/@vscode/vsce/vsce 4.1.1` after the frozen dependency installation.
The standard extensionless VSCE entry point is supported; exact version checking remains mandatory.
Candidates and their checksum, inventory, inspection and SBOM are written to a unique directory under
`dist/persistivo-release-*`. Packaging disables VSCE's relative-link and issue-link rewriting to preserve
the reviewed Markdown bytes. The README keeps the SVG concept as an ordinary link because VSCE rejects
embedded SVG images. The packager does not install dependencies or publish.

The real candidate and installed-byte smoke passed on 2026-12-02; see
[continuity](CONTINUITY_STATE.md) for the exact artifact, 254-file verification and acceptance limits.
On Windows, use the visible IDE terminal for GUI tests. Installation/listing use the CLI bundled with
the supplied trusted editor; missing, ambiguous or linked installations are rejected. No shell is used.
Statements below that packaging/installation are NOT RUN describe the earlier checkpoint.

`pnpm package:candidate ABSOLUTE_TRUSTED_VSCE_JS EXACT_VERSION` builds then runs only the operator-supplied VSCE installation using fixed argv and checks its reported exact version. The operator is responsible for independently verifying that toolchain and its dependencies. No install/download or publish command is invoked. A temporary candidate directory contains VSIX, SHA256SUMS, inspection.json and CycloneDX 1.5 packaged-file inventory. No signing, dependency-toolchain SBOM or build provenance is claimed. File inventory is not source authenticity.

`pnpm inspect:vsix ABSOLUTE_VSIX` validates bounded ZIP metadata, allowlisted archive paths, duplicate names, CRC, file hashes, required entries and extension package identity. It does not verify VSIX XML semantics or install the package. Archive validation tests use synthetic ZIPs, not an actual VSCE artifact. Actual packaging and installation against a real Extension Host remain NOT RUN until observed. Existing local host smoke is separate; do not mark Activity Bar/UX as qualified from command smoke.

## Remaining gates

Native scripts, general Liquibase changelogs, Goose up/down directives, TypeORM/Alembic native execution, real consumer compatibility, per-statement runtime observation inside multi-statement transaction groups, true retention deletion, actual Docker/Extension Host qualification, additional database engines, signed provenance and release acceptance remain pending. No source writes, arbitrary SQL, other-repository writes, publication or scheduled continuation.


See [PRODUCT_QUALIFICATION](PRODUCT_QUALIFICATION.md) for the per-statement private-cluster candidate, native review, redacted evidence removal, combined interactive Docker qualification and exact installed VSIX/Extension Host checks. Candidate execution remains subject to the documented gates; no publication or production authority.


See [RELEASE_DOSSIER](RELEASE_DOSSIER.md) for exact source revalidation, strict risk waivers, parent-bound statement Docker candidate, native revision projections, qualification history, fail-closed release dossier, measured offline performance/core coverage and unsigned build-to-VSIX inventory. Actual Docker and release acceptance remain independently gated.
