#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "$0")/m5-common.sh"

publish_format_normalization() {
  stage "04B. NORMALIZACIÓN MECÁNICA Y SHA"
  if [[ -n "$(git status --porcelain)" ]]; then
    # Start from a clean tree; accept only tracked formatting scope.
    [[ -z "$(git ls-files --others --exclude-standard)" ]]
    git diff --quiet -- . ':(exclude)packages/**' ':(exclude)tests/**' ':(exclude)package.json' ':(exclude)tsconfig.json'
    git add -- packages tests package.json tsconfig.json
    git diff --cached --check
    git commit -m "style(m5): normalize candidate formatting"
    clean_tree
    export PERSISTIVO_SOURCE_SHA="$(git rev-parse HEAD)"
    git push origin "HEAD:refs/heads/$M5_BRANCH"
  fi
  clean_tree
  check_head
  printf 'SOURCE_SHA=%s\n' "$PERSISTIVO_SOURCE_SHA"

}

validate() {
  local normalize=check
  case "${1:-}" in
    "") ;;
    --normalize-format) normalize=normalize ;;
    *) fail "Uso: bash tools/validation/validate-m5-windows.sh [--normalize-format]" ;;
  esac
  [[ $# -le 1 ]]
  stage "00. ENTORNO WINDOWS"
  if [[ -d /f/persistivo-toolchain/node-v22.16.0-win-x64 ]]; then
    export PATH="/f/persistivo-toolchain/node-v22.16.0-win-x64:$PATH"
  fi
  preflight win32
  quality "$normalize"

  stage "12. CONTROL SHA"
  check_head
  clean_tree

  stage "13. VSIX RELEASE"
  pnpm test:release
  stage "14. RESULTADO"
  check_head
  clean_tree
  git status --short
  printf 'SOURCE_SHA=%s\nM5_WINDOWS=PASS\n' "$PERSISTIVO_SOURCE_SHA"
}

run_logged windows "$@"
