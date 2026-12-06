#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "$0")/v1-common.sh"

# Prepared consumer checkouts, checked before any contract runs. Installing
# dependencies is the operator's step; this only diagnoses with the exact fix.
consumer_preflight() {
  local root="$1" consumer
  stage "M6. PREFLIGHT CONSUMIDORES"
  for consumer in probato-pr noditrivo orquestivo contractivo vivativo vinculivo armotusitio-ide; do
    [[ -d "$root/$consumer/.git" ]] || fail "Falta el checkout $root/$consumer"
  done
  # These consumers bundle their entry points with their own esbuild.
  for consumer in probato-pr orquestivo vivativo; do
    [[ -d "$root/$consumer/node_modules/esbuild" ]] ||
      fail "Falta esbuild en $consumer: instalar sus dependencias con su gestor fijado (cd $root/$consumer && pnpm install --frozen-lockfile, o npm ci si tiene package-lock.json)"
  done
  [[ -f "$root/vinculivo/dist/intelligence.js" ]] ||
    fail "Falta vinculivo/dist: cd $root/vinculivo && npm ci && npm run build"
  echo "CONSUMER_PREFLIGHT=PASS"
}

validate() {
  local consumer_root="${1:-}" python="${2:-}" consumer
  [[ -d "$consumer_root" && -x "$python" && "$#" == 2 ]] ||
    fail "Uso: bash tools/validation/validate-v1-contracts.sh TRUSTED_CHECKOUTS_DIR TRUSTED_PYTHON"
  consumer_root="$(cd -- "$consumer_root" && pwd -P)"
  preflight linux
  [[ "$PERSISTIVO_SOURCE_SHA" == "${PERSISTIVO_EXPECTED_SOURCE_SHA:-}" ]] || fail "Definir PERSISTIVO_EXPECTED_SOURCE_SHA igual al SHA calificado en Windows y WSL"
  test -f dist/packages/cli/src/commands.js || fail "Falta dist: ejecutar pnpm build (lo hace la validación Windows/WSL)"
  consumer_preflight "$consumer_root"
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
