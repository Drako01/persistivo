# PostgreSQL catalog capture — candidate

## Current scope

Use the versioned synthetic sample fixtures/catalog-capture.json with:

    pnpm build
    pnpm persistivo capture fixtures catalog-capture.json

Exit 3 is intentionally INCONCLUSIVE. The optional fourth argument is a pinned SHA-256 of the exact input bytes. It does not authenticate the report. The central editor offers the same action in EN/es-AR/pt-BR, using host prompts and Workspace Trust.

The reviewed manual extractor tools/postgres/catalog-capture.sql uses only fixed pg_catalog queries, explicit schema selection, a repeatable-read read-only transaction, local search_path, timeouts, row limits and rollback. It captures tables, column metadata, supported constraints and simple indexes, with counts of omitted relation/constraint/index categories. Default and check expressions, business rows, credentials, partial/expression indexes and unsupported object types are not captured. The raw file contains catalog identifiers: treat it as sensitive and do not upload it or commit actual source captures.

Only on a separately approved, isolated synthetic PostgreSQL fixture with a verified read-only role, a developer may review the script and run psql with an explicitly selected connection (never credentials in command arguments):

    psql -X -qAt -v ON_ERROR_STOP=1 -v scope=public -f tools/postgres/catalog-capture.sql > catalog-capture.json

The CLI/extension does not call psql, provision resources, connect to sources or execute migration SQL. Use a single non-system simple schema. Unsupported type descriptors, duplicate objects, truncated captures and inconsistent references fail closed. Format range 14–18 is not runtime support. The script has not yet been executed against a real server; permissions, version matrix, transport, TLS, catalog coverage and real Extension Host are NOT RUN.

Dependency graphs separate actual strongly connected components (including self-reference) from downstream cycle-blocked objects and propagate unresolved references. These are static graph observations, not proof of invalid migrations or runnable ordering.
