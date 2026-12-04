# Validación local — Linux / WSL 2

Esta guía reproduce los pasos Linux del workflow [Quality](../../.github/workflows/quality.yml), con un checkout separado del de Windows. La matriz ejecuta PostgreSQL 16.x nativo, MySQL 8.4.4 y MariaDB 11.4.5 con imágenes oficiales por digest, y SQLite 3.49.1 mediante Node.js. Solo utiliza clusters temporales y datos sintéticos. No configurar bases de producción ni credenciales reales.

## 1. WSL y Docker

Desde PowerShell:

```powershell
wsl --list --verbose
wsl -d Ubuntu
```

Usar WSL 2. Ubuntu 24.04 coincide con CI; Ubuntu 26.04 es la distribución del entorno local del owner y no requiere reinstalación. La compatibilidad Docker Desktop aún está pendiente de calificación real. Comprobar /etc/os-release antes de instalar otra distribución. Solo si se necesita una distribución separada:

```powershell
wsl --install -d Ubuntu-24.04
wsl -d Ubuntu-24.04
```

En Docker Desktop habilitar Settings > General > Use the WSL 2 based engine y Settings > Resources > WSL Integration para la distribución elegida. Aplicar cambios. Dentro de Ubuntu comprobar docker info sin sudo. Alternativamente, un Docker Engine Linux local funcional sirve; no mezclar dos daemons ni cambiar DOCKER_HOST para apuntar a un host remoto. No utilizar Docker en producción para estas pruebas.

Diagnóstico (en Bash Ubuntu, usuario normal; los comandos opcionales pueden mostrar not found):

```bash
cat /etc/os-release
uname -a
whoami
id
command -v node; node --version
command -v pnpm; pnpm --version
corepack --version
docker --version
docker info --format '{{.ServerVersion}}'
ls /usr/lib/postgresql/ 2>/dev/null
psql --version
mysql --version
mariadb --version
openssl version
git --version
free -h
df -h "$HOME"
```

### Docker Desktop en WSL: CLI local de confianza

En Ubuntu 26.04 / WSL 2 se observó con Docker Desktop 29.9.3 que /usr/bin/docker es un enlace absoluto a /mnt/wsl/docker-desktop/cli-tools/usr/bin/docker. El destino está en una imagen ISO9660 de solo lectura, con UID/GID 0 y modo 0775. La política de la rama previa rechazaba el enlace con LOCAL_DOCKER_UNVERIFIED, aunque socket y daemon pasaban todos los controles. PostgreSQL 16.16 y SQLite ya habían pasado en el SHA histórico 6007624; MySQL quedó BLOCKED antes del provisionamiento.

La compatibilidad requiere una copia explícitamente instalada por el administrador, no relaja permisos ni ejecuta el enlace de Desktop. El adaptador admite únicamente el enlace exacto de integración y selecciona /usr/local/lib/persistivo/docker, un archivo regular canónico propiedad de root, sin escritura de grupo/otros, ni bits especiales. Verifica también los directorios y la identidad del archivo/enlace antes de cada comando y sesión. El socket fijo /run/docker.sock y los controles del daemon y los contenedores se conservan. No utiliza PATH, DOCKER_HOST, un endpoint remoto ni una ruta suministrada por el workspace.

Después de actualizar a una revisión que incluya docker-binary.ts, y solo si se confía en la instalación oficial de Docker Desktop:

```bash
(
set -euo pipefail
source_cli=/mnt/wsl/docker-desktop/cli-tools/usr/bin/docker
target_dir=/usr/local/lib/persistivo

test "$(readlink /usr/bin/docker)" = "$source_cli"
test "$(realpath /usr/bin/docker)" = "$source_cli"
test -f "$source_cli"
test "$(stat -c '%u:%g' "$source_cli")" = 0:0
test "$(findmnt -n -o FSTYPE -T "$source_cli")" = iso9660
findmnt -n -o OPTIONS -T "$source_cli" | grep -Eq '(^|,)ro(,|$)'
sha256sum "$source_cli"

for dir in /usr /usr/local /usr/local/lib; do
  test -d "$dir"
  test "$(realpath "$dir")" = "$dir"
  test "$(stat -c '%u' "$dir")" = 0
  mode="$(stat -c '%a' "$dir")"
  (( (8#$mode & 022) == 0 ))
done
test ! -L "$target_dir"
test ! -L "$target_dir/docker"
sudo install -d -o root -g root -m 0755 "$target_dir"
sudo install -o root -g root -m 0755 "$source_cli" "$target_dir/docker"
cmp "$source_cli" "$target_dir/docker"
"$target_dir/docker" --version
stat -c '%F UID=%u GID=%g MODE=%a' "$target_dir/docker"
)
```

El hash se registra para comparar los bytes, no constituye una firma ni una certificación del proveedor. La confianza en la instalación origen es responsabilidad del administrador. Repetir la copia y la calificación tras actualizar Docker Desktop. No cambiar ni reemplazar /usr/bin/docker ni /run/docker.sock. No ejecutar los harnesses con sudo, ni modificar los permisos del socket. Si no hay copia, LOCAL_DOCKER_DESKTOP_CLI_REQUIRED es un bloqueo intencional. En otros tipos de enlaces o destinos, usar Docker Engine nativo en un entorno de pruebas. La selección protegida y los controles de aislamiento del rehearsal MySQL 8.4.4 quedaron verificados en WSL 26.04 sobre el SHA 69f7912. La matriz completa y la captura TLS aún requieren calificación.

### Ubuntu 26.04 y NVM

Si ya se dispone de NVM, se puede sustituir la descarga del tarball por:

```bash
source "$HOME/.nvm/nvm.sh"
nvm install 22.16.0
nvm use 22.16.0
corepack enable
corepack prepare pnpm@10.11.0 --activate
```

Mantener Node 24 u otras versiones para otros proyectos. Los bloques siguientes seleccionan NVM si está disponible y, en caso contrario, el tarball local de Node 22.16.0. No mezclar versiones. Para PostgreSQL 16, si no está en APT, instalar postgresql-common y usar el asistente oficial PGDG /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh; después instalar postgresql-16 y postgresql-client-16. En Ubuntu 26.04 el paquete cliente MySQL es mysql-client-core, en vez de mysql-client-core-8.0. Mantener las versiones de servidores Docker del workflow. No se requiere instalar otra distribución. La evidencia de WSL 26.04 se distingue del runner Ubuntu 24.04 de CI.

## 2. Dependencias (Ubuntu 24.04 amd64)

```bash
sudo apt-get update
sudo apt-get install -y \
  git curl ca-certificates build-essential openssl xz-utils \
  postgresql-16 postgresql-client-16

mkdir -p "$HOME/.local/toolchains"
cd "$HOME/.local/toolchains"
curl -fLO https://nodejs.org/dist/v22.16.0/node-v22.16.0-linux-x64.tar.xz
curl -fLO https://nodejs.org/dist/v22.16.0/SHASUMS256.txt
grep '  node-v22.16.0-linux-x64.tar.xz$' SHASUMS256.txt | sha256sum -c -
tar -xf node-v22.16.0-linux-x64.tar.xz
export PATH="$HOME/.local/toolchains/node-v22.16.0-linux-x64/bin:$PATH"
corepack enable
corepack prepare pnpm@10.11.0 --activate

node --version
pnpm --version
node -p 'process.platform'
docker info
test -x /usr/lib/postgresql/16/bin/initdb
```

Esperado: Node v22.16.0, pnpm 10.11.0 y plataforma linux. No usar node.exe ni pnpm de Windows. En cada nueva terminal exportar el PATH anterior. Si Ubuntu no es 24.04 o la arquitectura no es x86_64, adaptar la instalación de dependencias y el binario de Node; no sustituir PostgreSQL 16 por otra versión mayor. El workflow exige 16.x, no un parche fijo: registrar el parche observado.

Los clientes MySQL y MariaDB se instalan secuencialmente en el paso de motores, como en CI, porque sus paquetes pueden reemplazarse entre sí. APT puede modificar paquetes de clientes instalados: realizarlo en una distribución de pruebas, nunca en un host de producción.

## 3. Checkout exacto

Si todavía no hay clon Linux:

```bash
git clone --branch feat/m2-static-intelligence-020 \
  https://github.com/Drako01/persistivo.git "$HOME/persistivo-linux"
```

Para una validación nueva, seleccionar un SHA completo de 40 caracteres que se quiera calificar. Ejemplo histórico: 60076246bc36b9a4f6653b17e69c2e505490fe57 (validado previamente en Windows). Sustituirlo por el SHA nuevo cuando corresponda; un commit de documentación también cambia el SHA.

```bash
cd "$HOME/persistivo-linux"
test -z "$(git status --porcelain)" && \
  git fetch origin && \
  git checkout --detach 60076246bc36b9a4f6653b17e69c2e505490fe57
git status
git log -1 --oneline
```

No clonar encima de un directorio existente. No usar /mnt/f/persistivo para ejecutar pruebas ni compartir node_modules. Mantener el checkout detached es intencional: evita modificar la rama de desarrollo.

## 4. Calidad y matriz real — bloque integral

Ejecutar como usuario normal, no root. El harness de PostgreSQL crea y elimina sus propios clusters bajo /tmp; no necesita el servicio PostgreSQL habitual. Los harnesses de MySQL/MariaDB crean contenedores aislados y prueban también captura TLS con clientes nativos. Docker debe poder montar los archivos temporales Linux y exponer puertos loopback; si no es posible, corregir la integración antes de calificar.

```bash
(
set -euo pipefail
cd "$HOME/persistivo-linux"
if [ -s "$HOME/.nvm/nvm.sh" ]; then
  export NVM_DIR="$HOME/.nvm"
  set +u
  source "$NVM_DIR/nvm.sh"
  nvm use 22.16.0
  set -u
else
  export PATH="$HOME/.local/toolchains/node-v22.16.0-linux-x64/bin:$PATH"
fi
LOG="$HOME/persistivo-linux-validation.log"

run_validation() {
  echo "========== 01. ENVIRONMENT =========="
  cat /etc/os-release
  uname -a
  node --version
  pnpm --version
  docker --version
  git log -1 --oneline
  test "$(node --version)" = v22.16.0
  test "$(pnpm --version)" = 10.11.0
  test "$(node -p 'process.platform')" = linux
  test "$(id -u)" -ne 0
  test -z "$(git status --porcelain)"
  docker info >/dev/null
  sudo -v
  test -x /usr/lib/postgresql/16/bin/initdb
  SOURCE_SHA="$(git rev-parse HEAD)"
  echo "SOURCE_SHA=$SOURCE_SHA"

  echo "========== 02. DEPENDENCIAS =========="
  pnpm install --frozen-lockfile

  echo "========== 03. QUALITY =========="
  pnpm format:check
  pnpm typecheck
  pnpm build
  pnpm test
  pnpm test:coverage:gate
  pnpm test:benchmark

  echo "========== 04. SQLITE REAL =========="
  node --input-type=module -e "
  import { DatabaseSync } from 'node:sqlite';
  const db = new DatabaseSync(':memory:');
  const result = db.prepare('SELECT sqlite_version() AS version').get();
  console.log(result);
  if (result.version !== '3.49.1') process.exit(1);
  db.close();
  "
  node --test tests/m2-sqlite-semantics.test.mjs
  echo "SQLITE_REAL_LINUX=PASS"

  echo "========== 05. POSTGRESQL REAL =========="
  /usr/lib/postgresql/16/bin/postgres --version
  node tools/postgres/test-fixed-sql.mjs
  echo "POSTGRESQL_REAL=PASS"

  echo "========== 06. MYSQL / MARIADB REAL =========="
  for spec in mysql:8.4.4 mariadb:11.4.5; do
    engine="${spec%%:*}"
    version="${spec#*:}"
    docker pull "docker.io/library/$spec"
    ref="$(docker image inspect "docker.io/library/$spec" \
      --format '{{index .RepoDigests 0}}')"
    digest="${ref#*@}"
    [[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]]
    printf 'ENGINE=%s VERSION=%s IMAGE_DIGEST=%s\n' "$engine" "$version" "$digest"

    node tools/relational/test-server-real.mjs "$engine" "$version" "$digest"

    if [[ "$engine" == mysql ]]; then
      if [ "$(. /etc/os-release; echo "$VERSION_ID")" = 26.04 ]; then
        sudo apt-get install -y --no-install-recommends mysql-client-core
      else
        sudo apt-get install -y --no-install-recommends mysql-client-core-8.0
      fi
      client="$(command -v mysql)"
    else
      sudo apt-get install -y --no-install-recommends mariadb-client-core
      client="$(command -v mariadb)"
    fi
    "$client" --version
    node tools/relational/test-server-source-real.mjs \
      "$engine" "$version" "$digest" "$client"
    printf '%s_REAL=PASS\n' "$(echo "$engine" | tr '[:lower:]' '[:upper:]')"
  done

  echo "========== 07. FINAL =========="
  git status --short
  test -z "$(git status --porcelain)"
  test "$(git rev-parse HEAD)" = "$SOURCE_SHA"
  echo "SOURCE_SHA=$SOURCE_SHA"
  echo "LINUX_QUALITY=PASS"
  echo "LINUX_COVERAGE=PASS"
  echo "LINUX_BENCHMARK=PASS"
  echo "LINUX_ENGINE_MATRIX=PASS"
}

run_validation 2>&1 | tee "$LOG"
)
```

No añadir || true ni ejecutar el bloque como condición de if. El pipeline usa pipefail para que tee no oculte fallos. Log: ~/persistivo-linux-validation.log. Si hay un error, conservar su contexto y no declarar PASS global. No requiere commit ni push desde WSL.

## 5. Installed VSIX Linux E2E (gate independiente)

Además de la matriz, se puede calificar el VSIX en hosts Linux 1.147.0 y 1.149.0, con Xvfb y sandbox real. Es una prueba separada: no se considera aprobada por el paso anterior.

Dependencias orientativas para Ubuntu 24.04:

```bash
sudo apt-get install -y xvfb xauth libgtk-3-0t64 libnss3 \
  libasound2t64 libgbm1 libxss1 libx11-xcb1 libsecret-1-0 \
  libnotify4 libdrm2
```

Ejecutar:

```bash
(
set -euo pipefail
run_vsix() {
cd "$HOME/persistivo-linux"
if [ -s "$HOME/.nvm/nvm.sh" ]; then
  export NVM_DIR="$HOME/.nvm"
  set +u
  source "$NVM_DIR/nvm.sh"
  nvm use 22.16.0
  set -u
else
  export PATH="$HOME/.local/toolchains/node-v22.16.0-linux-x64/bin:$PATH"
fi
test "$(id -u)" -ne 0
test -z "$(git status --porcelain)"
pnpm install --frozen-lockfile

node --input-type=module <<'NODE'
import { downloadAndUnzipVSCode } from '@vscode/test-electron';
for (const version of ['1.147.0', '1.149.0']) {
  await downloadAndUnzipVSCode(version);
}
NODE

for version in 1.147.0 1.149.0; do
  sandbox="$PWD/.vscode-test/vscode-linux-x64-$version/chrome-sandbox"
  test -f "$sandbox"
  test ! -L "$sandbox"
  sudo chown root:root "$sandbox"
  sudo chmod 4755 "$sandbox"
  test "$(stat -c '%u:%g:%a' "$sandbox")" = '0:0:4755'
done

export PERSISTIVO_SOURCE_SHA="$(git rev-parse HEAD)"
unset PERSISTIVO_CODE_EXECUTABLE
xvfb-run -a pnpm test:release
cat dist/release/SHA256SUMS
cat dist/release/qualification.json
echo "SOURCE_SHA=$PERSISTIVO_SOURCE_SHA"
echo "LINUX_INSTALLED_VSIX_E2E=PASS"
}
run_vsix 2>&1 | tee "$HOME/persistivo-linux-vsix.log"
)
```

El bloque utiliza pipefail para conservar el error del proceso de calificación. El sandbox debe ser el binario descargado del host oficial, nunca un binario arbitrario. No usar --no-sandbox ni sudo para ejecutar Node o VS Code. Si WSL no permite el sandbox requerido, registrar el gate como FAIL/NOT_RUN según la evidencia y usar un runner Linux compatible. La calificación Linux no sustituye macOS, ni el workflow remoto, ni la autorización de release.

### Evidencia de Installed VSIX Linux (2026-12-03)

El owner confirmó en Ubuntu 26.04 / WSL 2 sobre a2829112532e42f3f91f9441c7c2803d89e0da05: instalación de dependencias Electron, descarga de ambos hosts, sandbox root:root 4755, xvfb-run y test:release PASS. Artefacto persistivo-0.1.1.vsix, SHA256 521d116c28a8f9d2197df24017fa072fcab3671d07ad702305b98ce500a04711, sha256sum -c OK, plataforma linux. Ambos hosts verificaron 279 archivos y coincidencia del manifest.

| Host VS Code | Node integrado | SQLite integrado | Host smoke y calificación |
| ------------ | -------------- | ---------------- | ------------------------- |
| 1.147.0      | 24.22.1        | 3.53.4           | PASS                      |
| 1.149.0      | 24.22.3        | 3.54.1           | PASS                      |

En ambos: runtime, backupRestore, downForward, denial, failure, cancellation y cleanup PASS; sourcePreserved true. Alcance: lifecycle central, análisis offline y rehearsal/recovery SQLite sintético en bytes instalados. Click físico, UX visual y calificación Docker de servidores son gates separados. Las versiones SQLite del Extension Host no sustituyen la prueba Node 22.16.0/SQLite 3.49.1 independiente. release INCONCLUSIVE y publicationAuthorized false son el estado esperado de una calificación sin autorización de publicación. El owner verificó árbol limpio y SHA inalterado al finalizar. LINUX_INSTALLED_VSIX_E2E=PASS; LINUX_ARTIFACT_INTEGRITY=PASS para el SHA indicado, no para una futura 0.2.0.

Conservar los hosts descargados, dependencias y sandbox mientras permanezcan válidos; no reinstalar en cada release. Para un nuevo candidato ejecutar la sección 5 sobre el SHA limpio definitivo, verificando nuevamente permisos y versiones. Guardar qualification.json y SHA256SUMS fuera del repositorio junto al log si se necesita preservar evidencia antes de generar otro artefacto.

## 6. Troubleshooting

- docker info falla: revisar Docker Desktop y WSL Integration; no usar sudo node, ni abrir el daemon por TCP sin autenticación.
- NONROOT_LINUX_REQUIRED: ejecutar como usuario normal.
- initdb ausente: instalar PostgreSQL 16 en la ruta exacta del harness.
- Error de cliente nativo o TLS: revisar versión, rutas reales, propiedad root y permisos; el adapter exige un binario confiable. No deshabilitar TLS.
- Contenedores/puertos/mounts: revisar Docker local, logs y recursos. No borrar contenedores ajenos ni ejecutar docker system prune como reparación automática.
- Memoria/disco: ejecutar motores secuencialmente; comprobar free -h y df -h.
- Fallo de VSIX: comprobar dependencias de Electron y sandbox. No reducir controles.
- Si cambia el SHA, volver a calificar; no trasladar PASS históricos a un commit nuevo.

## 7. Reutilización: preflight Docker y reintento de motores

La instalación de la toolchain, PostgreSQL y la copia protegida del CLI se realiza una vez por entorno. No reinstalar Ubuntu ni Docker Desktop para cada versión. Tras una actualización del CLI de Desktop, verificar la fuente y renovar la copia mediante el procedimiento de la sección 1. No copiar automáticamente un binario no verificado.

Para cada revisión nueva, actualizar el checkout limpio y seleccionar el SHA exacto a validar. Conservar logs separados por SHA. El bloque siguiente comprueba únicamente la regresión Docker y los motores MySQL/MariaDB: sirve para diagnosticar/reintentar sin repetir inmediatamente los tests offline. No sustituye la calificación integral de la revisión ni permite trasladar evidencia de otro SHA.

```bash
(
set -eo pipefail
cd "$HOME/persistivo-linux"
if [ -s "$HOME/.nvm/nvm.sh" ]; then
  source "$HOME/.nvm/nvm.sh"
  nvm use 22.16.0
else
  export PATH="$HOME/.local/toolchains/node-v22.16.0-linux-x64/bin:$PATH"
fi
test "$(node --version)" = v22.16.0
test "$(pnpm --version)" = 10.11.0
test "$(id -u)" -ne 0
test -z "$(git status --porcelain)"
SOURCE_SHA="$(git rev-parse HEAD)"
LOG="$HOME/persistivo-engines-$SOURCE_SHA.log"

run_engines() {
  echo "SOURCE_SHA=$SOURCE_SHA"
  cat /etc/os-release
  docker --version
  pnpm install --frozen-lockfile
  pnpm typecheck
  pnpm build
  node --test tests/docker-binary.test.mjs

  node --input-type=module <<'NODE'
import { withLocalDocker } from './dist/packages/adapters/src/docker-local.js';
import { daemonObservation } from './dist/packages/adapters/src/runtime-preflight.js';
await withLocalDocker(async (run) => {
  console.log('LOCAL_DOCKER=PASS');
  const daemon = await daemonObservation(run);
  console.log(JSON.stringify(daemon, null, 2));
  if (!daemon.ready) throw Error('SERVER_DAEMON_BLOCKED');
  console.log('DAEMON_POLICY=PASS');
});
NODE

  for spec in mysql:8.4.4 mariadb:11.4.5; do
    engine="${spec%%:*}"
    version="${spec#*:}"
    docker pull "docker.io/library/$spec"
    ref="$(docker image inspect "docker.io/library/$spec" --format '{{index .RepoDigests 0}}')"
    digest="${ref#*@}"
    [[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]]
    printf 'ENGINE=%s VERSION=%s IMAGE_DIGEST=%s\n' "$engine" "$version" "$digest"
    node tools/relational/test-server-real.mjs "$engine" "$version" "$digest"
    if [ "$engine" = mysql ]; then
      if [ "$(. /etc/os-release; echo "$VERSION_ID")" = 26.04 ]; then
        sudo apt-get install -y --no-install-recommends mysql-client-core
      else
        sudo apt-get install -y --no-install-recommends mysql-client-core-8.0
      fi
      client="$(command -v mysql)"
    else
      sudo apt-get install -y --no-install-recommends mariadb-client-core
      client="$(command -v mariadb)"
    fi
    "$client" --version
    node tools/relational/test-server-source-real.mjs "$engine" "$version" "$digest" "$client"
    echo "${engine^^}_REAL=PASS"
  done

  test "$(git rev-parse HEAD)" = "$SOURCE_SHA"
  test -z "$(git status --porcelain)"
  echo "MYSQL_MARIADB_MATRIX=PASS"
}

run_engines 2>&1 | tee "$LOG"
)
```

Si falla el preflight, revisar primero el enlace exacto, la copia protegida y el socket. Si pasa el preflight pero el rehearsal devuelve BLOCKED, no asumir que el problema es el mismo: el adapter también valida imagen, daemon y aislamiento de cada contenedor. Conservar el log y no relajar los controles. Si se requiere reintentar un motor, ejecutar sus dos harnesses con la misma versión y digest. Un PASS de rehearsal sin captura TLS no acredita ese motor completo.

### Evidencia observada y pendiente

- SHA 60076246bc36b9a4f6653b17e69c2e505490fe57: Windows y Linux offline, SQLite 3.49.1 y PostgreSQL 16.16 PASS según ejecución del owner. MySQL BLOCKED por LOCAL_DOCKER_UNVERIFIED; MariaDB y Linux Installed VSIX NOT_RUN. Daemon Docker Desktop 29.9.3: todos los controles de inspectDaemon PASS; el enlace de integración fue el bloqueante confirmado.
- SHA 69f791214b6bbf72c469f6b483deb2085b737127: evidencia del owner del 2026-12-03: typecheck/build PASS; regresiones Docker 5/5 PASS; copia CLI root:root 0755 con bytes cotejados; LOCAL_DOCKER, DAEMON_POLICY (7/7) y DOCKER_DESKTOP_COMPATIBILITY_PREFLIGHT PASS. MySQL 8.4.4 rehearsal PASS (setup/up/down/forward, backup/restauración, limpieza y escenarios negativos de rollback y efectos parciales); imagen sha256:23818b7d7de427096ab1427b2e3d9d5e14a5b933f9a4431a482d6414bc879091. Cliente nativo MySQL 8.4.13 instalado. MySQL TLS FAIL por ERROR 2002 (socket ausente durante creación de fixture), MariaDB NOT_RUN, matriz global no aprobada. Los FAIL intencionales de rehearsal negativo no son fallos del harness.
- SHA a2829112532e42f3f91f9441c7c2803d89e0da05: owner confirma TypeScript y build PASS; regresiones Docker/readiness 9/9 PASS, servidor MySQL definitivo listo, restricciones nativas, precisión decimal e índice fallido con commit implícito PASS, captura TLS con IP/CA/cliente fijados, privilegios mínimos y rechazo de aprobación/digest inválido PASS. Servidor MySQL 8.4.4, digest sha256:23818b7d7de427096ab1427b2e3d9d5e14a5b933f9a4431a482d6414bc879091; cliente 8.4.13-0ubuntu0.26.04.2; Node 22.16.0. Error 2002 no reproducido tras la corrección. En la ejecución selectiva posterior del mismo SHA, MariaDB 11.4.5 rehearsal y TLS PASS, imagen sha256:49117dcc565cf51aa57ac5fca59ab31213402ff0eae6ffc13c46a37b938f7e4b, cliente 11.8.6-MariaDB (Ubuntu paquete 1:11.8.6-5ubuntu0.1). Setup/up/down/forward, backup/restauración, journal, limpieza y los escenarios negativos de rollback y efectos parciales aprobados; restricciones nativas, precisión, índice fallido con commit implícito, IP/CA/cliente, privilegios mínimos y rechazos de aprobación/digest PASS. APT sustituyó mysql-client-core por mariadb-client-core como se esperaba. Las cuatro familias tienen evidencia histórica favorable, pero la matriz integral del SHA definitivo sigue pendiente.
- Cualquier SHA posterior, incluso documental, necesita su propia calificación cuando sea candidato a release. No abrir PR ni publicar por el mero resultado de un preflight.

### ERROR 2002 al inicializar la fixture TLS

El contenedor de captura TLS es independiente de los contenedores del rehearsal. La condición de readiness anterior (SELECT 1 por socket) podía aceptar el servidor temporal de inicialización de la imagen oficial, antes del arranque del servidor definitivo. El síntoma observado fue la desaparición del socket inmediatamente después del readiness. El reintento real sobre a282911 confirmó que la corrección permitió completar la prueba; no se reprodujo el error 2002.

Corrección validada en MySQL 8.4.4 y MariaDB 11.4.5: esperar por socket autenticado hasta que @@GLOBAL.skip_networking sea 0 y @@GLOBAL.port coincida con el puerto publicado; timeout de 90 segundos y máximo de 3 segundos por sondeo. No se desactiva TLS ni se reintentan escrituras DDL ambiguas. Se añade regresión de bootstrap, socket intermitente, puerto incorrecto, timeout y argumentos inválidos. Los errores del harness no deben imprimir las credenciales sintéticas de los procesos hijos. Referencias: tools/relational/server-source-readiness.mjs y tests/server-source-readiness.test.mjs.

Para reintentar únicamente la captura MySQL tras actualizar al SHA corregido, desde el checkout Linux limpio:

```bash
(
set -eo pipefail
cd "$HOME/persistivo-linux"
source "$HOME/.nvm/nvm.sh"
nvm use 22.16.0
test -z "$(git status --porcelain)"
pnpm typecheck
pnpm build
node --test tests/docker-binary.test.mjs tests/server-source-readiness.test.mjs
docker pull docker.io/library/mysql:8.4.4
ref="$(docker image inspect docker.io/library/mysql:8.4.4 --format '{{index .RepoDigests 0}}')"
digest="${ref#*@}"
[[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]]
echo "SOURCE_SHA=$(git rev-parse HEAD)"
echo "IMAGE_DIGEST=$digest"
mysql --version
node tools/relational/test-server-source-real.mjs mysql 8.4.4 "$digest" "$(command -v mysql)"
echo "MYSQL_TLS=PASS"
)
```

No reinstalar la copia protegida Docker si la instalación y sus bytes no cambiaron. Si esta prueba pasa, ejecutar la sección 7 completa para validar ambos motores sobre el mismo SHA y luego el gate VSIX Linux. Si falla TLS_FIXTURE_NOT_READY, preservar el código de error y revisar inicialización y disponibilidad del puerto, sin publicar contraseñas ni ejecutar limpiezas globales de Docker.

### Reintento selectivo MariaDB 11.4.5

Una vez validada la captura TLS MySQL, continuar sobre el mismo SHA de diagnóstico, sin reinstalar la toolchain o la copia Docker. El cambio del paquete cliente puede reemplazar el cliente MySQL; es esperado en Ubuntu. No usar este procedimiento en un host con dependencias de producción. El bloque completo de la sección 7 sigue siendo necesario para calificar ambos motores en la revisión definitiva.

```bash
(
set -eo pipefail
cd "$HOME/persistivo-linux"
source "$HOME/.nvm/nvm.sh"
nvm use 22.16.0
test -z "$(git status --porcelain)"
test "$(node --version)" = v22.16.0
test "$(id -u)" -ne 0
SOURCE_SHA="$(git rev-parse HEAD)"
run_mariadb() {
  echo "SOURCE_SHA=$SOURCE_SHA"
  docker pull docker.io/library/mariadb:11.4.5
  ref="$(docker image inspect docker.io/library/mariadb:11.4.5 --format '{{index .RepoDigests 0}}')"
  digest="${ref#*@}"
  [[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]]
  echo "IMAGE_DIGEST=$digest"
  pnpm build
  node tools/relational/test-server-real.mjs mariadb 11.4.5 "$digest"
  echo "MARIADB_REHEARSAL=PASS"
  sudo apt-get install -y --no-install-recommends mariadb-client-core
  client="$(command -v mariadb)"
  "$client" --version
  node tools/relational/test-server-source-real.mjs mariadb 11.4.5 "$digest" "$client"
  echo "MARIADB_TLS=PASS"
  test "$(git rev-parse HEAD)" = "$SOURCE_SHA"
  test -z "$(git status --porcelain)"
  echo "MARIADB_REAL=PASS"
}
run_mariadb 2>&1 | tee "$HOME/persistivo-mariadb-$SOURCE_SHA.log"
)
```

No marcar el gate global de motores a partir de resultados de SHAs diferentes. Conservar los logs como evidencia histórica y repetir la matriz en el SHA final de release.


## M3 — regresiones en desarrollo

En el checkout de la rama M3, después de completar la implementación y congelar el SHA, ejecutar primero el build y las regresiones nuevas:

```bash
pnpm build
node --test tests/m3-*.test.mjs
```

Estas pruebas no sustituyen la matriz completa descrita arriba, ni Quality y VSIX instalado. Solo targets descartables; nunca credenciales o datos reales. No acreditar PASS con el checkpoint anterior de M2. Estado de las pruebas nuevas: NOT_RUN.

### M3 — regresión adicional de interrupción Docker (NOT_RUN)

Solo después del cierre de código: ejecutar los tres motores con las versiones y los digests oficiales previamente instalados y verificados, sin pull implícito ni recursos de producción. Para cada motor:

```bash
node tools/relational/test-abrupt-provisioning.mjs ENGINE VERSION sha256:DIGEST_VERIFICADO
```

ENGINE: postgresql, mysql o mariadb. El harness provoca un exit posterior al provisioning y verifica nuevo consentimiento y limpieza exacta. Si falla conserva el proyecto para recuperación. No usar prune. Para inspección offline: `pnpm persistivo cleanup-review ROOT RUNID [ATTEMPTID]`. No sustituye la matriz completa ni acredita publicación.

### M3 — pérdida de respuesta de create (NOT_RUN)

Ejecutar únicamente contra daemon local confiable e imágenes oficiales verificadas. El harness de integración provoca exit del proceso inmediatamente después de un create real, antes de recibir/persistir el ID definitivo. Para cada motor (postgresql, mysql, mariadb), ejecutar ambos puntos de interrupción:

```bash
node tools/relational/test-lost-create-reply.mjs ENGINE VERSION sha256:DIGEST_VERIFICADO first
node tools/relational/test-lost-create-reply.mjs ENGINE VERSION sha256:DIGEST_VERIFICADO second
```

En PostgreSQL second ejercita recovery independiente origin/destination. En MySQL/MariaDB utiliza el mismo lifecycle de provisioning, las políticas y los receipts que el adaptador productivo. La recuperación no recibe IDs del test: los resuelve por el receipt privado. Verifica rechazo sin consentimiento, nueva aprobación, eliminación exacta, cadena original intacta y cadena de cleanup separada. En caso de fallo conserva el proyecto y sus receipts; no ejecutar prune. El resultado PARTIAL de un journal relacional sin target final es intencional: no acredita una limpieza global.

### M3 — matriz real unificada del candidato

Con las tres imágenes oficiales previamente instaladas, registrar y verificar los digests correspondientes a PostgreSQL 16.16, MySQL 8.4.4 y MariaDB 11.4.5. Ejecutar sobre el mismo SHA limpio luego del build:

```bash
pnpm test:m3:docker "$POSTGRES_DIGEST" "$MYSQL_DIGEST" "$MARIADB_DIGEST"
```

La matriz ejecuta SQL PostgreSQL local, los servicios productivos PostgreSQL en Docker (rehearsal, down/forward, restore independiente), MySQL/MariaDB reales, abrupt exit y pérdida de respuesta de create en ambos límites. No descarga imágenes. No reemplaza las pruebas TLS de fuente ni el VSIX instalado. No ejecutar sobre un proyecto productivo.

## M3 — scripts de calificación

Para 0.3.0 utilizar `tools/validation/validate-m3-wsl.sh` según [M3-CANDIDATE.md](M3-CANDIDATE.md). Los logs fechados permanecen fuera del repo. Los ejemplos históricos anteriores no sustituyen el runner M3.
