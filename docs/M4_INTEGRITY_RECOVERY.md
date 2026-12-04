# M4 — Integridad, rollback y restauración (0.4.0)

Estado: calificación local acumulativa PASS del subset soportado, registrada en [CONTINUITY_STATE.md](CONTINUITY_STATE.md). CI del PR y publicación pendientes. No es una certificación de producción. Los cuatro motores conservan perfiles y límites independientes. La ejecución solo opera sobre fixtures propias; no se hacen backups, locks ni DDL sobre bases fuente.

## Contratos incorporados

- Plan relacional v1: checks tipados (conteos, NULL, unicidad/FK compuestas, rangos, required-object, agregados exactos). Agregados con precisión declarada y tratamiento explícito de NULL. Las consultas se generan por allowlist; los valores dinámicos admitidos se ligan mediante parámetros nativos.
- `projection-digest`: selección explícita de columnas y claves, valores tipados y orden canónico independiente del orden de retorno, texto UTF8 binario. Compara el digest esperado; detecta claves duplicadas/nulas o cambios con igual conteo. No garantiza integridad de datos fuera de la proyección.
- `m4`: objeto de política versionado con checkpoints por etapa, checks identificados, idempotencia declarada, gates expand/contract y compensación explícita. Repetir un backfill exige comparar los checkpoints seleccionados, no inferir éxito de un exit code. El journal registra intención y observación; estados desconocidos no se consideran PASS.
- Compensación: referencia exacta de un predecesor parcial, terminado y limpiado, con hashes de fuente, plan, evidencia, schema y datos. La nueva fixture debe reproducir su estado observado; el plan y su journal son independientes. No se reintenta el run anterior ni se inventa SQL inverso.
- Restore relacional: un segundo target propio y vacío, aprobación separada ligada a la identidad y baseline, recibo persistente y comparación posterior de invariantes. PostgreSQL incorpora aprobación separada, recibo durable vinculado y comparación de invariantes.
- PostgreSQL: `persistivo.json` admite `integrity` versionado con checks de etapa `up`, `down` y `forward`; las consultas usan el workspace fijo. Se incorporaron checkpoints intermedios, efectos comprometidos, compensación y gates expand/contract.
- `lock-contention`: dos conexiones propias y timeout limitado, con resultado real del motor y medición UTC/monotónica en el registro. No se proyectan SLA, downtime ni RPO/RTO de producción.
- Evidencia de consumidor opcional: recibo local ligado a hash, veredicto y IDs de consumidores, además de checks propios. No constituye integración certificada con Contractivo.

## Pruebas y herramientas

- `tests/m4-exact-invariants.test.mjs`, `tests/m4-projection.test.mjs`, `tests/m4-sqlite-real.test.mjs`.
- `tools/relational/test-m4-server-real.mjs`, `tools/postgres/test-m4-workspace-real.mjs` y `tools/relational/qualify-m4-docker.mjs`.
- `tools/validation/validate-m4-windows.sh` y `tools/validation/validate-m4-wsl.sh`: runners de calificación con logs privados, preflight de SHA, toolchain y matriz existente más M4. Windows admite normalización de formato exclusivamente por opción explícita; el SHA debe coincidir en ambos entornos.

El owner ejecutó la suite integral y las correcciones selectivas sobre los SHA registrados en CONTINUITY_STATE.md. El CI final sigue siendo obligatorio.

## Calificación local y límites

El candidato RF-24–32 incorpora pruebas negativas de backup corrupto/truncado, destino incorrecto, restauración incompleta y presupuesto de bytes excedido (sin llenar el disco del host). Evidencia durable de transferencia esperada/observada. Fallos por ordinal DML, pérdida de respuesta, timeout, desconexión de cliente servidor, cancelación de contención y salida abrupta. SQLite embebido no tiene desconexión de red; se inyecta pérdida de respuesta local y se prueba contención nativa cancelable. Cleanup interrumpido con recibo privado solo Linux; SQLite usa unidades menores enteras para exactitud monetaria. Contractivo importa reportes externos v1 ligados a dos consumidores, sin ejecutar ni certificar el productor. Checks locales obligatorios. UI localizada con preview, resultados por ID, timing y transferencia.

### Validación owner

Windows Git Bash:

```bash
git fetch origin
git switch feat/m4-integrity-rollback-040
git pull --ff-only origin feat/m4-integrity-rollback-040
bash tools/validation/validate-m4-windows.sh --normalize-format
```

WSL, después de Windows:

```bash
git fetch origin
git switch feat/m4-integrity-rollback-040
git pull --ff-only origin feat/m4-integrity-rollback-040
bash tools/validation/validate-m4-wsl.sh SHA_WINDOWS
```

Reemplazar SHA_WINDOWS por el SOURCE_SHA final de Windows. La opción explícita de normalización puede publicar un commit mecánico de formato. Logs privados en home. La calificación local se realizó de manera acumulativa. El PR definitivo debe superar los gates requeridos sobre su HEAD exacto antes de publicar. No iniciar M5 hasta cerrar M4.
