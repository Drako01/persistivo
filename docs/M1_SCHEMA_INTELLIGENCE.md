# M1 PostgreSQL schema intelligence

Run `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test` and `pnpm analyze fixtures migrations 16` (exit 3: incomplete evidence).

The bounded grammar recognizes simple CREATE TABLE with scalar/limited parameterized types, column nullability and inline PRIMARY KEY or UNIQUE; DROP TABLE; TRUNCATE TABLE. It recognizes structure, not PostgreSQL server validity. All reports are non-executable. Unknown expressions, procedural statements, ALTER, DML, unsupported tokens, invalid subset syntax, and ambiguous lexical boundaries are never interpreted as validated SQL. File-relative UTF-16 spans and one-based line/column are exported; SQL literals and parsed identifiers are not exported by this parser.

The catalog normalizer accepts explicit declared metadata, not live observations. It validates object identities and namespaces, preserves case and ordered column lists, validates column references, rejects unknown fields and unsafe type descriptors, and records incomplete capability. The synthetic fixture is not an observed database. No defaults/check expressions, referential actions, index expressions/order, other object types, timestamp/digest or verified catalog access yet. Identifiers may be sensitive; do not export catalog outside local use without a future redaction gate.

No database network, SQL execution, shell, external dependencies or publication introduced. Full grammar and reserved keyword qualification, verified real PostgreSQL catalog, runtime privacy and E2E remain pending. Candidate tests are NOT RUN at authoring.
