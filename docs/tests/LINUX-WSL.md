# Validación local — Linux / WSL 2

Esta guía reproduce los pasos Linux del workflow [Quality](../../.github/workflows/quality.yml), con un checkout separado del de Windows. La matriz ejecuta PostgreSQL 16.x nativo, MySQL 8.4.4 y MariaDB 11.4.5 con imágenes oficiales por digest, y SQLite 3.49.1 mediante Node.js. Solo utiliza clusters temporales y datos sintéticos. No configurar bases de producción ni credenciales reales.

## 1. WSL y Docker

Desde PowerShell:

~~~powershell
wsl --list --verbose
wsl -d Ubuntu
~~~

Usar Ubuntu 24.04 (WSL 2), equivalente en distribución al CI. Si Ubuntu ya está instalado, comprobar /etc/os-release antes de instalar otra distribución. Si se necesita una distribución separada:

~~~powershell
wsl --install -d Ubuntu-24.04
wsl -d Ubuntu-24.04
~~~

En Docker Desktop habilitar Settings > General > Use the WSL 2 based engine y Settings > Resources > WSL Integration para la distribución elegida. Aplicar cambios. Dentro de Ubuntu comprobar docker info sin sudo. Alternativamente, un Docker Engine Linux local funcional sirve; no mezclar dos daemons ni cambiar DOCKER_HOST para apuntar a un host remoto. No utilizar Docker en producción para estas pruebas.

Diagnóstico (en Bash Ubuntu, usuario normal; los comandos opcionales pueden mostrar not found):

~~~bash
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
~~~

## 2. Dependencias (Ubuntu 24.04 amd64)

~~~bash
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
~~~

Esperado: Node v22.16.0, pnpm 10.11.0 y plataforma linux. No usar node.exe ni pnpm de Windows. En cada nueva terminal exportar el PATH anterior. Si Ubuntu no es 24.04 o la arquitectura no es x86_64, adaptar la instalación de dependencias y el binario de Node; no sustituir PostgreSQL 16 por otra versión mayor. El workflow exige 16.x, no un parche fijo: registrar el parche observado.

Los clientes MySQL y MariaDB se instalan secuencialmente en el paso de motores, como en CI, porque sus paquetes pueden reemplazarse entre sí. APT puede modificar paquetes de clientes instalados: realizarlo en una distribución de pruebas, nunca en un host de producción.

## 3. Checkout exacto

Si todavía no hay clon Linux:

~~~bash
git clone --branch feat/m2-static-intelligence-020 \
  https://github.com/Drako01/persistivo.git "$HOME/persistivo-linux"
~~~

Para una validación nueva, seleccionar un SHA completo de 40 caracteres que se quiera calificar. Ejemplo histórico: 60076246bc36b9a4f6653b17e69c2e505490fe57 (validado previamente en Windows). Sustituirlo por el SHA nuevo cuando corresponda; un commit de documentación también cambia el SHA.

~~~bash
cd "$HOME/persistivo-linux"
test -z "$(git status --porcelain)" && \
  git fetch origin && \
  git checkout --detach 60076246bc36b9a4f6653b17e69c2e505490fe57
git status
git log -1 --oneline
~~~

No clonar encima de un directorio existente. No usar /mnt/f/persistivo para ejecutar pruebas ni compartir node_modules. Mantener el checkout detached es intencional: evita modificar la rama de desarrollo.

## 4. Calidad y matriz real — bloque integral

Ejecutar como usuario normal, no root. El harness de PostgreSQL crea y elimina sus propios clusters bajo /tmp; no necesita el servicio PostgreSQL habitual. Los harnesses de MySQL/MariaDB crean contenedores aislados y prueban también captura TLS con clientes nativos. Docker debe poder montar los archivos temporales Linux y exponer puertos loopback; si no es posible, corregir la integración antes de calificar.

~~~bash
(
set -euo pipefail
cd "$HOME/persistivo-linux"
export PATH="$HOME/.local/toolchains/node-v22.16.0-linux-x64/bin:$PATH"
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
      sudo apt-get install -y --no-install-recommends mysql-client-core-8.0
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
~~~

No añadir || true ni ejecutar el bloque como condición de if. El pipeline usa pipefail para que tee no oculte fallos. Log: ~/persistivo-linux-validation.log. Si hay un error, conservar su contexto y no declarar PASS global. No requiere commit ni push desde WSL.

## 5. Installed VSIX Linux E2E (gate independiente)

Además de la matriz, se puede calificar el VSIX en hosts Linux 1.147.0 y 1.149.0, con Xvfb y sandbox real. Es una prueba separada: no se considera aprobada por el paso anterior.

Dependencias orientativas para Ubuntu 24.04:

~~~bash
sudo apt-get install -y xvfb xauth libgtk-3-0t64 libnss3 \
  libasound2t64 libgbm1 libxss1 libx11-xcb1 libsecret-1-0 \
  libnotify4 libdrm2
~~~

Ejecutar:

~~~bash
(
set -euo pipefail
cd "$HOME/persistivo-linux"
export PATH="$HOME/.local/toolchains/node-v22.16.0-linux-x64/bin:$PATH"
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
) 2>&1 | tee "$HOME/persistivo-linux-vsix.log"
~~~

Para este último bloque ejecutar previamente set -o pipefail en la terminal Bash, de modo que el pipeline externo conserve el error. El sandbox debe ser el binario descargado del host oficial, nunca un binario arbitrario. No usar --no-sandbox ni sudo para ejecutar Node o VS Code. Si WSL no permite el sandbox requerido, registrar el gate como FAIL/NOT_RUN según la evidencia y usar un runner Linux compatible. La calificación Linux no sustituye macOS, ni el workflow remoto, ni la autorización de release.

## 6. Troubleshooting

- docker info falla: revisar Docker Desktop y WSL Integration; no usar sudo node, ni abrir el daemon por TCP sin autenticación.
- NONROOT_LINUX_REQUIRED: ejecutar como usuario normal.
- initdb ausente: instalar PostgreSQL 16 en la ruta exacta del harness.
- Error de cliente nativo o TLS: revisar versión, rutas reales, propiedad root y permisos; el adapter exige un binario confiable. No deshabilitar TLS.
- Contenedores/puertos/mounts: revisar Docker local, logs y recursos. No borrar contenedores ajenos ni ejecutar docker system prune como reparación automática.
- Memoria/disco: ejecutar motores secuencialmente; comprobar free -h y df -h.
- Fallo de VSIX: comprobar dependencias de Electron y sandbox. No reducir controles.
- Si cambia el SHA, volver a calificar; no trasladar PASS históricos a un commit nuevo.
