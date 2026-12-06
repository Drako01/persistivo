#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "$0")/v1-common.sh"

validate() {
  local consumer_root="${1:-}" python="${2:-}" consumer
  [[ -d "$consumer_root" && -x "$python" && "$#" == 2 ]] ||
    fail "Uso: bash tools/validation/validate-v1-contracts.sh TRUSTED_CHECKOUTS_DIR TRUSTED_PYTHON"
  consumer_root="$(cd -- "$consumer_root" && pwd -P)"
  preflight linux
  [[ "$PERSISTIVO_SOURCE_SHA" == "${PERSISTIVO_EXPECTED_SOURCE_SHA:-}" ]] || fail "Definir PERSISTIVO_EXPECTED_SOURCE_SHA igual al SHA calificado en Windows y WSL"
  test -f dist/packages/cli/src/commands.js
  stage "M6. CONTRATOS NATIVOS"
  for consumer in probato-pr noditrivo orquestivo contractivo vivativo; do
    node --experimental-strip-types tools/validation/test-native-consumer-contract.mjs "$consumer" "$consumer_root/$consumer"
    check_head
  done
  node tools/validation/test-vinculivo-contract.mjs "$consumer_root/vinculivo"
  stage "M10. HARNESS REAL"
  node tools/validation/test-harness-contract.mjs "$consumer_root/armotusitio-ide" "$python"
  check_head
  clean_tree
  printf 'SOURCE_SHA=%s\nV1_NATIVE_CONTRACTS=PASS\nV1_RELEASE_AUTHORIZED=NO\n' "$PERSISTIVO_SOURCE_SHA"
}
run_logged contracts "$@"
