#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "$0")/v1-common.sh"

validate() {
  [[ $# -eq 0 ]] || fail "Uso: bash tools/validation/validate-v1-windows.sh"
  stage "00. ENTORNO WINDOWS"
  if [[ -d /f/persistivo-toolchain/node-v22.16.0-win-x64 ]]; then
    export PATH="/f/persistivo-toolchain/node-v22.16.0-win-x64:$PATH"
  fi
  preflight win32
  quality

  stage "12. CONTROL SHA"
  check_head
  clean_tree

  stage "13. VSIX RELEASE"
  prior_upgrade_fixture
  pnpm test:release
  verify_local_release
  stage "14. RESULTADO"
  check_head
  clean_tree
  git status --short
  printf 'SOURCE_SHA=%s\nV1_WINDOWS_IMPLEMENTED_SCOPE=PASS\nV1_WINDOWS_ACCEPTANCE=NOT_RUN\n' "$PERSISTIVO_SOURCE_SHA"
}

run_logged windows "$@"
