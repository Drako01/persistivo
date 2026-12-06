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

# Every native client, image and daemon the long stages need, checked before
# the first of them runs. Sets the clients, digests and fingerprints they use.
environment_preflight() {
  stage "02B. ENTORNO NATIVO Y DOCKER"
  if [[ "$install_clients" == true ]]; then
    sudo apt-get install -y --no-install-recommends mariadb-client-core
  fi
  docker --version
  docker --host unix:///run/docker.sock info --format '{{.ServerVersion}}' >/dev/null || fail "Docker daemon no disponible"
  mysql_client="$(command -v mysql)" || fail "Falta el cliente mysql en PATH"
  if "$mysql_client" --version | grep -qi mariadb; then
    fail "mysql resuelve al cliente MariaDB ($mysql_client), que rechaza las opciones TLS de MySQL. Instalar el binario mysql 8.4 de mysql-client-core en /usr/local/bin (root, 0755); ver docs/RELEASING.md"
  fi
  mariadb_client="$(command -v mariadb)" || fail "Falta el cliente mariadb en PATH (paquete mariadb-client-core)"
  "$mariadb_client" --version | grep -qi mariadb || fail "mariadb no es el cliente MariaDB: $mariadb_client"
  "$mysql_client" --version
  "$mariadb_client" --version
  # M9 TLS sources need root-owned native clients.
  mongosh_client="$(command -v mongosh)" || fail "Falta mongosh en PATH"
  mongosh_client="$(realpath -- "$mongosh_client")"
  sqlcmd_client=/opt/mssql-tools18/bin/sqlcmd
  [[ -x "$sqlcmd_client" ]] || fail "Falta sqlcmd ODBC 18 (paquete mssql-tools18) en $sqlcmd_client"
  require_root_owned_client "$mongosh_client"
  require_root_owned_client "$sqlcmd_client"
  "$mongosh_client" --version
  # sqlcmd -? may exit nonzero after printing usage; the version line is the check.
  grep -E '^Version 18\.' <<< "$("$sqlcmd_client" -? 2>&1 || true)"
  test -x /usr/lib/postgresql/16/bin/initdb || fail "Falta PostgreSQL 16 (initdb)"
  /usr/lib/postgresql/16/bin/postgres --version
  command -v xvfb-run >/dev/null || fail "Falta xvfb-run"
  local spec
  for spec in postgres:16.16 mysql:8.4.4 mariadb:11.4.5; do
    if ! docker --host unix:///run/docker.sock image inspect "docker.io/library/$spec" >/dev/null 2>&1; then
      [[ "$pull_images" == true ]] || fail "Falta $spec; usar --pull-images si autorizás la descarga"
      docker --host unix:///run/docker.sock pull "docker.io/library/$spec"
    fi
  done
  postgres_digest="$(image_digest postgres 16.16)"
  mysql_digest="$(image_digest mysql 8.4.4)"
  mariadb_digest="$(image_digest mariadb 11.4.5)"
  # M9 fixtures never pull; their exact digests must exist before the long stages.
  for spec in "docker.io/library/mongo@$mongo_digest" "mcr.microsoft.com/mssql/server@$mssql_digest" "mcr.microsoft.com/mssql/server@$mssql_source_digest"; do
    docker --host unix:///run/docker.sock image inspect "$spec" >/dev/null 2>&1 || fail "Falta la imagen M9 $spec"
  done
  printf 'POSTGRES_DIGEST=%s\nMYSQL_DIGEST=%s\nMARIADB_DIGEST=%s\n' "$postgres_digest" "$mysql_digest" "$mariadb_digest"
  V1_FP_RELATIONAL="postgres=$postgres_digest mysql=$mysql_digest mariadb=$mariadb_digest pg16=$(/usr/lib/postgresql/16/bin/postgres --version)"
  V1_FP_MYSQL="client=$("$mysql_client" --version)"
  V1_FP_MARIADB="client=$("$mariadb_client" --version)"
  V1_FP_MONGO="mongo=$mongo_version@$mongo_digest mongosh=$("$mongosh_client" --version)"
  V1_FP_SQLSERVER="mssql=$mssql_version@$mssql_digest source=$mssql_source_version@$mssql_source_digest sqlcmd=$(sha256sum -- "$sqlcmd_client" | cut -d' ' -f1)"
  echo "ENVIRONMENT_PREFLIGHT=PASS"
}

docker_lane() {
  node tools/relational/docker-matrix.mjs lane "$1" "$postgres_digest" "$mysql_digest" "$mariadb_digest"
}

stage_mysql_tls() {
  node tools/relational/test-server-source-real.mjs mysql 8.4.4 "$mysql_digest" "$mysql_client"
  echo "MYSQL_TLS=PASS"
}

stage_mariadb_tls() {
  node tools/relational/test-server-source-real.mjs mariadb 11.4.5 "$mariadb_digest" "$mariadb_client"
  echo "MARIADB_TLS=PASS"
}

stage_m9_mongodb() {
  node tools/relational/test-m9-mongo-real.mjs "$mongo_version" "$mongo_digest" --approve-owned-synthetic
  node tools/relational/test-m9-source-real.mjs mongodb "$mongo_version" "$mongo_digest" "$mongosh_client" --approve-owned-tls-fixture
}

stage_m9_sqlserver() {
  node tools/relational/test-m9-sqlserver-real.mjs "$mssql_version" "$mssql_digest" --accept-developer-license-and-approve-synthetic
  node tools/relational/test-m9-source-real.mjs sqlserver "$mssql_source_version" "$mssql_source_digest" "$sqlcmd_client" --accept-developer-license-and-approve-owned-tls-fixture
}

validate() {
  local expected="${1:-}" mongo_version="${2:-}" mongo_digest="${3:-}" mssql_version="${4:-}" mssql_digest="${5:-}" mssql_source_version="${6:-}" mssql_source_digest="${7:-}" license="${8:-}" install_clients=false pull_images=false arg
  local mysql_client mariadb_client mongosh_client sqlcmd_client postgres_digest mysql_digest mariadb_digest
  local usage="Uso: bash tools/validation/validate-v1-wsl.sh SHA_WINDOWS MONGO_VERSION MONGO_DIGEST MSSQL_VERSION MSSQL_DIGEST MSSQL_SOURCE_VERSION MSSQL_SOURCE_DIGEST --accept-developer-license [--install-clients] [--pull-images] [--fresh]"
  [[ "$expected" =~ ^[a-f0-9]{40}$ ]] || fail "$usage"
  # Rehearsal runs on SQL Server 2022; the TLS source needs 2025 (strict TDS 8.0 on Linux).
  [[ "$mongo_version" =~ ^8\.0\.[0-9]{1,3}$ && "$mssql_version" =~ ^16\.0\.[0-9]{1,6}\.[0-9]{1,5}$ && "$mssql_source_version" =~ ^17\.0\.[0-9]{1,6}\.[0-9]{1,5}$ ]] || fail "Versiones exactas M9 requeridas"
  [[ "$mongo_digest" =~ ^sha256:[a-f0-9]{64}$ && "$mssql_digest" =~ ^sha256:[a-f0-9]{64}$ && "$mssql_source_digest" =~ ^sha256:[a-f0-9]{64}$ ]] || fail "Digests oficiales exactos M9 requeridos"
  [[ "$license" == --accept-developer-license ]] || fail "Aceptación explícita de licencia SQL Server Developer requerida"
  shift 8
  parse_common_options "$@"
  for arg in "${V1_ARGS[@]}"; do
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
  prior_vsix_preflight
  environment_preflight
  quality
  clean_tree

  stage "10. DOCKER LOCAL"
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

  # Engine lanes, TLS sources and M9 fixtures are independent: ephemeral ports,
  # id-scoped containers and private temp roots. They still share the host:
  # the product's server rehearsal and the fixtures' readiness probes have
  # fixed deadlines, so the relational lanes and the heavy M9 servers (SQL
  # Server, MongoDB) run as two groups instead of all at once. Longest first.
  local engine="${V1_INPUTS_ENGINE[*]}" rel="$V1_FP_BASE $V1_FP_RELATIONAL"
  stage "11. MOTORES RELACIONALES EN PARALELO"
  run_parallel     "docker-postgresql|11A. MATRIZ M3–M5 POSTGRESQL|docker_lane postgresql|$rel|$engine"     "docker-mysql|11B. MATRIZ M3–M5 MYSQL|docker_lane mysql|$rel|$engine"     "docker-mariadb|11C. MATRIZ M3–M5 MARIADB|docker_lane mariadb|$rel|$engine"     "docker-sqlite|11D. MATRIZ M4 SQLITE|docker_lane sqlite|$rel|$engine"     "mysql-tls|11E. MYSQL TLS|stage_mysql_tls|$rel $V1_FP_MYSQL|$engine"     "mariadb-tls|11F. MARIADB TLS|stage_mariadb_tls|$rel $V1_FP_MARIADB|$engine"
  stage "12. MOTORES M9 EN PARALELO"
  run_parallel     "m9-sqlserver|12A. M9 SQL SERVER FIXTURE Y FUENTE TLS|stage_m9_sqlserver|$V1_FP_BASE $V1_FP_SQLSERVER|$engine"     "m9-mongodb|12B. M9 MONGODB FIXTURE Y FUENTE TLS|stage_m9_mongodb|$V1_FP_BASE $V1_FP_MONGO|$engine"
  printf 'M3_DOCKER_MATRIX=PASS SOURCE_SHA=%s\nM4_DOCKER_MATRIX=PASS SOURCE_SHA=%s\nM5_SERVER_MATRIX=PASS SOURCE_SHA=%s\n' \
    "$PERSISTIVO_SOURCE_SHA" "$PERSISTIVO_SOURCE_SHA" "$PERSISTIVO_SOURCE_SHA"

  stage "13. CONTROL SHA"
  check_head
  clean_tree
  run_stage release "14. VSIX RELEASE" stage_release "$V1_FP_BASE $V1_FP_PRIOR" "${V1_INPUTS_ALL[@]}"
  stage "15. RESULTADO"
  check_head
  clean_tree
  git status --short
  printf 'SOURCE_SHA=%s\nV1_WSL_IMPLEMENTED_SCOPE=PASS\nV1_WSL_ACCEPTANCE=NOT_RUN\n' "$PERSISTIVO_SOURCE_SHA"
}

run_logged wsl "$@"
