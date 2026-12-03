#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "$0")/m3-common.sh"

image_digest() {
  local engine="$1" version="$2" refs ref digest="" candidate
  refs="$(docker --host unix:///run/docker.sock image inspect "docker.io/library/$engine:$version" --format '{{range .RepoDigests}}{{println .}}{{end}}')"
  while IFS= read -r ref; do
    case "$ref" in
      "$engine@"*|"docker.io/library/$engine@"*|"library/$engine@"*)
        candidate="${ref#*@}"
        [[ "$candidate" =~ ^sha256:[a-f0-9]{64}$ ]] || fail "Digest inválido"
        [[ -z "$digest" || "$digest" == "$candidate" ]] || fail "Digest ambiguo"
        digest="$candidate"
        ;;
    esac
  done <<< "$refs"
  [[ -n "$digest" ]] || fail "Falta digest oficial de $engine:$version"
  printf '%s\n' "$digest"
}

validate() {
  local expected="${1:-}" install_clients=false pull_images=false resume_tls=false arg
  [[ "$expected" =~ ^[a-f0-9]{40}$ ]] || fail "Uso: bash tools/validation/validate-m3-wsl.sh SHA_WINDOWS [--install-clients] [--pull-images] [--resume-tls]"
  shift
  for arg in "$@"; do
    case "$arg" in
      --install-clients) install_clients=true ;;
      --pull-images) pull_images=true ;;
      --resume-tls) resume_tls=true ;;
      *) fail "Opción desconocida: $arg" ;;
    esac
  done
  stage "00. ENTORNO LINUX"
  [[ "$(id -u)" != 0 ]] || fail "No ejecutar como root"
  if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
    export NVM_DIR="$HOME/.nvm"
    set +u
    source "$NVM_DIR/nvm.sh"
    nvm use 22.16.0
    set -u
  elif [[ -d "$HOME/.local/toolchains/node-v22.16.0-linux-x64/bin" ]]; then
    export PATH="$HOME/.local/toolchains/node-v22.16.0-linux-x64/bin:$PATH"
  fi
  cat /etc/os-release
  uname -a
  preflight linux
  if [[ "$resume_tls" == true ]]; then
    stage "03. REVALIDACIÓN SELECTIVA TLS/VSIX"
    git merge-base --is-ancestor "$expected" "$PERSISTIVO_SOURCE_SHA" ||
      fail "El SHA anterior debe ser ancestro del candidato"
    git diff --quiet "$expected" "$PERSISTIVO_SOURCE_SHA" -- . \
      ':(exclude)tools/relational/test-server-source-real.mjs' \
      ':(exclude)tools/validation/validate-m3-wsl.sh' \
      ':(exclude)docs/tests/M3-CANDIDATE.md' \
      ':(exclude)docs/CONTINUITY_STATE.md' ||
      fail "Cambió código o tooling fuera del alcance TLS; ejecutar matriz completa"
    printf 'PRIOR_VALIDATED_SHA=%s\nVALIDATION_SCOPE=TLS_AND_VSIX_ONLY\n' "$expected"
    pnpm install --frozen-lockfile
    pnpm format:check
    pnpm typecheck
    pnpm build
  else
    [[ "$PERSISTIVO_SOURCE_SHA" == "$expected" ]] || fail "El SHA debe coincidir con Windows"
    quality check
  fi
  clean_tree

  stage "12. DOCKER PREFLIGHT"
  docker --version
  test -x /usr/lib/postgresql/16/bin/initdb
  /usr/lib/postgresql/16/bin/postgres --version
  command -v xvfb-run
  node --test tests/docker-binary.test.mjs
  node --input-type=module <<'NODE'
import { withLocalDocker } from './dist/packages/adapters/src/docker-local.js';
import { daemonObservation } from './dist/packages/adapters/src/runtime-preflight.js';
await withLocalDocker(async run => {
  const daemon = await daemonObservation(run);
  console.log(JSON.stringify(daemon, null, 2));
  if (!daemon.ready) throw Error('SERVER_DAEMON_BLOCKED');
  console.log('LOCAL_DOCKER=PASS');
});
NODE

  stage "13. IMÁGENES OFICIALES"
  local spec postgres_digest mysql_digest mariadb_digest client
  for spec in postgres:16.16 mysql:8.4.4 mariadb:11.4.5; do
    if ! docker --host unix:///run/docker.sock image inspect "docker.io/library/$spec" >/dev/null 2>&1; then
      [[ "$pull_images" == true ]] || fail "Falta $spec; usar --pull-images si autorizás la descarga"
      docker --host unix:///run/docker.sock pull "docker.io/library/$spec"
    fi
  done
  postgres_digest="$(image_digest postgres 16.16)"
  mysql_digest="$(image_digest mysql 8.4.4)"
  mariadb_digest="$(image_digest mariadb 11.4.5)"
  printf 'POSTGRES_DIGEST=%s\nMYSQL_DIGEST=%s\nMARIADB_DIGEST=%s\n' "$postgres_digest" "$mysql_digest" "$mariadb_digest"
  if [[ "$resume_tls" == true ]]; then
    stage "14. MATRIZ REAL M3 — EVIDENCIA PREVIA REQUERIDA"
    echo "M3_DOCKER_MATRIX=NOT_RUN_IN_RESUME"
  else
    stage "14. MATRIZ REAL M3"
    pnpm test:m3:docker "$postgres_digest" "$mysql_digest" "$mariadb_digest"
  fi

  stage "15. MYSQL TLS"
  if [[ "$install_clients" == true ]]; then
    if [[ "$( . /etc/os-release; echo "$VERSION_ID" )" == 26.04 ]]; then
      sudo apt-get install -y --no-install-recommends mysql-client-core
    else
      sudo apt-get install -y --no-install-recommends mysql-client-core-8.0
    fi
  fi
  client="$(command -v mysql)"
  "$client" --version
  node tools/relational/test-server-source-real.mjs mysql 8.4.4 "$mysql_digest" "$client"
  echo "MYSQL_TLS=PASS"

  stage "16. MARIADB TLS"
  if [[ "$install_clients" == true ]]; then
    sudo apt-get install -y --no-install-recommends mariadb-client-core
  fi
  client="$(command -v mariadb)"
  "$client" --version
  node tools/relational/test-server-source-real.mjs mariadb 11.4.5 "$mariadb_digest" "$client"
  echo "MARIADB_TLS=PASS"

  stage "17. VSIX RELEASE"
  check_head
  clean_tree
  xvfb-run -a pnpm test:release
  stage "18. RESULTADO"
  check_head
  clean_tree
  git status --short
  if [[ "$resume_tls" == true ]]; then
    printf 'SOURCE_SHA=%s\nM3_WSL_TLS_VSIX=PASS\n' "$PERSISTIVO_SOURCE_SHA"
  else
    printf 'SOURCE_SHA=%s\nM3_WSL=PASS\n' "$PERSISTIVO_SOURCE_SHA"
  fi
}

run_logged wsl "$@"
