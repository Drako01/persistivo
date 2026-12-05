#!/usr/bin/env bash
# Shared local qualification. Never publish, merge, reset or prune.
V1_BRANCH=feat/m6-m8-integral-product-delivery
V1_VERSION=1.0.0
V1_ROOT="$(cd -- "$(dirname -- "$BASH_SOURCE")/../.." && pwd -P)"

stage() {
  V1_STAGE="$1"
  printf '\n========== %s ==========\n' "$V1_STAGE"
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
  [[ "$PERSISTIVO_SOURCE_SHA" == "$(git rev-parse "origin/$V1_BRANCH")" ]] ||
    fail "HEAD no coincide con origin/$V1_BRANCH; sincronizar primero"
  [[ "$(node -p 'require("./package.json").version')" == "$V1_VERSION" ]]
  node -e 'const a=require("./release/acceptance.json"); if(a.version!=="1.0.0" || a.status!=="pending") throw Error("PENDING_ACCEPTANCE_REQUIRED")'
}

prior_upgrade_fixture() {
  stage "EXACT PRIOR VSIX"
  [[ -n "${PERSISTIVO_PRIOR_VSIX:-}" && "${PERSISTIVO_PRIOR_SHA256:-}" =~ ^[a-f0-9]{64}$ ]] ||
    fail "Definir PERSISTIVO_PRIOR_VSIX y PERSISTIVO_PRIOR_SHA256 del release 0.5.0"
  node --input-type=module -e '
    import {inspectFile} from "./tools/release/inspect-vsix.mjs";
    const r=await inspectFile(process.env.PERSISTIVO_PRIOR_VSIX);
    if(r.version!=="0.5.0"||r.artifactSha256!==process.env.PERSISTIVO_PRIOR_SHA256)throw Error("PRIOR_VSIX_MISMATCH");
    console.log("PRIOR_VSIX_SHA256="+r.artifactSha256);
  '
}
verify_local_release() {
  local verified digest
  verified="$(node tools/release/verify-release.mjs dist/release "$V1_VERSION" "$PERSISTIVO_SOURCE_SHA" --publication)"
  printf 'V1_LOCAL_VSIX_RECEIPT=%s\n' "$verified"
  digest="$(printf '%s' "$verified" | node --input-type=module -e '
    import { readFileSync } from "node:fs";
    const value=JSON.parse(readFileSync(0,"utf8"));
    if(value.version!=="1.0.0" || value.sourceSha!==process.env.PERSISTIVO_SOURCE_SHA ||
      value.artifact!=="persistivo-1.0.0.vsix" || !/^[a-f0-9]{64}$/.test(value.sha256))
      throw Error("V1_ARTIFACT_BINDING");
    console.log(value.sha256);
  ')"
  [[ "$digest" =~ ^[a-f0-9]{64}$ ]] || fail "Digest de VSIX inválido"
  printf 'V1_LOCAL_VSIX_SHA256=%s\nV1_INSTALLED_UPGRADE=PASS\n' "$digest"
}
quality() {
  stage "03. DEPENDENCIAS"
  pnpm install --frozen-lockfile
  clean_tree
  stage "04. PRETTIER"
  pnpm format:check
  clean_tree
  check_head
  stage "05. TYPESCRIPT"
  pnpm typecheck
  stage "06. BUILD"
  pnpm build
  stage "07. REGRESIONES M3–M9"
  node --test --test-reporter=spec tests/m3-*.test.mjs tests/m4-*.test.mjs tests/m5-*.test.mjs tests/m6-*.test.mjs tests/m9-*.test.mjs tests/m10-*.test.mjs
  stage "08. SUITE COMPLETA"
  pnpm test
  stage "09. COVERAGE"
  pnpm test:coverage:gate
  stage "10. BENCHMARK"
  node tools/quality/benchmark-offline.mjs --enforce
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
  printf 'V1_OFFLINE_QUALITY=PASS SOURCE_SHA=%s\n' "$PERSISTIVO_SOURCE_SHA"
}

finish_report() {
  local code=$?
  trap - EXIT
  printf '\nEXIT_CODE=%s\nLAST_STAGE=%s\n' "$code" "$V1_STAGE"
  printf 'FINAL_SOURCE_SHA=%s\n' "$(git rev-parse HEAD 2>/dev/null || printf UNKNOWN)"
  if (( code != 0 )); then printf 'V1_%s=FAIL\n' "$V1_PLATFORM"; fi
  printf 'FINISHED_AT=%s\n' "$(date -Iseconds)"
  exit "$code"
}

run_logged() {
  local platform="$1"; shift
  local log
  local -a codes
  umask 077
  log="$(mktemp "$HOME/persistivo-v1-$platform-$(date +%Y%m%d-%H%M%S)-XXXXXX.log")" || return 1
  printf 'LOG=%s\n' "$log"
  # No conditional invocation of the inner validation: errexit must remain active.
  set +e
  (
    set -Eeuo pipefail
    V1_STAGE="START"
    V1_PLATFORM="$(printf '%s' "$platform" | tr '[:lower:]' '[:upper:]')"
    trap finish_report EXIT
    printf 'LOG=%s\nSTARTED_AT=%s\nVERSION=%s\n' "$log" "$(date -Iseconds)" "$V1_VERSION"
    cd "$V1_ROOT"
    validate "$@"
  ) 2>&1 | tee "$log"
  codes=("${PIPESTATUS[@]}")
  printf 'LOG=%s\nVALIDATION_EXIT=%s TEE_EXIT=%s\n' "$log" "${codes[0]}" "${codes[1]}"
  if (( codes[0] != 0 )); then return "${codes[0]}"; fi
  return "${codes[1]}"
}
