# Qualification evidence and release dossier

## Offline consistency and risk policy

Discovery rechecks the selected root and directory identity, enumerated source set and every exact file digest before emitting its review. This is a bounded consistency check in a trusted local directory, not a filesystem snapshot or proof against hostile concurrent writes.

`policy-review ROOT CONFIG WAIVERS` reads a strict risk-waiver-policy v1 with explicit UTC asOf and exact ruleId, ruleVersion, sourceHash, start/end, owner, reason and expiry. Duplicate scope is invalid, ambiguous identical-source findings are never waived, and non-waivable critical findings remain open. Reasons and owners never leave the local review. Historical asOf is declared, not trusted time or release authorization.

`native-manifest ROOT SELECTION` also supports explicit native-revision-selection v1: Alembic revision/down_revision/depends_on/path projections (deterministic dependency order; reject cycles and missing parents) and TypeORM name/timestamp/path projections (unique 13-digit timestamp). SQL exports only; never import Python or TypeScript. Liquibase native ledger projection accepts id/author/orderexecuted/md5sum/exectype from a single changelog scope; native MD5 is incomparable with raw SHA-256, MARK_RAN and SKIPPED are unknown. No framework command or live database access.

`project-portfolio ROOT INDEX` reviews all explicitly indexed disjoint project roots with global limits and revalidates reviewed files. Unavailable projects remain visible as ordinal-only entries. No paths or source text in reports.

## Per-statement Docker candidate

After `pnpm build`, run `node tools/postgres/qualify-statements-docker.mjs ROOT DRAFT` only on a trusted Linux host with the explicitly selected pinned PostgreSQL 16 image already present. Two separate interactive digest approvals include the full fixed statement program. Ownership, configuration, isolation and remaining budget are rechecked before opening a persistent psql session and before each statement. Only fixed allowlisted statements, no imported SQL; groups remain on their own session. Acknowledgements use unpredictable markers, bounded output, validated SQLSTATE and bounded timeout; no retry after unknown. The same session implementation is exercised by the private-cluster integration harness. Cleanup follows the existing exact-target rules. Typed group and statement fixture modes are mutually exclusive because they share a schema.

The child journal binding is persisted before execution and contains parent run, configuration, target, execution and fixed-program digests. Review independently revalidates every observed fixed snapshot digest. `bound-statement-review ROOT RUNID` checks the child and parent chain and cleanup claims. `statement-review ROOT RUNID [json|markdown|junit]` exports a redacted review; `statement-compare ROOT BEFORE AFTER` compares exact fixed plans only. A consistent local claim is not authenticated Docker evidence or production authority. Real Docker mode remains NOT RUN until performed on an eligible host.

`qualification-history ROOT all` enumerates the four journal families (runtime, typed, independent, statement) and distinguishes interruption, corruption, residual uncertainty and matching parent bindings. It is read-only; no recovery mutation, deletion or cleanup authority.

## Dossier

`release-prepare ROOT SELECTION` emits an exact draft from a release-selection v1 JSON (see fixtures/release-selection.json); it binds project config and normalized offline report, optional policy, runtime draft, Docker suite and bound statement run by digest. User saves the draft explicitly. `release-review ROOT DOSSIER [json|markdown|junit]` recomputes local source and policy evidence and reconciles runtime references. MATCHED means local consistency, UNVERIFIED means an internally consistent but unauthenticated local claim, BLOCKED/INCONSISTENT/NOT_RUN remain distinct. Actual VSIX, real Extension Host, accessibility, coverage, performance, engine parity, signed provenance and owner publication approval are separate gates; no arbitrary imported PASS flag. Release remains INCONCLUSIVE even if all local references match. JUnit includes a release error and exit code 4.

Eight new localized central operations use existing host-mediated prompts and trust/nonce checks. The release draft opens as an untitled JSON editor, no automatic write. No change to visual identity, Activity Bar launcher or central panel model.

## Build, performance and coverage

`pnpm test` now reports core coverage using Node 22 native coverage, with all existing tests retained. `pnpm test:coverage:gate` enforces the documented 80% branch target separately; the threshold is not claimed until measured. `pnpm test:benchmark` runs three deterministic 5 MiB / 100-file / 2000-statement synthetic discovery samples with exact output digests, environment and timing. The test suite runs one real sample; no production timing extrapolation or 500-file support claim. Existing file and SQL limits unchanged.

Candidate packaging now inventories all expected local build files and the frozen lockfile before and after VSCE, compares package inventory and canonical manifest, rejects omissions, extras and byte drift, writes build-inventory.json. ZIP inspection rejects case-folded duplicate entries and strict JSON rejects duplicate/prototype keys. This is unsigned local build provenance, not authenticated source revision or SBOM of the VSCE toolchain. Actual packaging and installed host qualification remain NOT RUN; no downloads or publication added.

## Remaining gates

Real Docker qualification, actual VSIX packaging/install, real Extension Host and visual/accessibility acceptance, authenticated provenance, source connectors and additional engine qualification remain independently gated. No arbitrary SQL, publication or scheduled continuation. The candidate is not a declaration of release readiness.
