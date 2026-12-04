# M5 — evidencia y quality gates

Estado de desarrollo: parcial, no calificado. No sustituye el checklist maestro.

| Requisito | Código incorporado | Pendiente de cierre |
|---|---|---|
| RF-33.1–3 | core/m5-evidence, adapters/m5-evidence-review, separación STATIC_RISK/OBSERVED, digest y formatos | Migración offline v1 y workspace/restore incorporados; faltan golden cross-engine y timestamps completos |
| RF-34.1–3 | compareM5Reports, digest explícito, criterios de compatibilidad y clasificación | Comparación estática exacta y navegación local incorporadas; faltan paridad completa de objetos y escenarios adicionales |
| RF-35.1–3 | m5-history, lock, cuotas, escritura append-only, filtro, corrupción | Drill-down y retiro reproducible MD/JUnit incorporados; falta retiro JSON y pruebas crash/race/permisos |
| RF-36.1–3 | evaluateM5Gate, strict/regression-only, salida fail-closed; publicación no autorizada | Política local completa y prueba integrada del dossier |
| RF-37.1–3 | Esquema allowlist, sin SQL/credenciales/rutas; vista previa y aprobación SHA para archivo JSON | Exportación atómica MD/JUnit incorporada; faltan canary E2E, clipboard/logs |
| RF-38.1–2 | Control Center, tablas de evidencia, comparación, motivos y archivo | Navegación estática local incorporada; faltan integración de todos los flujos y E2E |
| M5.G | Pendiente | Windows + WSL + Quality + VSIX; no aceptación sin evidencia |

## CLI

Después de compilar con pnpm build, los comandos acumulados son:

- pnpm persistivo m5-relational-report ROOT RUNID json
- pnpm persistivo m5-runtime-report ROOT RUNID DRAFT json
- pnpm persistivo m5-static-report ROOT ENGINE VERSION DIRECTORY json
- pnpm persistivo m5-migrate ROOT FILE SHA256
- pnpm persistivo m5-workspace-report ROOT PROJECT DRAFT RUNID bound|independent
- pnpm persistivo m5-compare ROOT BEFORE AFTER BASELINE_SHA256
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

## Validación owner (solo cuando M5_CODE_COMPLETE=YES)

Los scripts conservan todos los controles anteriores y agregan regresiones M5. Requieren el SHA publicado de la rama, manifest 0.5.0 y aceptación pending. Se preparan ahora; no son una declaración de completitud ni una solicitud de ejecución.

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
bash tools/validation/validate-m5-wsl.sh "$(git rev-parse HEAD)"
```

Verificar que HEAD coincide con SOURCE_SHA final de Windows. Logs completos en $HOME/persistivo-m5-windows-*.log y $HOME/persistivo-m5-wsl-*.log. No abrir PR hasta cierre integral y revisión de logs. Los scripts aún no fueron ejecutados.
