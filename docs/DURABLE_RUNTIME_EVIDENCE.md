# Durable runtime evidence candidate

The offline manifest binds the existing ordered file SHA-256, statement UTF-16 spans, ordinal and exact UTF-8 slice hash to project/draft/plan digests. It reads the plan before and after discovery and rejects inconsistent source sets. Revalidation is diagnostic, not approval: an attacker can modify files after any read. There is no general SQL runner.

`pnpm build` then `pnpm persistivo execution-manifest fixtures persistivo.json rehearsal-draft.json` (exit 4). The central panel shows redacted counts and manifest/plan hashes. The manifest does not contain SQL or filenames.

The interactive fixed-fixture qualification harness prints a random run ID, publishes sequential immutable JSON checkpoints before each phase, and records terminal cleanup. Each entry links to the SHA-256 of exact previous bytes. A failed write stops new operations; ownership-verified cleanup is still attempted. File sync and same-directory hard-link publication avoid overwrite; directory sync is Linux-only. A crash, incomplete tail, missing or altered predecessor, concurrent filesystem replacement, or unknown cleanup is not a successful run. Use a trusted local hard-link-capable filesystem. No automatic deletion/retention or crash-durable guarantee for every filesystem.

`pnpm persistivo runtime-journal ROOT RUNID` (exit 4) inspects only that run's sequence. Read-only review reports interruption, claimed result, residual risk and cleanup claims. Hash chains are not signatures and a truncated prefix may look like an interrupted run. No imported/local journal grants a runtime capability, resumes SQL, or deletes Docker objects. The reviewed interactive target identity must be retained by the operator for manual review; raw IDs and nonces are excluded from checkpoints.

The fixed SQL candidate checks catalog column/nullability counts, a real unique-constraint failure inside a PL/pgSQL subtransaction and explicit committed forward compensation, in addition to earlier rollback/backfill checks. Only the fixed synthetic fixture is in scope; these new statements have not run against PostgreSQL in this session. Physical backup to a second independently owned target and real source/host E2E remain pending.

Version 2 checkpoint chains add the fixed backup phases; legacy version 1 chains remain reviewable. Terminal reports are separately immutable and reconciled against the exact journal digest; see [RUNTIME_BACKUP_EVIDENCE](RUNTIME_BACKUP_EVIDENCE.md).
