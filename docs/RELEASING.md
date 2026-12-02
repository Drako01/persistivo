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

Ordinary merges never publish. A documentation-only patch explicitly authorized by the owner may use `owner-authorized-documentation-patch` in the acceptance record; the release planner independently limits its changed paths and retains every exact-tree, CI and artifact gate. This records authorization, not a new manual UI certification. Other releases still require `qualified`. After the release PR passes all platform and installed E2E checks,
finalize `release/acceptance.json`, merge through repository protections and create the matching `vVERSION` tag.
The workflow requires that revision to equal current main and the tested PR tree.

Alternatively run `publish` on main, enter `PUBLISH_PERSISTIVO`, the exact manifest version and the desired
registries. This manual route can finish one registry after a partial release. Neither route rebuilds the VSIX.
Both verify its checksum; publishing requires an unexpired artifact from the exact successful PR Quality run.
Marketplace uses pinned VSCE OIDC; Open VSX uses pinned OVSX trusted publishing.
Every authorized release also creates a stable GitHub Release with changelog notes and the exact verified VSIX, SHA256SUMS, SBOM, inventory, inspection and qualification receipt. The GitHub job uses only `contents: write`, verifies the tag and all uploaded bytes, and never overwrites existing assets. A confirmed manual dispatch may create the missing exact version tag or select `github` to repair that destination alone. Ordinary merges still do not publish.

The preparation session does not create a tag, upload an extension, change publisher permissions or accept terms.
A failed registry job must remain failed until diagnosed; never replace the tested artifact to retry publication.
