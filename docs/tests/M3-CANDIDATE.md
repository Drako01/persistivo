# Persistivo 0.3.0 — calificación definitiva del candidato M3

Rama: `feat/m3-isolated-rehearsal-030`. Usar el HEAD del commit de congelación que cambia el manifest a 0.3.0, o el descendiente que solo normalice formato. No usar logs de otro SHA. Mantener `release/acceptance.json` en pending hasta acreditar todos los gates. No publicar ni abrir PR durante esta ejecución.

## Windows — PowerShell (F:\\persistivo)

Con el entorno existente, ejecutar:

```powershell
$ErrorActionPreference = 'Stop'
Set-Location F:\\persistivo
function Run([scriptblock]$Command) {
  & $Command
  if ($LASTEXITCODE -ne 0) { throw "Falló la validación ($LASTEXITCODE)" }
}
Run { git fetch origin }
if (git status --porcelain) { throw 'Working tree no limpio' }
Run { git switch feat/m3-isolated-rehearsal-030 }
Run { git merge --ff-only origin/feat/m3-isolated-rehearsal-030 }
Run { pnpm install --frozen-lockfile }
# Solo normalización mecánica; no editar lógica para pasar tests.
Run { pnpm format }
Run { pnpm format:check }
Run { pnpm typecheck }
Run { pnpm build }
Run { pnpm test }
Run { pnpm test:coverage:gate }
Run { pnpm test:benchmark }
if (git status --porcelain) {
  Run { git add -- packages tests package.json tsconfig.json }
  Run { git commit -m 'style(m3): normalize candidate formatting' }
  if (git status --porcelain) { throw 'Quedaron cambios sin registrar' }
  Run { git push origin feat/m3-isolated-rehearsal-030 }
}
$env:PERSISTIVO_SOURCE_SHA = (git rev-parse HEAD).Trim()
Run { pnpm test:release }
Write-Host "M3_WINDOWS=PASS SOURCE_SHA=$env:PERSISTIVO_SOURCE_SHA"
```

Registrar stdout/stderr y el SHA. La normalización se hace una sola vez, si Prettier modifica archivos; la matriz WSL debe usar exactamente ese SHA. Si hay errores de compilación, tests o packaging, detenerse y conservar el log; no quitar assertions ni marcar aceptación.

## Ubuntu / WSL

En el checkout Linux ya preparado (Node 22.16.0, pnpm 10.11.0, PostgreSQL 16, clientes TLS y Docker local protegido), ejecutar:

```bash
set -euo pipefail
cd "$HOME/persistivo-linux"
git fetch origin
test -z "$(git status --porcelain)"
git switch feat/m3-isolated-rehearsal-030
git merge --ff-only origin/feat/m3-isolated-rehearsal-030
export PERSISTIVO_SOURCE_SHA="$(git rev-parse HEAD)"
pnpm install --frozen-lockfile
pnpm format:check
pnpm typecheck
pnpm build
pnpm test
pnpm test:coverage:gate
pnpm test:benchmark
```

Verificar previamente la identidad/digest de las imágenes oficiales instaladas (postgres:16.16, mysql:8.4.4, mariadb:11.4.5). No usar digests desconocidos. Con los tres digests exactos en variables `POSTGRES_DIGEST`, `MYSQL_DIGEST` y `MARIADB_DIGEST`:

```bash
pnpm test:m3:docker "$POSTGRES_DIGEST" "$MYSQL_DIGEST" "$MARIADB_DIGEST"
```

Completar la validación TLS real de MySQL y MariaDB en [LINUX-WSL.md](LINUX-WSL.md), sección 7, usando los clientes ya preparados y los mismos digests. La prueba PostgreSQL TLS está incluida en test-fixed-sql. Finalmente:

```bash
xvfb-run -a pnpm test:release
test "$(git rev-parse HEAD)" = "$PERSISTIVO_SOURCE_SHA"
test -z "$(git status --porcelain)"
printf 'M3_WSL=PASS SOURCE_SHA=%s\n' "$PERSISTIVO_SOURCE_SHA"
```

El VSIX debe instalarse y pasar E2E en VS Code 1.147.0 y 1.149.0. Guardar el artefacto y los reportes/manifest/checksums generados por el pipeline; no reconstruir ni publicar un artefacto distinto como si fuera el calificado. Los cuatro checks de PR siguen obligatorios. El owner registra aceptación después de PASS y solo entonces se prepara el PR acumulativo. No habilitar AutoMerge ni publicación anticipada.
