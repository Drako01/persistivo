# Synthetic integrity — offline subset

    pnpm build
    pnpm persistivo integrity fixtures integrity-good.json
    pnpm persistivo integrity fixtures integrity-regressed.json

Both commands return 3 because the database/release verdict is INCONCLUSIVE. The good fixture is designed for all synthetic assertions to pass. The regressed fixture deliberately replaces a row with a duplicate without changing total row count, introduces an orphan, amount error, null and missing customer. Inspect simulationResult and checks; no SQL is run.

The strict JSON contract accepts only the existing deterministic orders-edge-cases fixture specification, up to 100 fixed synthetic mutations and 100 unique A000-style assertion IDs. Mutations address generated integer IDs, never raw business data. The evaluator supports order/customer count and identity, missing/null and empty references, duplicate order IDs (excess rows), FK orphan count, integer amount range, sum/min/max reconciliation, selected value preservation, remaining backfill count and status transition. Min/max on empty sets are INCONCLUSIVE. Duplicate identities block selected value and transition comparisons; missing identities count as preservation differences. Status transition requires equivalent unique ID sets. Failed/ambiguous mutation stops simulation; all assertions become INCONCLUSIVE, never extrapolated from a partial sequence.

Reports omit synthetic rows, paths, reference strings and raw mutation data. Exact input, normalized contract and fixture SHA-256 support reproducibility, not authenticity. Central Control Center displays localized counts and explicit synthetic-only status. No source connections, migration execution, runtime invariants, rollback/restore or actual consumer compatibility checks. No M4 exit gate closed.
