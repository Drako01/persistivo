#!/usr/bin/env bash
set -euo pipefail
source "$(dirname -- "$0")/v1-common.sh"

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

# Early diagnostic mirroring the M9 client trust rule: binary and every parent
# directory root-owned and not group/world writable. The product guard stays authoritative.
require_root_owned_client() {
  local path="$1" dir
  [[ "$(realpath -- "$path")" == "$path" ]] || fail "Cliente M9 no canónico: $path"
  dir="$path"
  while :; do
    [[ "$(stat -c %u -- "$dir")" == 0 && $(( 8#$(stat -c %a -- "$dir") & 8#022 )) == 0 ]] ||
      fail "Cliente M9 inseguro: $dir debe ser de root sin escritura de grupo/otros (sudo chmod -R go-w $dir)"
    [[ "$dir" == / ]] && break
    dir="$(dirname -- "$dir")"
  done
}

validate() {
  local expected="${1:-}" mongo_version="${2:-}" mongo_digest="${3:-}" mssql_version="${4:-}" mssql_digest="${5:-}" mssql_source_version="${6:-}" mssql_source_digest="${7:-}" license="${8:-}" install_clients=false pull_images=false arg
  [[ "$expected" =~ ^[a-f0-9]{40}$ ]] || fail "Uso: bash tools/validation/validate-v1-wsl.sh SHA_WINDOWS MONGO_VERSION MONGO_DIGEST MSSQL_VERSION MSSQL_DIGEST MSSQL_SOURCE_VERSION MSSQL_SOURCE_DIGEST --accept-developer-license [--install-clients] [--pull-images]"
  # Rehearsal runs on SQL Server 2022; the TLS source needs 2025 (strict TDS 8.0 on Linux).
  [[ "$mongo_version" =~ ^8\.0\.[0-9]{1,3}$ && "$mssql_version" =~ ^16\.0\.[0-9]{1,6}\.[0-9]{1,5}$ && "$mssql_source_version" =~ ^17\.0\.[0-9]{1,6}\.[0-9]{1,5}$ ]] || fail "Versiones exactas M9 requeridas"
  [[ "$mongo_digest" =~ ^sha256:[a-f0-9]{64}$ && "$mssql_digest" =~ ^sha256:[a-f0-9]{64}$ && "$mssql_source_digest" =~ ^sha256:[a-f0-9]{64}$ ]] || fail "Digests oficiales exactos M9 requeridos"
  [[ "$license" == --accept-developer-license ]] || fail "Aceptación explícita de licencia SQL Server Developer requerida"
  shift 8
  for arg in "$@"; do
    case "$arg" in
      --install-clients) install_clients=true ;;
      --pull-images) pull_images=true ;;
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
  # Prefixed so os-release keys (VERSION=...) never collide with acceptance markers.
  sed 's/^/OS_RELEASE_/' /etc/os-release
  uname -a
  preflight linux
  [[ "$PERSISTIVO_SOURCE_SHA" == "$expected" ]] || fail "El SHA debe coincidir con Windows"
  quality
  clean_tree

  stage "12. DOCKER PREFLIGHT"
  docker --version
  # M9 TLS sources need root-owned native clients; fail here, not after the long matrices.
  mongosh_client="$(command -v mongosh)" || fail "Falta mongosh en PATH"
  sqlcmd_client=/opt/mssql-tools18/bin/sqlcmd
  [[ -x "$sqlcmd_client" ]] || fail "Falta sqlcmd ODBC 18 (paquete mssql-tools18) en $sqlcmd_client"
  require_root_owned_client "$(realpath -- "$mongosh_client")"
  require_root_owned_client "$sqlcmd_client"
  "$mongosh_client" --version
  # sqlcmd -? may exit nonzero after printing usage; the version line is the check.
  grep -E '^Version 18\.' <<< "$("$sqlcmd_client" -? 2>&1 || true)"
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
  # M9 fixtures never pull; their exact digests must exist before the long matrices.
  for spec in "docker.io/library/mongo@$mongo_digest" "mcr.microsoft.com/mssql/server@$mssql_digest" "mcr.microsoft.com/mssql/server@$mssql_source_digest"; do
    docker --host unix:///run/docker.sock image inspect "$spec" >/dev/null 2>&1 || fail "Falta la imagen M9 $spec"
  done
  printf 'POSTGRES_DIGEST=%s\nMYSQL_DIGEST=%s\nMARIADB_DIGEST=%s\n' "$postgres_digest" "$mysql_digest" "$mariadb_digest"
  stage "14. MATRIZ REAL M3–M5"
  pnpm test:m5:docker "$postgres_digest" "$mysql_digest" "$mariadb_digest"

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

  stage "17. MATRIZ REAL M9 - FIXTURE SINTÉTICO"
  node tools/relational/test-m9-mongo-real.mjs "$mongo_version" "$mongo_digest" --approve-owned-synthetic
  node tools/relational/test-m9-sqlserver-real.mjs "$mssql_version" "$mssql_digest" --accept-developer-license-and-approve-synthetic
  stage "17B. M9 FUENTES TLS REALES"
  node tools/relational/test-m9-source-real.mjs mongodb "$mongo_version" "$mongo_digest" "$(realpath -- "$mongosh_client")" --approve-owned-tls-fixture
  node tools/relational/test-m9-source-real.mjs sqlserver "$mssql_source_version" "$mssql_source_digest" "$sqlcmd_client" --accept-developer-license-and-approve-owned-tls-fixture
  stage "18. VSIX RELEASE"
  check_head
  clean_tree
  prior_upgrade_fixture
  xvfb-run -a pnpm test:release
  verify_local_release
  stage "19. RESULTADO"
  check_head
  clean_tree
  git status --short
  printf 'SOURCE_SHA=%s\nV1_WSL_IMPLEMENTED_SCOPE=PASS\nV1_WSL_ACCEPTANCE=NOT_RUN\n' "$PERSISTIVO_SOURCE_SHA"
}

run_logged wsl "$@"
