# Offline CLI and evidence candidate

Build: `pnpm install --frozen-lockfile && pnpm build`.

Commands (the existing `pnpm analyze` is unchanged):

```sh
pnpm persistivo validate fixtures persistivo.json
pnpm persistivo analyze fixtures persistivo.json
pnpm persistivo catalog fixtures/catalog postgresql.json
pnpm persistivo compare fixtures/catalog postgresql.json postgresql.json
pnpm persistivo ledger fixtures persistivo.json ledger.json
pnpm persistivo report fixtures persistivo.json json
pnpm persistivo report fixtures persistivo.json markdown
pnpm persistivo report fixtures persistivo.json junit
pnpm persistivo gate fixtures persistivo.json
```

Inputs are explicit local roots and direct JSON leaf files, bounded and read with the same handle verification as migrations. No discovery of credentials, network or live database. JSON config requires exactly schemaVersion, engine, version, directory, mode. Ledger is declared metadata, not observed. Catalog digests distinguish raw bytes and normalized metadata. Summary projection omits object names and raw SQL; SHA-256 hashes and ordinal/position metadata remain sensitive in some contexts. No automatic exports, persistent history, raw data or secrets. CLI writes only stdout/stderr; use explicit local redirection after inspection. Exit 0 only for configuration shape validation, 2 usage, 3 inconclusive, 4 blocked. JUnit intentionally contains an error for mandatory runtime evidence missing. No gate returns release PASS.

Central panel includes bounded localized static findings. Real Extension Host UX, full dialect parser, actual read-only catalog/ledger, signed evidence, atomic history, baseline import, fixture rehearsal and release gates remain pending. Tests: `pnpm typecheck`, `pnpm test`; candidate NOT RUN when authored.

The same configured/catalog/compare/ledger adapters and redacted evidence formats are now exposed via the central UI; see [CENTRAL_OFFLINE_WORKFLOWS](CENTRAL_OFFLINE_WORKFLOWS.md). CLI remains unchanged.
