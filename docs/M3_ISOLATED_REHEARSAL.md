# M3 — Isolated Migration Rehearsal (0.3.0)

Candidate version: 0.3.0. Branch-only implementation; local qualification pending. See [master checklist](upgrades/CHECKLIST.md) and [continuity](CONTINUITY_STATE.md).

## Execution and authority

- SourceReadOnly and OwnedDisposable are distinct opaque process-local authorities. Source access is metadata-only; DNS/profile is revalidated before connecting. Rehearsal uses only verified disposable targets.
- Provision and execute are separately approved. Exact digests, expiry and one-use approval bind the plan. Root claims exclude concurrent local processes in the same host/PID namespace; dead claims are not cleanup authority. No automatic replay or retry.
- Docker requires a trusted local daemon, pinned image digest and verified isolation. No implicit pull/reconnect. Private per-resource intents precede creation; final receipts record exact identities. Recovery revalidates receipts, project/plan, daemon and ownership; when a create response is lost, only an exact unique nonce-bound candidate is eligible after new approval. Unknown residue is never marked clean.
- SQLite uses fresh owned file identities and per-resource checkpoints. Unbound partial provisioning can clean only verified identities; the outcome remains partial. Interrupted cleanup on Windows remains blocked.

## Fixtures and observations

Optional commerce fixture: schemaVersion 1, seed, UTC clock, 8–20 rows and profile commerce or duplicate-reference. It generates synthetic tenants, orders, payments, FKs, nulls, duplicates and invariants. PostgreSQL has an optional commerceFixture on its config; MySQL/MariaDB/SQLite use fixture on their relational plan. PostgreSQL/MySQL/MariaDB use native DECIMAL(12,2); SQLite uses exact integer minor units. No production rows or dumps.

Journal v2 records provisioning intent/result, per-statement intent/observation, source SHA and pointer for relational operations, bounded failures, snapshot hashes and cleanup start/result. Historical journals remain readable but do not grant authority. PostgreSQL snapshot artifacts bind the baseline and exact child statement journal chain. Snapshots use bounded catalog/data digests, not raw rows, and the M2 comparator for observed drift. Incomplete observations cannot qualify a successful rehearsal.

The CLI supports explicit digest challenges with --approval-stdin for rehearsal commands, never approve-all. PostgreSQL workspace commands reuse the owned workspace runner. Recovery always requires fresh consent and does not replay SQL.

## Qualification

After code completion follow [Linux/WSL](tests/LINUX-WSL.md) and [Windows](tests/WINDOWS.md). Run new regression suite, complete real-engine matrix, quality and installed VSIX on exact clean SHA. New code remains NOT_RUN; publication not authorized. Historical owner results and outstanding integration/verification are recorded in continuity.

## Evidence binding and interrupted operations

Relational evidence binds the approved plan, observed statement order and phase snapshots. PostgreSQL binds its exact child statement chain and baseline; failed snapshots carry INCOMPLETE rather than a fabricated unchanged outcome. Expected constraint rejection probes record expected and observed SQLSTATE/extended code plus unchanged data/schema. A separately approved cleanup attempt has its own intent/result chain and is available through cleanup-review; it cannot authorize replay or release. Operator workspace tools share the CLI/service path.

The explicit Linux harness tools/relational/test-abrupt-provisioning.mjs exercises process exit after provisioning and before execution, followed by denial and fresh approval. It preserves recovery material on failure. The test does not establish coverage of every intermediate create/receipt failure. All new tests are NOT_RUN on the current revision. See continuity for remaining implementation/qualification status.

## Candidate qualification handoff

Code checkpoint before candidate metadata: `8d8f4a3b895be494f211cf628f72fe62226b07d9`. The candidate manifest and acceptance are both version 0.3.0, with acceptance pending. No PR, tag, merge or publication has been created. The owner must qualify the exact clean HEAD including any formatting-only normalization. The prior 0.2.0 results do not transfer to this SHA.

| Requirement | Implementation and qualification entrypoint |
| --- | --- |
| RF-16.1–16.3 | source adapters and runtime authority; read-only ACL/TLS, identity, source-target rejection tests |
| RF-17.1–17.3 | owned target/SQLite identities, private intent/receipt, trusted Docker policy, live claim; actual first/second create-reply loss and post-provision crash harnesses |
| RF-18.1–18.3 | bound plan, two phases, exact digest and expiry, CLI/Control Center parity, stale/concurrency tests |
| RF-19.1–19.2 | deterministic commerce fixtures, native decimal or integer minor units, exact rejection codes, bounded rows/bytes and reproducibility |
| RF-20.1–20.3 | typed real runners, statement intent/result and source references, transaction/DDL boundaries, abort and classified failures |
| RF-21.1–21.2 | bound baseline/post/failed snapshots, stage continuity, schema drift and actual observed evidence; missing child chain remains incomplete |
| RF-22.1–22.3 | cancellation, own-run exclusion, exact cleanup, residue projection, actual process-death and Docker tests |
| RF-23.1–23.3 | private receipt publication, chain-based review and fresh approval, interrupted Linux cleanup, Windows fail-closed |
| M3.G | exact-SHA quality, four-engine real tests, source TLS, installed VSIX; all new results pending |

See [Windows and WSL candidate qualification](tests/M3-CANDIDATE.md). The three-engine real Docker matrix is `pnpm test:m3:docker POSTGRES_DIGEST MYSQL_DIGEST MARIADB_DIGEST`. It requires official preinstalled pinned images; does not pull, prune, or authorize production operations. SQLite runs in the regular Node test suite and installed VSIX. The local test runner is not a release authorization.

Known capability boundaries: metadata-only source, explicitly supported typed SQL, bounded synthetic data, same-host/PID-namespace run exclusion, no imported execution authority; interrupted Windows cleanup remains blocked. SQLite synchronous statements are bounded and cancellation is checked between operations, not an assertion of asynchronous interruption inside DatabaseSync. Unsupported states remain blocked/inconclusive. New code has not been built, formatted, or tested in the connector environment.

## M3 — calificación local aceptada (0.3.0)

RF-16–23: subset implementado y sometido a calificación local integral Windows/WSL más revalidación TLS/VSIX. M3.G local PASS. Referencia del candidato funcional y evidencias: [CONTINUITY_STATE.md](CONTINUITY_STATE.md). Las entradas anteriores NOT_RUN y pendientes son históricas. Se autoriza PR con AutoMerge condicionado a CI obligatorio; publicación todavía pendiente. Los límites funcionales del subset y el bloqueo de cleanup Windows interrumpido permanecen vigentes. No se declara producción general ni soporte ilimitado de SQL.
