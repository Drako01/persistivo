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
automatically starts `publish.yml`. No manual tag, manual VSIX build or workflow dispatch is needed.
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
