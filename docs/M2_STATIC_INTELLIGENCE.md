# PostgreSQL static intelligence candidate

Offline only. Grammar recognizes restricted single-action ALTER TABLE, simple CREATE/DROP INDEX and unfiltered scalar UPDATE/DELETE. No execution or server validation. Unknown SQL remains unsupported; expressions, arbitrary predicates, multi-action ALTER and complex index syntax remain outside the grammar. Static risk findings have rule version, qualitative severity, SHA-256 and source spans; no actual loss, timing or production downtime claim. Waivers bind exact rule/version/hash/span/expiry and cannot enable execution; critical destructive rules and unknown grammar cannot be waived.

Declared metadata comparison preserves identity and scope; missing partial metadata is unknown, not proof of removal. FK graph resolves only declared validated primary/unique targets; residual nodes can be cycles or blocked dependents. Ledger accepts explicit ordered metadata, never reads or edits a live ledger. Matching metadata never proves actual database state.

CLI discovery and central panel expose aggregate static risk; UI details, live read-only catalog/ledger integration, complete parser and E2E remain pending. Commands: pnpm install --frozen-lockfile; pnpm typecheck; pnpm test. Candidate NOT RUN.
