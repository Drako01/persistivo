# Release preparation

## Build and qualify

Run `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm format:check` and
`pnpm test:coverage:gate`. `pnpm test:release` packages one VSIX and tests its exact installed bytes in
VS Code 1.147.0 and 1.149.0. It downloads those official editor versions when absent.
On Linux, use `xvfb-run -a pnpm test:release`.
Set `PERSISTIVO_SOURCE_SHA` to the exact Git revision being qualified.

The output under `dist/release` contains the VSIX, SHA256SUMS, packaged-file SBOM, build inventory,
inspection and qualification receipt. The same VSIX is used for manual upload and automated publishing.
Local receipts establish consistency; GitHub signs the artifact's provenance during an authorized release.

## Publisher registration

Register the following trusted publisher policies in both registry accounts before the first automated run:

| Field                          | Value       |
| ------------------------------ | ----------- |
| Owner                          | Drako01     |
| Repository                     | persistivo  |
| Workflow                       | publish.yml |
| Marketplace publisher          | armotusitio |
| Marketplace GitHub environment | marketplace |
| Open VSX namespace             | armotusitio |
| Open VSX GitHub environment    | open-vsx    |

Use [Marketplace Trusted Publishing](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
and [Open VSX Trusted Publishing](https://github.com/eclipse-openvsx/openvsx/blob/main/cli/README.md).
These account registrations are prerequisites; committing the workflow does not create them or accept agreements.
No PAT secrets are needed. Restrict the GitHub environments to the release refs and add owner approval if desired.

## Publish

Merge a release PR with a new version in `package.json`, matching finalized CHANGELOG and
accepted `release/acceptance.json`. After all four PR Quality jobs pass, the merge into main
automatically starts `publish.yml`. Quality runs on PRs targeting main only; it is not repeated after merge. The publish workflow verifies the exact tested PR tree, four successful checks and its existing installed-tested artifact. No manual tag, manual VSIX build or workflow dispatch is needed.
Unchanged-version merges are skipped and downgrades rejected; the owner-authorized 0.1.1 repair
is limited to its exact failed base revision and release-tooling paths.

The workflow requires the release revision to equal current main and the exact tested PR tree.
Documentation-only patch authorization is not a new manual UI certification; scope and all CI
and artifact gates remain enforced. Other releases require qualified acceptance.

GitHub Releases creates or verifies the exact version tag and publishes changelog notes, the
same tested VSIX, SHA256SUMS, SBOM, inventory, inspection and qualification receipt. It never
overwrites existing assets. Marketplace and Open VSX wait for GitHub Release verification,
then publish the identical bytes with pinned VSCE/OVSX OIDC tools. Configure the trusted
publisher policies and GitHub environments for the main branch as well as release tags.

For recovery, use the matching tag or run `publish` on main with `PUBLISH_PERSISTIVO`,
the exact manifest version and the selected destination. No recovery route rebuilds the VSIX.
A failed job remains failed until diagnosed; never replace the qualified artifact.

## Preventing premature merges

The required offline-core PR jobs run `node tools/release/check-release-metadata.mjs`
before the normal qualification steps. It shares the manifest, changelog and acceptance
validator with release-plan. A new version with pending acceptance cannot pass those
checks. Qualified metadata records the owner-approved release scope; it does not replace
the exact-head CI checks, artifact verification or independent human UX qualification.
For a new version, record owner acceptance before requesting merge and let CI qualify
the resulting exact PR head.

If a new version was already merged with pending acceptance (as in 0.2.0 / PR #35),
correct acceptance through a same-version PR and wait for all required checks on its
new head. Merge without bypassing protections, then dispatch publish from main with
confirmation PUBLISH_PERSISTIVO, the unchanged version, and registries both.
The existing failed run is bound to the old commit and must not be rerun for recovery.
The recovery workflow verifies and reuses the corrective PR's exact qualified artifact,
never the old tree's VSIX. Do not bump the version merely to retry an unpublished release.


## Stable 1.0 acceptance

The candidate remains pending until the owner has reviewed the Windows, WSL and native consumer/Harness validation logs on the same reviewed source SHA and recorded their SHA-256 digests. The qualified acceptance document requires a v1 object with reviewedSourceSha, priorVsixSha256 (exact published 0.5.0 artifact), localReports (one each windows/wsl/contracts with sourceSha, result PASS and logSha256), ownerAcceptance, operatorAcceptance and visualAcceptance. These are explicit owner declarations, not signed test attestations. Do not fill in unobserved results. After qualification, only acceptance.json and CHANGELOG.md may change before the PR's exact-head Quality; any other source change requires new owner validation. Hosted Quality downloads and verifies the exact prior VSIX and exercises both upgrade hosts. Publish rejects NOT_RUN or mismatched prior hashes for 1.0.0 and reuses the qualified artifact. Existing pre-1.0 release gates remain intact.


### Owner acceptance preparation

Local Windows/WSL qualification requires `PERSISTIVO_PRIOR_VSIX` and `PERSISTIVO_PRIOR_SHA256` for the exact published prior VSIX (0.5.0 for 1.0.0). The contracts runner also requires `PERSISTIVO_EXPECTED_SOURCE_SHA` matching the other two hosts. After actually reviewing successful logs, the owner can run `node tools/release/prepare-v1-acceptance.mjs WINDOWS_LOG WSL_LOG CONTRACTS_LOG PRIOR_VSIX PRIOR_SHA256 --accept-owner --accept-operator --accept-visual` to preview qualified acceptance JSON. This performs no Git or registry writes. It rejects absent/mismatched scope, upgrade, runtime and contract markers. The preview is not signed evidence or a substitute for reviewing every test result. Apply acceptance and finalize changelog only after the actual owner decisions.

For 1.0.0, the pre-merge metadata gate additionally verifies the reviewed SHA is a real ancestor with pending acceptance, and that only acceptance (required) and changelog (optional) changed. Quality uses full Git ancestry for that check without adding a fifth required job. Acceptance preparation requires the explicit offline-quality marker, exact-SHA M3/M4/M5 matrix markers and pending human acceptance markers from local scripts.

### Fast local qualification (1.0.1)

The Windows, WSL and contracts runners share `tools/validation/v1-common.sh`. Expensive stages run through `run_stage`, which keys each stage on its shell function body, an environment fingerprint (toolchain, image digests, native clients, prior VSIX) and the committed blob ids of its declared input paths (`tools/validation/stage-evidence.mjs`). Passed stages are recorded under `~/.cache/persistivo-validation` (override with `PERSISTIVO_VALIDATION_STORE`).

- Rerunning on the same commit after a failure replays the passed stages (`STAGE_REUSED=... FROM_SHA=...` plus their markers) and resumes at the failed one.
- After a new commit, only stages whose inputs or environment changed run again. Engine stages depend on `packages/core`, `packages/adapters`, `packages/cli`, `tools/relational`, `tools/postgres` and the lockfile, so UI, docs or runner-only changes do not rerun the Docker matrices. Test, benchmark and release stages depend on the whole tree.
- `--fresh` ignores every record. `PERSISTIVO_VALIDATION_JOBS` (default 3) bounds concurrency.
- On WSL, the M3–M5 lanes (one per engine, defined once in `tools/relational/docker-matrix.mjs`) and the MySQL/MariaDB TLS sources run concurrently, then both M9 engines run together. The product's 180 s server-rehearsal budget and the fixtures' readiness probes are fixed; running every engine at once on one host exhausted them (INCONCLUSIVE rehearsals, SQL Server not ready), so the groups stay separate. Outputs are printed whole after every stage ends.
- Native clients, Docker images and the prior VSIX are checked before the first long stage. `mysql` must be the MySQL 8.4 client: on Ubuntu 26.04 `mysql-client-core` and `mariadb-client-core` conflict, so install the `mysql` binary from `mysql-client-core` into `/usr/local/bin` (root, 0755) and keep `mariadb` from `mariadb-client-core`.
- `PERSISTIVO_PRIOR_VSIX` and `PERSISTIVO_PRIOR_SHA256` name the latest published release, verified against its `SHA256SUMS`. The upgrade fixture derives the prior version from that VSIX and requires it to be strictly older.
- The contracts runner checks consumer dependencies first: `probato-pr`, `orquestivo` and `vivativo` need their own `esbuild`, and `vinculivo` needs its built `dist`. `probato-pr` pins pnpm 12, which the corepack in Node 22.16 cannot launch. Run that exact version's `bin/pnpm.mjs` with Node instead.

The Marketplace serves VSIX downloads gzip-encoded even when identity is requested. The registry verifier uses a raw HTTPS transport and hashes the decompressed package, with bounded sizes. Open VSX redirects downloads to `openvsx.eclipsecontent.org`.

### M8 distribution byte verification

Marketplace and Open VSX now independently download the exact published version and compare its SHA-256 with the already qualified VSIX. A duplicate is not accepted as a distribution receipt without matching public bytes; visibility retries are bounded, redirect destinations restricted, and a mismatched package fails without overwrite or repack. Successful jobs retain per-registry JSON receipts as separate workflow artifacts. GitHub Release retains its six existing assets. Registry availability and any registry-side repackaging remain external qualification requirements. Tests written; actual publication and exact-head validation NOT_RUN; no authorization granted. CODE_COMPLETE=NO.

### Integrated candidate evidence — 2026-12-05

The authorized publish workflow now retains a consolidated distribution dossier as an Actions artifact, binding exact version, artifact SHA-256, qualification source SHA, merged SHA and workflow run/attempt. GitHub Release success requires the existing exact-tag and six-asset verification. Marketplace/Open VSX are independently rechecked for exact publicly downloadable bytes, including destinations skipped during partial recovery. Missing/mismatched bytes or failed jobs keep the dossier incomplete. The dossier neither grants release authority nor republishes/rebuilds the package. v1 acceptance also requires native MongoDB and SQL Server abrupt-crash recovery evidence from WSL. Exact workflow execution NOT_RUN.
