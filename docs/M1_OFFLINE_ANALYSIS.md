# M1 offline analysis increment

Node 22.16+, pnpm 10.11.0. Run:

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm analyze fixtures migrations 16
```

The CLI accepts an explicit project root, direct child directory and declared PostgreSQL version. It reads only bounded SQL files with numeric underscore-prefixed names. It reports SHA-256, ordering, gaps, duplicates and lexical spans (UTF-16 offsets, exclusive end). Exit 3 is deliberately inconclusive; no semantic SQL validation or release gate is implied. Exit 2 is usage; exit 4 is blocked. No DB, shell, SQL execution, network, or raw SQL in output. File names may be sensitive; output is local and not an evidence export.

Scope: partial RF-01/02/03/04 and RNF-02/03/04/12. File identity and symlink checks reduce races but are not a sandbox or full adversarial TOCTOU proof. Directory traversal is not recursive. Other migration conventions, real PostgreSQL grammar/catalog, workspace trust and central extension UI are pending. Prettier is pinned and scripts provided; formatting gate and coverage floor are pending. Real engine and Extension Host tests are NOT RUN. No acceptance ID is closed.

CI is configured to run frozen install, typecheck and unit/integration tests on three platforms. Results pending; record exact tested SHA before closing any requirement.
