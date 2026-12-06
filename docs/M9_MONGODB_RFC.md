# RFC M9 — MongoDB document adapter

Status: implemented candidate subset; exact qualification NOT_RUN. RF-46.1–46.4. No production authority.

## Independent document model

MongoDB 8.0 exact version and digest, not a relational dialect. Fixed synthetic orders model with BSON Int32 keys/amounts, strict JSON Schema validator, explicit expand/backfill/contract, secondary index, down/forward and count/exact key-value/type/index/validator invariants. No arbitrary JavaScript, BSON operators, imported scripts, documents or production data are executed.

## Topology

Standalone and explicitly selected single-node replica set. The latter uses network-none, tmpfs keyfile with restricted permissions, fixed replica name and localhost member, exact primary verification before credentials/bootstrap, and fixed two-document abort/commit/restoration DML probes. No DDL transaction claim, distributed transaction, replication durability, failover or sharding claim. Topology is included in the plan/policy, approvals and journal and cannot be swapped during cleanup. The actual MongoDB build, image digest and container identity must match.

## Metadata and evolution

Source connection is independent metadata-only TLS with pinned IP, trusted mongosh, approved certificate/client digest and fixed least-privilege role. Only catalog/validator/index metadata is queried. Redacted document analysis preserves declared BSON type and required state, constraints digest, index key order, uniqueness, sparsity, partial/TTL semantics. Comparison detects risk of validator removal/weakening, required/type/constraint change, TTL deletion and uniqueness preconditions, with partial absence explicitly unknown. Index-to-field dependency status is declarative, never evidence of business relationship. No raw names, values or credentials in projected evidence.

## Recovery

Native mongodump/mongorestore of the synthetic collection, private bounded archive, separately approved distinct target, exact post-restore observations and exact owned cleanup. Transactions are probed only on the replica topology; no inference from standalone. Same-total and missing-backfill negative variants remain distinct. Interrupted or failed writes are not automatically replayed.

## Qualification

Exact candidate real standalone and single-node replica fixtures and independent restore, denied approval/cancel, data regression, TLS metadata runner, journal plan binding, installed host and localized CLI/UI. Only observed verified evidence can support a capability claim. Unsupported topologies and arbitrary application migration programs remain outside the executable contract.


### Document findings in enterprise review

Native catalog and document analysis use consistent collection/index identity digests. Enterprise projection binds engine/version/scope and the captured identities before carrying document findings into organization policy. Partial absence does not establish resolution. Journal terminal reasons are bounded, localized diagnostics rather than raw server errors.

Independent restore validates captured archive bytes and origin plan/source binding before any destination provisioning. Invalid or duplicate transfer allocations are wiped, including backup observation journal failures. Imported journal enums are exact strings; cancellation is checked during history scanning and journal review.

### RF-46.2 — document definition drift

New document projections retain optional exact validator/index definition digests, cross-check them against full catalog captures, and detect changes to index options (including unique partial-filter changes) and array-item validator constraints. Older projections remain readable; unavailable legacy hashes do not establish a change. Array item interpretation remains partial, not an executable migration contract. Regression tests added; exact-head NOT_RUN. CODE_COMPLETE=NO; no publication authorization.

### Integrated candidate evidence — 2026-12-05

Native crash-recovery qualification now covers abrupt process loss after the first durably observed synthetic up mutation, with a new explicit exact-target cleanup approval and separately bound cleanup journal. No replay/resume authority is granted. Declared catalog absence is evaluated on the missing side, and full TLS envelopes are validated consistently. Both real M9 crash markers are mandatory for v1 WSL acceptance. Native tests NOT_RUN.


### RF-45.2 / RF-46.2 — redacted index and dependency evolution

Mongo catalog comparisons expose individual index changes; missing collections remain unknown at index level, and absence under partial inventory is not deletion. Document comparisons retain both previous and current dependency observations, including unknown disappearance and changed declared-field status. SQL Server risk changes respect missing-side coverage and propagate possible dependency impact even when only risk metadata changed. CLI and localized Control Center share the same results; stale Prisma and approval errors have localized closed diagnostics. Tests written; owner execution pending. No execution or publication authority.

Array item schemas now expose nested redacted type and constraint observations under tagged identities distinct from literal field paths. Multikey index relationships and tuple/conditional validation remain partial. Malformed or inverted constraint bounds are never classified as supported metadata. No validator expression is executed.

### RF-46.2 — index visibility and wildcard dependency review

Native MongoDB projections retain hidden index state (including explicitly unknown malformed metadata). Comparison reports hide/unhide as review-only operational changes without inferring loss of uniqueness or TTL enforcement. Legacy projections without visibility remain readable. Native wildcard key patterns are identified and never mapped to an exact declared field dependency. The localized Control Center exposes these diagnostics and retains collection identity in dependency changes. Regression tests written; execution NOT_RUN. No authority or acceptance change. Baseline e164953c8615000e9f9b91bc7f89a2ba1bb5540d.

### RF-46.2 — index metadata interpretation boundary

MongoDB native analysis explicitly records whether index options were interpretable. Malformed boolean, TTL or filter metadata remains unknown in risk comparisons rather than masquerading as relaxed uniqueness or removed retention policy. Exact definition digests and valid visibility observations remain reviewable; the localized Control Center exposes unknown metadata. Legacy projections remain readable. Regression written, NOT_RUN. Baseline f9e004314807558efaf6085eb42247ab16445322. No execution or release authority.
