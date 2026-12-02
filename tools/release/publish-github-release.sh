#!/usr/bin/env bash
set -euo pipefail

[[ "${GITHUB_REPOSITORY:-}" == "Drako01/persistivo" ]]
[[ "${GITHUB_SHA:-}" =~ ^[a-f0-9]{40}$ ]]
[[ "${VERSION:-}" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
[[ "${EXPECTED_SHA:-}" =~ ^[a-f0-9]{64}$ ]]
tag="v$VERSION"
artifact="persistivo-$VERSION.vsix"
dir="dist/approved-release"
assets=("$artifact" SHA256SUMS sbom.cdx.json build-inventory.json inspection.json qualification.json)
for asset in "${assets[@]}"; do
  test -s "$dir/$asset"
done
printf '%s  %s\n' "$EXPECTED_SHA" "$dir/$artifact" | sha256sum --check -
printf '%s  %s\n' "$EXPECTED_SHA" "$artifact" | cmp - "$dir/SHA256SUMS"
repo="$GITHUB_REPOSITORY"
# Resolve annotated tags as well as lightweight tags, without changing existing tags.
tag_commit() {
  local refs
  refs=$(git ls-remote "https://github.com/$repo.git" "refs/tags/$tag" "refs/tags/$tag^{}")
  printf '%s\n' "$refs" | awk -v tag="refs/tags/$tag" '$2 == tag {sha=$1} $2 == tag "^{}" {peeled=$1} END {if (peeled) print peeled; else if (sha) print sha}'
}
[[ "$(gh api "repos/$repo/branches/main" --jq .commit.sha)" == "$GITHUB_SHA" ]]
target=$(tag_commit)
if [[ -z "$target" ]]; then
  [[ "$GITHUB_EVENT_NAME" == "workflow_dispatch" || ( "$GITHUB_EVENT_NAME" == "push" && "$GITHUB_REF" == "refs/heads/main" ) ]]
  gh api --method POST "repos/$repo/git/refs" -f "ref=refs/tags/$tag" -f "sha=$GITHUB_SHA" >/dev/null
fi
[[ "$(tag_commit)" == "$GITHUB_SHA" ]]

tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
awk -v version="$VERSION" '
  index($0, "## [" version "] — ") == 1 {found=1; next}
  found && /^## / {exit}
  found {print}
' CHANGELOG.md > "$tmp/notes.md"
grep -q '[^[:space:]]' "$tmp/notes.md"
if ! gh release view "$tag" --repo "$repo" --json isDraft,assets,isPrerelease > "$tmp/release.json"; then
  gh release create "$tag" --repo "$repo" --verify-tag --draft \
    --title "Persistivo $tag" --notes-file "$tmp/notes.md"
  gh release view "$tag" --repo "$repo" --json isDraft,assets,isPrerelease > "$tmp/release.json"
fi
jq -e '.isPrerelease == false' "$tmp/release.json" >/dev/null
# Verify existing bytes first: never replace an existing asset or move a tag.
for asset in "${assets[@]}"; do
  if jq -e --arg asset "$asset" '.assets | any(.name == $asset)' "$tmp/release.json" >/dev/null; then
    gh release download "$tag" --repo "$repo" --pattern "$asset" --dir "$tmp"
    cmp "$dir/$asset" "$tmp/$asset"
    rm -- "$tmp/$asset"
  fi
done
for asset in "${assets[@]}"; do
  if ! jq -e --arg asset "$asset" '.assets | any(.name == $asset)' "$tmp/release.json" >/dev/null; then
    gh release upload "$tag" "$dir/$asset" --repo "$repo"
  fi
done
for asset in "${assets[@]}"; do
  gh release download "$tag" --repo "$repo" --pattern "$asset" --dir "$tmp"
  cmp "$dir/$asset" "$tmp/$asset"
done
[[ "$(tag_commit)" == "$GITHUB_SHA" ]]
if jq -e '.isDraft' "$tmp/release.json" >/dev/null; then
  gh release edit "$tag" --repo "$repo" --draft=false --latest
fi
gh release view "$tag" --repo "$repo" --json isDraft,isPrerelease,url | jq -e 'select(.isDraft == false and .isPrerelease == false) | .url'
