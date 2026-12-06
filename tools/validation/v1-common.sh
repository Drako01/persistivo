#!/usr/bin/env bash
# Shared local qualification. Never publish, merge, reset or prune.
#
# Stages run through run_stage. A stage is replayed instead of executed when a
# passed record exists for its key: the stage function body, an environment
# fingerprint and the committed input blobs it declares (stage-evidence.mjs).
# After a failure, a rerun on the same commit resumes at the failed stage. After
# a commit, only stages whose inputs or environment changed run again.
# --fresh ignores every record. PERSISTIVO_VALIDATION_JOBS bounds concurrency.
V1_ROOT="$(cd -- "$(dirname -- "$BASH_SOURCE")/../.." && pwd -P)"
V1_VERSION="$(sed -n 's/^  "version": "\([0-9][0-9.]*\)",$/\1/p' "$V1_ROOT/package.json")"
V1_FRESH=false
V1_JOBS="${PERSISTIVO_VALIDATION_JOBS:-5}"
V1_EVIDENCE="tools/validation/stage-evidence.mjs"
# Declared stage inputs (git pathspecs). Engine stages run the built core,
# adapters and CLI against real servers; everything else depends on the tree.
V1_INPUTS_ALL=(.)
V1_INPUTS_ENGINE=(packages/core packages/adapters packages/cli tools/relational tools/postgres package.json pnpm-lock.yaml tsconfig.json)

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

# Consumes the shared runner options and leaves the rest in V1_ARGS.
parse_common_options() {
  local arg
  V1_ARGS=()
  for arg in "$@"; do
    case "$arg" in
      --fresh) V1_FRESH=true ;;
      *) V1_ARGS+=("$arg") ;;
    esac
  done
  [[ "$V1_JOBS" =~ ^[1-9][0-9]?$ ]] || fail "PERSISTIVO_VALIDATION_JOBS debe ser 1–99"
}

preflight() {
  stage "01. TOOLCHAIN"
  node --version
  pnpm --version
  git --version
  [[ "$(node --version)" == v22.16.0 ]] || fail "Se requiere Node v22.16.0"
  [[ "$(pnpm --version)" == 10.11.0 ]] || fail "Se requiere pnpm 10.11.0"
  [[ "$(node -p 'process.platform')" == "$1" ]]
  V1_FP_BASE="os=$(uname -s) node=$(node --version) pnpm=$(pnpm --version)"
  stage "02. REPOSITORIO"
  clean_tree
  git log -1 --oneline
  export PERSISTIVO_SOURCE_SHA="$(git rev-parse HEAD)"
  [[ "$PERSISTIVO_SOURCE_SHA" =~ ^[a-f0-9]{40}$ ]]
  printf 'SOURCE_SHA=%s\n' "$PERSISTIVO_SOURCE_SHA"
  local branch
  branch="$(git symbolic-ref --quiet --short HEAD)" || fail "HEAD desacoplado; validar desde una rama"
  [[ "$PERSISTIVO_SOURCE_SHA" == "$(git rev-parse "origin/$branch")" ]] ||
    fail "HEAD no coincide con origin/$branch; sincronizar primero"
  [[ -n "$V1_VERSION" && "$(node -p 'require("./package.json").version')" == "$V1_VERSION" ]]
  V1_VERSION="$V1_VERSION" node -e 'const a=require("./release/acceptance.json"); if(a.version!==process.env.V1_VERSION || a.status!=="pending") throw Error("PENDING_ACCEPTANCE_REQUIRED")'
}

# Fails in seconds, before any long stage, when the published prior VSIX used
# by the upgrade fixture is missing or is not the expected bytes.
prior_vsix_preflight() {
  [[ -n "${PERSISTIVO_PRIOR_VSIX:-}" && "${PERSISTIVO_PRIOR_SHA256:-}" =~ ^[a-f0-9]{64}$ ]] ||
    fail "Definir PERSISTIVO_PRIOR_VSIX y PERSISTIVO_PRIOR_SHA256 del último release publicado (gh release download vX.Y.Z -p 'persistivo-*.vsix' -p SHA256SUMS)"
  [[ -f "$PERSISTIVO_PRIOR_VSIX" ]] || fail "No existe PERSISTIVO_PRIOR_VSIX: $PERSISTIVO_PRIOR_VSIX"
  [[ "$(sha256sum -- "$PERSISTIVO_PRIOR_VSIX" | cut -d' ' -f1)" == "$PERSISTIVO_PRIOR_SHA256" ]] ||
    fail "PERSISTIVO_PRIOR_VSIX no coincide con PERSISTIVO_PRIOR_SHA256"
  V1_FP_PRIOR="prior=$PERSISTIVO_PRIOR_SHA256"
}

# Full inspection of the prior VSIX; needs the built core.
prior_upgrade_fixture() {
  stage "EXACT PRIOR VSIX"
  prior_vsix_preflight
  V1_VERSION="$V1_VERSION" node --input-type=module -e '
    import {inspectFile} from "./tools/release/inspect-vsix.mjs";
    import {isUpgrade} from "./tools/release/semver.mjs";
    const r=await inspectFile(process.env.PERSISTIVO_PRIOR_VSIX);
    if(!isUpgrade(r.version,process.env.V1_VERSION)||r.artifactSha256!==process.env.PERSISTIVO_PRIOR_SHA256)throw Error("PRIOR_VSIX_MISMATCH");
    console.log("PRIOR_VSIX_VERSION="+r.version);
    console.log("PRIOR_VSIX_SHA256="+r.artifactSha256);
  '
}

verify_local_release() {
  local verified digest
  verified="$(node tools/release/verify-release.mjs dist/release "$V1_VERSION" "$PERSISTIVO_SOURCE_SHA" --publication)"
  printf 'V1_LOCAL_VSIX_RECEIPT=%s\n' "$verified"
  digest="$(printf '%s' "$verified" | V1_VERSION="$V1_VERSION" node --input-type=module -e '
    import { readFileSync } from "node:fs";
    const value=JSON.parse(readFileSync(0,"utf8")), version=process.env.V1_VERSION;
    if(value.version!==version || value.sourceSha!==process.env.PERSISTIVO_SOURCE_SHA ||
      value.artifact!=="persistivo-"+version+".vsix" || !/^[a-f0-9]{64}$/.test(value.sha256))
      throw Error("V1_ARTIFACT_BINDING");
    console.log(value.sha256);
  ')"
  [[ "$digest" =~ ^[a-f0-9]{64}$ ]] || fail "Digest de VSIX inválido"
  printf 'V1_LOCAL_VSIX_SHA256=%s\nV1_INSTALLED_UPGRADE=PASS\n' "$digest"
}

# Runs "FN [ARG...]" as stage ID unless a passed record matches its key; records
# on success. The key covers FN's body and arguments. Never call it in a
# conditional context: errexit must stay active inside FN.
run_stage() {
  local id="$1" name="$2" fingerprint="$4" key replay out body
  local -a command
  read -r -a command <<< "$3"
  shift 4
  stage "$name"
  body="$(declare -f "${command[0]}")"
  key="$(PERSISTIVO_STAGE_FN="$body ${command[*]:1}" PERSISTIVO_STAGE_ENV="$fingerprint" node "$V1_EVIDENCE" key "$V1_PLATFORM_ID" "$id" "$@")"
  if [[ "$V1_FRESH" != true ]] && replay="$(node "$V1_EVIDENCE" lookup "$V1_PLATFORM_ID" "$id" "$key")"; then
    printf '%s\n' "$replay"
    return 0
  fi
  out="$(mktemp)"
  ( "${command[@]}" ) 2>&1 | tee "$out"
  node "$V1_EVIDENCE" record "$V1_PLATFORM_ID" "$id" "$key" "$PERSISTIVO_SOURCE_SHA" "$out"
  rm -f -- "$out"
}

# Runs stage specs "ID|NAME|FN|FINGERPRINT|PATH ..." concurrently, at most
# V1_JOBS at a time. Every stage runs to its end; outputs are printed whole and
# in order afterwards, and any failure fails the group.
run_parallel() {
  local dir spec id name fn fp paths
  local -a ids=() failed=()
  local -A finished=()
  dir="$(mktemp -d)"
  for spec in "$@"; do
    IFS='|' read -r id name fn fp paths <<< "$spec"
    while (( $(jobs -rp | wc -l) >= V1_JOBS )); do sleep 5; done
    printf 'PARALLEL_STARTED=%s AT=%s\n' "$id" "$(date -Iseconds)"
    (
      set +e
      # shellcheck disable=SC2086 # paths is a space-separated pathspec list
      ( set -Eeuo pipefail; run_stage "$id" "$name" "$fn" "$fp" $paths ) > "$dir/$id.out" 2>&1
      printf '%s\n' "$?" > "$dir/$id.rc"
    ) &
    ids+=("$id")
  done
  while (( ${#finished[@]} < ${#ids[@]} )); do
    for id in "${ids[@]}"; do
      if [[ -z "${finished[$id]:-}" && -s "$dir/$id.rc" ]]; then
        finished[$id]=1
        printf 'PARALLEL_FINISHED=%s RC=%s AT=%s\n' "$id" "$(cat -- "$dir/$id.rc")" "$(date -Iseconds)"
      fi
    done
    (( ${#finished[@]} < ${#ids[@]} )) && sleep 5
  done
  wait
  for id in "${ids[@]}"; do
    cat -- "$dir/$id.out"
    [[ "$(cat -- "$dir/$id.rc")" == 0 ]] || failed+=("$id")
  done
  rm -rf -- "$dir"
  (( ${#failed[@]} == 0 )) || fail "Etapas paralelas fallidas: ${failed[*]}"
}

# The full suite with the coverage threshold runs every tests/*.test.mjs file,
# including the M3–M10 regressions, once.
stage_tests() {
  pnpm test:coverage:gate
}

stage_benchmark() {
  node tools/quality/benchmark-offline.mjs --enforce
}

stage_sqlite() {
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
}

stage_release() {
  prior_upgrade_fixture
  pnpm test:release
  verify_local_release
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
  run_stage tests "07. SUITE COMPLETA Y COVERAGE" stage_tests "$V1_FP_BASE" "${V1_INPUTS_ALL[@]}"
  run_stage benchmark "08. BENCHMARK" stage_benchmark "$V1_FP_BASE" "${V1_INPUTS_ALL[@]}"
  run_stage sqlite "09. SQLITE REAL" stage_sqlite "$V1_FP_BASE" "${V1_INPUTS_ALL[@]}"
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
    V1_PLATFORM_ID="$platform"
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
