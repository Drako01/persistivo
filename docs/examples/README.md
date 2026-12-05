# Persistivo CI examples — 1.0.0 candidate

These workflow templates are not active in this repository. Copy only after reviewing the target repository and the runner trust boundary. Use the exact trusted Persistivo checkout and the pinned Node/pnpm versions. The offline gate accepts only local project/framework/enterprise review. It uploads a redacted digest/count summary, never credentials, SQL text, or source paths. Exit 0 is a static PASS only, 1 is a failed/blocked policy, 3 is inconclusive, 4 is malformed/blocked execution. An inconclusive result must not be promoted to release authorization.

The owned example requires explicit synthetic approval, exact official image digest and SQL Server Developer license acceptance. The test fixtures use isolated disposable resources; no production source or existing container is authorized. Do not invoke these examples on an untrusted checkout, or allow user-provided source to run with privileged CI secrets. Do not retry mutations after ambiguous outcomes.

Existing Quality and release workflows remain authoritative. These examples do not replace the six-engine validation matrix or installed VSIX acceptance.
