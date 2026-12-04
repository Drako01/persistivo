#!/usr/bin/env bash
# Shared local qualification. Never publish, merge, reset or prune.
M5_BRANCH=feat/m5-evidence-quality-gates-050
M5_VERSION=0.5.0
M5_ROOT="$(cd -- "$(dirname -- "$BASH_SOURCE")/../.." && pwd -P)"

stage() {
  M5_STAGE="$1"
  printf '\n========== %s ==========\n' "$M5_STAGE"
}

fail() { printf 'ERROR: %s\n' "$*" >&2; return 1; }

clean_tree() {
  local status
  status="$(git status --porcelain)"
  if [[ -n "$status" ]]; then
    git status --short
    fail "Working tree no limpio; conservar los cambios."
  fi
}

check_head() {
  [[ "$(git rev-parse HEAD)" == "$PERSISTIVO_SOURCE_SHA" ]] ||
    fail "El SHA cambió durante la calificación"
}

preflight() {
  stage "01. TOOLCHAIN"
  node --version
  pnpm --version
  git --version
  [[ "$(node --version)" == v22.16.0 ]]
  [[ "$(pnpm --version)" == 10.11.0 ]]
  [[ "$(node -p 'process.platform')" == "$1" ]]
  stage "02. REPOSITORIO"
  clean_tree
  git log -1 --oneline
  export PERSISTIVO_SOURCE_SHA="$(git rev-parse HEAD)"
  [[ "$PERSISTIVO_SOURCE_SHA" =~ ^[a-f0-9]{40}$ ]]
  printf 'SOURCE_SHA=%s\n' "$PERSISTIVO_SOURCE_SHA"
  [[ "$PERSISTIVO_SOURCE_SHA" == "$(git rev-parse "origin/$M5_BRANCH")" ]] ||
    fail "HEAD no coincide con origin/$M5_BRANCH; sincronizar primero"
  [[ "$(node -p 'require("./package.json").version')" == "$M5_VERSION" ]]
  node -e 'const a=require("./release/acceptance.json"); if(a.version!=="0.5.0" || a.status!=="pending") throw Error("PENDING_ACCEPTANCE_REQUIRED")'
}

quality() {
  stage "03. DEPENDENCIAS"
  pnpm install --frozen-lockfile
  clean_tree
  stage "04. PRETTIER"
  if [[ "$1" == normalize ]]; then pnpm format; fi
  pnpm format:check
  if [[ "$1" == normalize ]]; then
    publish_format_normalization
  fi
  clean_tree
  check_head
  stage "05. TYPESCRIPT"
  pnpm typecheck
  stage "06. BUILD"
  pnpm build
  stage "07. REGRESIONES M3–M5"
  node --test --test-reporter=spec tests/m3-*.test.mjs tests/m4-*.test.mjs tests/m5-*.test.mjs
  stage "08. SUITE COMPLETA"
  pnpm test
  stage "09. COVERAGE"
  pnpm test:coverage:gate
  stage "10. BENCHMARK"
  pnpm test:benchmark
  stage "11. SQLITE REAL"
  node --input-type=module -e '
    import { DatabaseSync } from "node:sqlite";
    const db = new DatabaseSync(":memory:");
    const {version} = db.prepare("SELECT sqlite_version() AS version").get();
    console.log("SQLITE_VERSION="+version);
    db.close();
    if(version!=="3.49.1") process.exit(1);
  '
  node --test tests/m2-sqlite-semantics.test.mjs
  echo "SQLITE_REAL=PASS"
  check_head
  git diff --check
}

finish_report() {
  local code=$?
  trap - EXIT
  printf '\nEXIT_CODE=%s\nLAST_STAGE=%s\n' "$code" "$M5_STAGE"
  printf 'FINAL_SOURCE_SHA=%s\n' "$(git rev-parse HEAD 2>/dev/null || printf UNKNOWN)"
  if (( code != 0 )); then printf 'M5_%s=FAIL\n' "$M5_PLATFORM"; fi
  printf 'FINISHED_AT=%s\n' "$(date -Iseconds)"
  exit "$code"
}

run_logged() {
  local platform="$1"; shift
  local log
  local -a codes
  umask 077
  log="$(mktemp "$HOME/persistivo-m5-$platform-$(date +%Y%m%d-%H%M%S)-XXXXXX.log")" || return 1
  printf 'LOG=%s\n' "$log"
  # No conditional invocation of the inner validation: errexit must remain active.
  set +e
  (
    set -Eeuo pipefail
    M5_STAGE="START"
    M5_PLATFORM="$(printf '%s' "$platform" | tr '[:lower:]' '[:upper:]')"
    trap finish_report EXIT
    printf 'LOG=%s\nSTARTED_AT=%s\nVERSION=%s\n' "$log" "$(date -Iseconds)" "$M5_VERSION"
    cd "$M5_ROOT"
    validate "$@"
  ) 2>&1 | tee "$log"
  codes=("${PIPESTATUS[@]}")
  printf 'LOG=%s\nVALIDATION_EXIT=%s TEE_EXIT=%s\n' "$log" "${codes[0]}" "${codes[1]}"
  if (( codes[0] != 0 )); then return "${codes[0]}"; fi
  return "${codes[1]}"
}
