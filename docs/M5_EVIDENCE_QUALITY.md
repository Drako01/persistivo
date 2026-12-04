# M5 — evidencia y quality gates

Estado: candidato 0.5.0 con calificación local integral PASS (Windows y WSL, mismo SHA `8c191ba478ace5c97c0d8196cfb321a83068c40b`). La tabla siguiente conserva el alcance de implementación y las verificaciones originalmente planificadas. Los resultados ejecutados están registrados en [CONTINUITY_STATE.md](CONTINUITY_STATE.md). M5.G local PASS para el alcance soportado; Quality y publicación oficial pendientes. No sustituye el checklist maestro ni amplía la autoridad de ejecución.

| Requisito | Código incorporado | Evidencia pendiente |
|---|---|---|
| RF-33.1–3 | Esquema v2, importación estricta, totales reconciliados, timestamps del journal, proyección por motor, migración v1, golden digests | Compilación, ejecución de golden y matriz real; cancelación explícita incorporada en los journals relacionales y PostgreSQL |
| RF-34.1–3 | Baseline SHA, comparación de aserciones, objetos y componentes, identidad/semántica de hallazgos, enlace verificado | Ejecución de pruebas de selección por digest, enlaces y baseline archivado |
| RF-35.1–3 | Historial de archivos/journals, límites, detección de corrupción, escritura inmutable, retiro reproducible JSON/MD/JUnit, pruebas de carrera/crash/permisos | Ejecución de pruebas y verificación multiplataforma |
| RF-36.1–3 | Política local v2 scoped, strict/regression-only, revisión separada de dossier, SHA y códigos de salida | Ejecución de pruebas de política; baseline histórico no autenticado permanece INCONCLUSIVE |
| RF-37.1–3 | Allowlist sin SQL/secretos/rutas, aprobación exacta, exports acotados, canary en proyecciones/artefactos/clipboard y CLI | Ejecución de smoke instalado y pruebas de diagnósticos redactados |
| RF-38.1–2 | Operación M5 del Control Center en tres idiomas, selección unificada, comparación, navegación a hallazgos, export y stale detection | Verificación integral de acciones de la interfaz y compatibilidad de los flujos existentes |
| M5.G | PASS local | Windows + WSL + VSIX PASS; Quality y publicación pendientes |

No se afirma PASS de ninguna prueba que no se haya ejecutado. Los archivos de journal históricos sin timestamp conservan la omisión; no se inventan fechas. Las observaciones se limitan al alcance soportado y no prueban compatibilidad universal de motores. El gate local no concede autoridad de ejecución ni publicación. La evidencia importada no autentica un baseline.

## CLI

Después de compilar con pnpm build, los comandos acumulados son:

- pnpm persistivo m5-review ROOT SELECTION [json|markdown|junit]
- pnpm persistivo m5-local-policy ROOT POLICY
- pnpm persistivo m5-run-history ROOT all [RUN_PREFIX]
- pnpm persistivo m5-remove-selection-preview ROOT SELECTION json|markdown|junit
- pnpm persistivo m5-remove-selection ROOT SELECTION json|markdown|junit APPROVAL_SHA256
- pnpm persistivo m5-relational-report ROOT RUNID json
- pnpm persistivo m5-runtime-report ROOT RUNID DRAFT json
- pnpm persistivo m5-static-report ROOT ENGINE VERSION DIRECTORY json
- pnpm persistivo m5-migrate ROOT FILE SHA256
- pnpm persistivo m5-workspace-report ROOT PROJECT DRAFT RUNID bound|independent
- pnpm persistivo m5-compare ROOT BEFORE AFTER BASELINE_SHA256
- pnpm persistivo m5-compare-archive ROOT REPORT BASELINE_SHA256
- pnpm persistivo m5-gate ROOT REPORT strict
- pnpm persistivo m5-gate ROOT REPORT regression-only BASELINE BASELINE_SHA256
- pnpm persistivo m5-history ROOT all [DIGEST_PREFIX]
- pnpm persistivo m5-archive-preview ROOT REPORT
- pnpm persistivo m5-archive-store ROOT REPORT APPROVAL_SHA256
- pnpm persistivo m5-export-preview ROOT REPORT markdown|junit
- pnpm persistivo m5-export-store ROOT REPORT markdown|junit APPROVAL_SHA256
- pnpm persistivo m5-export-remove-preview ROOT RUNID markdown|junit
- pnpm persistivo m5-export-remove ROOT RUNID markdown|junit APPROVAL_SHA256

Los nombres de archivos se resuelven dentro del proyecto. JSON/Markdown/JUnit son revisiones no autenticadas; un resultado declarado PASS no equivale a una release aprobada. Las aserciones de probe PostgreSQL codifican un resultado categórico observado (1/0), no una medición inventada de filas. El archivo JSON no sobrescribe evidencia; conserva reportes corruptos y bloquea nuevas escrituras al superar límites o detectar corrupción. No se elimina automáticamente ningún journal, evidencia crítica, archivo ni lock.

## Validación owner del candidato

Los scripts conservan los controles anteriores y agregan regresiones M5. Requieren el SHA publicado de la rama, manifest 0.5.0 y aceptación pending. Ejecutar primero Windows con normalización mecánica; si cambia formato, el script crea y publica un commit exclusivo de estilo. Ejecutar WSL sobre el FINAL_SOURCE_SHA de Windows, únicamente si Windows termina en PASS. Node 22.16.0 y pnpm 10.11.0. No se desactivan gates ni se concede aceptación por preparar el candidato.

Windows (Git Bash en checkout Windows):

```bash
git fetch origin
git checkout feat/m5-evidence-quality-gates-050
git pull --ff-only
bash tools/validation/validate-m5-windows.sh --normalize-format
```

WSL (checkout Linux):

```bash
git fetch origin
git checkout feat/m5-evidence-quality-gates-050
git pull --ff-only
read -r -p "FINAL_SOURCE_SHA de Windows: " SHA_WINDOWS
bash tools/validation/validate-m5-wsl.sh "$SHA_WINDOWS"
```

Si faltan clientes o imágenes oficiales, se pueden autorizar `--install-clients` y `--pull-images` en WSL. La instalación secuencial de clientes MySQL/MariaDB puede reemplazar el cliente de la otra familia. Verificar que HEAD coincide con FINAL_SOURCE_SHA de Windows. Logs completos en $HOME/persistivo-m5-windows-*.log y $HOME/persistivo-m5-wsl-*.log. No abrir PR hasta cierre integral y revisión de logs. Los scripts se ejecutaron íntegramente sobre el SHA registrado; los comandos anteriores se conservan como reproducción histórica del candidato con acceptance pending.
