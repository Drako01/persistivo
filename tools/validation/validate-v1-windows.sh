#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "$0")/v1-common.sh"

validate() {
  parse_common_options "$@"
  (( ${#V1_ARGS[@]} == 0 )) || fail "Uso: bash tools/validation/validate-v1-windows.sh [--fresh]"
  stage "00. ENTORNO WINDOWS"
  if [[ -d /f/persistivo-toolchain/node-v22.16.0-win-x64 ]]; then
    export PATH="/f/persistivo-toolchain/node-v22.16.0-win-x64:$PATH"
  fi
  preflight win32
  prior_vsix_preflight
  quality

  stage "10. CONTROL SHA"
  check_head
  clean_tree

  run_stage release "11. VSIX RELEASE" stage_release "$V1_FP_BASE $V1_FP_PRIOR" "${V1_INPUTS_ALL[@]}"
  stage "12. RESULTADO"
  check_head
  clean_tree
  git status --short
  printf 'SOURCE_SHA=%s\nV1_WINDOWS_IMPLEMENTED_SCOPE=PASS\nV1_WINDOWS_ACCEPTANCE=NOT_RUN\n' "$PERSISTIVO_SOURCE_SHA"
}

run_logged windows "$@"
