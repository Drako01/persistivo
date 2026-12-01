# Offline journal review

    pnpm build
    pnpm persistivo journal fixtures run-journal.json

The fixture is a synthetic declaration of an interrupted statement with uncertain outcome. The command and central editor show blocked status, counts, pending statement, cancellation and residual resource diagnostics. Optional SHA-256 pins exact input bytes, not authenticity.

The strict schema uses sequential UTC events, fixed event kinds, one declared target digest, exact statement order, at most one active statement, no retry after failure, cancellation and unknown outcome handling, and explicit cleanup transitions. No arbitrary messages or SQL. A claimed cleanup is not verified cleanup. Unknown resources and interrupted operations require manual verification; no imported event enables execution, resume or cleanup.

Explicit archival:

    pnpm persistivo journal-archive fixtures run-journal.json

Writes only journal-review-<input SHA256>.json to the selected local root. Identical review is idempotent; conflicting existing bytes are preserved and block the operation. Publication uses an exclusive temporary file and same-directory hard link; no overwrites. Temporary identity is checked before removal; uncertainty blocks. Use a trusted local filesystem that supports hard links, not an adversarial or concurrently replaced directory. No guaranteed power-loss durability of directory entries and no retention policy yet. The source journal is never changed. Exit 4 intentionally represents blocked runtime even when review/archive succeeds.

No actual container, process, source database, runtime journal, approval, cancellation or recovery operation is available. All imported observations remain external-unverified.
