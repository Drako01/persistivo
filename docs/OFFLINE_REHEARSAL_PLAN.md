# Offline rehearsal plan — foundation only

    pnpm build
    pnpm persistivo plan fixtures persistivo.json rehearsal-draft.json

The sample contains a placeholder digest and a hypothetical version, not a qualified image. Exit 4 is intentional. The Central Control Center has a localized plan action and redacted digest, blocker count, budgets and synthetic fixture metrics.

The draft binds exact config bytes, project config bytes, ordered migration byte hashes and a deterministic synthetic fixture hash. The plan digest is SHA-256 of the projected JSON. No timestamps or raw SQL are exported. Version mismatch, empty files/statements, unknown SQL, duplicate/gapped ordinals and critical static findings add blockers. Runtime, isolation, target and approval blockers are unconditional.

The fixture generator produces synthetic customers and orders with deterministic IDs, null/empty references, zero and high amounts, statuses and foreign key links. Expected aggregates are design expectations, not observed database assertions.

The target identity contract checks exact container/image/plan/nonce hashes and declared local isolation. It cannot verify ownership, actual image or resource limits, issue an approval or authorize cleanup. No endpoint, Docker socket, source database, provisioner or runner is accessed. Real isolated runtime and real Extension Host qualification remain prerequisites; no M3 gate closed.
