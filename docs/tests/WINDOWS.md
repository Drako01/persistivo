# Validación local — Windows (UCRT64)

Esta guía reproduce la validación local del propietario, con un checkout independiente en F:/persistivo. No requiere GitHub Actions, publicación ni apertura de PR.

## 1. Requisitos

- Windows con MSYS2 UCRT64, Git y acceso al repositorio.
- Node.js 22.16.0 para Windows x64 y pnpm 10.11.0 (versiones de Quality/package.json).
- Acceso a npm y a los binarios oficiales de VS Code 1.147.0 y 1.149.0.
- SQLite 3.49.1 integrado en Node; no hace falta instalar un servidor SQLite.
- Ruta habitual de la toolchain: /f/persistivo-toolchain/node-v22.16.0-win-x64. Ajustarla si se utiliza otra instalación.

Abrir UCRT64 (no PowerShell ni WSL). Comprobar:

```bash
export PATH="/f/persistivo-toolchain/node-v22.16.0-win-x64:$PATH"
node --version
pnpm --version
git --version
node -p 'process.platform'
```

Si pnpm no está disponible, con el Node indicado en PATH:

```bash
corepack enable
corepack prepare pnpm@10.11.0 --activate
```

## 2. Validación reproducible y registro de evidencia

El ejemplo utiliza la rama acumulativa M2. Para próximos paquetes, modificar BRANCH y conservar las versiones que exijan package.json y el workflow vigente. Se sincroniza únicamente por fast-forward. Si hay modificaciones, conflictos o divergencias, se detiene: resolverlos sin reset, force push ni borrado de trabajo.

El bloque registra la evidencia fuera del repositorio, ejecuta Prettier en modo escritura y, tras pasar calidad, deja cualquier corrección de formato en un commit local. La calificación exige un árbol limpio y SHA exacto. No se sube nada automáticamente; la publicación del commit de formato se realiza en el paso 3, después de PASS.

```bash
(
set -euo pipefail

cd /f/persistivo
export PATH="/f/persistivo-toolchain/node-v22.16.0-win-x64:$PATH"
BRANCH=feat/m2-static-intelligence-020
LOG="$HOME/persistivo-windows-validation.log"

run_validation() {
  echo "========== 01. TOOLCHAIN =========="
  node --version
  pnpm --version
  git --version
  test "$(node --version)" = v22.16.0
  test "$(pnpm --version)" = 10.11.0
  test "$(node -p 'process.platform')" = win32

  echo "========== 02. GIT =========="
  if [ -n "$(git status --porcelain)" ]; then
    git status --short
    echo "ERROR: working tree no limpio"
    return 1
  fi
  git switch "$BRANCH"
  git fetch origin
  git merge --ff-only "origin/$BRANCH"
  git log -1 --oneline

  echo "========== 03. DEPENDENCIAS =========="
  pnpm install --frozen-lockfile

  echo "========== 04. FORMATO =========="
  pnpm format
  pnpm format:check

  echo "========== 05. TYPESCRIPT / BUILD =========="
  pnpm typecheck
  pnpm build

  echo "========== 06. SQLITE REAL =========="
  node --input-type=module -e "
  import { DatabaseSync } from 'node:sqlite';
  const db = new DatabaseSync(':memory:');
  const result = db.prepare('SELECT sqlite_version() AS version').get();
  console.log(result);
  if (result.version !== '3.49.1') process.exit(1);
  db.close();
  "
  node --test tests/m2-sqlite-semantics.test.mjs

  echo "========== 07. TESTS / COVERAGE / BENCHMARK =========="
  pnpm test
  pnpm test:coverage:gate
  pnpm test:benchmark

  echo "========== 08. FORMATO / COMMIT =========="
  git diff --check
  if [ -n "$(git status --porcelain)" ]; then
    git diff --stat
    git diff
    echo "Revisar el diff en otra terminal; escribir SI para commitear solo formato:"
    read -r confirm </dev/tty
    test "$confirm" = SI
    git add -u
    git diff --cached --check
    git commit -m "fix: apply local validation and formatting corrections"
  fi
  test -z "$(git status --porcelain)"

  echo "========== 09. VSIX QUALIFICATION =========="
  export PERSISTIVO_SOURCE_SHA="$(git rev-parse HEAD)"
  # Evitar reutilizar un ejecutable personalizado de otra versión.
  unset PERSISTIVO_CODE_EXECUTABLE
  pnpm test:release

  echo "========== 10. EVIDENCIA =========="
  ls -lh dist/release/
  cat dist/release/SHA256SUMS
  cat dist/release/qualification.json
  git status --short
  test -z "$(git status --porcelain)"

  echo "SOURCE_SHA=$PERSISTIVO_SOURCE_SHA"
  echo "LOCAL_VALIDATION=PASS"
  echo "SQLITE_REAL=PASS"
  echo "INSTALLED_VSIX_E2E=PASS"
  echo "ARTIFACT_INTEGRITY=PASS"
  echo "LINUX_ENGINE_MATRIX=NOT_RUN"
}

run_validation 2>&1 | tee "$LOG"
)
```

El bloque falla si falla algún comando, incluyendo el pipeline de log (pipefail). No ejecutar como condición de un if ni añadir || true, ya que eso puede desactivar el comportamiento de errexit de Bash. Si falla la revisión de formato o la calificación, no publicar el commit hasta corregir y repetir. El artefacto pertenece exclusivamente a SOURCE_SHA.

## 3. Publicar correcciones locales (solo si la validación pasó)

Si el commit local contiene exclusivamente cambios revisados y se acreditó su SHA:

```bash
cd /f/persistivo
git status
git log -1 --oneline
git push origin feat/m2-static-intelligence-020
```

Si el push es rechazado por non-fast-forward, no forzar: actualizar y reconciliar los cambios, volver a validar el SHA resultante. No abrir PR, fusionar ni incrementar la versión desde estos comandos.

## 4. Resultados y solución de problemas

- Log: ~/persistivo-windows-validation.log (HOME de UCRT64).
- Artefactos: dist/release/persistivo-<version>.vsix, SHA256SUMS, qualification.json, inspection.json, build-inventory.json y sbom.cdx.json.
- test:release construye, inspecciona y califica los mismos bytes instalados en ambos hosts VS Code. No publica en marketplaces.
- CLEAN_EXACT_SOURCE_SHA_REQUIRED: revisar git status y PERSISTIVO_SOURCE_SHA; no ignorar archivos trackeados modificados.
- VSIX_PACKAGE_FAILED o QUALIFICATION_FAILED: conservar la salida del subprocess; revisar dependencia, descarga y empaquetado antes de volver a ejecutar.
- No usar versiones de Node/pnpm de Windows en WSL ni compartir node_modules.
- Windows no acredita PostgreSQL/MySQL/MariaDB reales en Linux ni macOS. Continuar con [Linux / WSL](LINUX-WSL.md).

## M3 — regresiones

Sobre el SHA limpio final de feat/m3-isolated-rehearsal-030, después del build:

```bash
node --test tests/m3-*.test.mjs
```

Completar también la suite y gates anteriores. No reutilizar resultados históricos como calificación de otro SHA. Los casos de recuperación interrumpida sin autoridad verificable en Windows deben quedar bloqueados.

La regresión M3 incluye bloqueo explícito de autoridad privada de cleanup interrumpido en Windows, cancelación, evidencia incompleta, journal y CLI. No intentar Docker recovery de Linux en Windows ni extrapolar PASS de un SHA anterior. `pnpm persistivo cleanup-review ROOT RUNID [ATTEMPTID]` es solo inspección offline.

## M3 — scripts de calificación

Para 0.3.0 utilizar `tools/validation/validate-m3-windows.sh` según [M3-CANDIDATE.md](M3-CANDIDATE.md). Los logs fechados permanecen fuera del repo. Los ejemplos históricos anteriores no sustituyen el runner M3.
