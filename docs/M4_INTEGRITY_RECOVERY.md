# M4 — Integridad, rollback y restauración (0.4.0)

Estado: candidato en desarrollo. No es un release ni una certificación de producción. Los cuatro motores conservan perfiles y límites independientes. La ejecución solo opera sobre fixtures propias; no se hacen backups, locks ni DDL sobre bases fuente.

## Contratos incorporados

- Plan relacional v1: checks tipados (conteos, NULL, unicidad/FK compuestas, rangos, required-object, agregados exactos). Agregados con precisión declarada y tratamiento explícito de NULL. Las consultas se generan por allowlist; los valores dinámicos admitidos se ligan mediante parámetros nativos.
- `projection-digest`: selección explícita de columnas y claves, valores tipados y orden canónico independiente del orden de retorno, texto UTF8 binario. Compara el digest esperado; detecta claves duplicadas/nulas o cambios con igual conteo. No garantiza integridad de datos fuera de la proyección.
- `m4`: objeto de política versionado con checkpoints por etapa, checks identificados, idempotencia declarada, gates expand/contract y compensación explícita. Repetir un backfill exige comparar los checkpoints seleccionados, no inferir éxito de un exit code. El journal registra intención y observación; estados desconocidos no se consideran PASS.
- Compensación: referencia exacta de un predecesor parcial, terminado y limpiado, con hashes de fuente, plan, evidencia, schema y datos. La nueva fixture debe reproducir su estado observado; el plan y su journal son independientes. No se reintenta el run anterior ni se inventa SQL inverso.
- Restore relacional: un segundo target propio y vacío, aprobación separada ligada a la identidad y baseline, recibo persistente y comparación posterior de invariantes. PostgreSQL tiene aprobación separada y comparación de invariantes en el camino independiente; falta la paridad del recibo durable.
- PostgreSQL: `persistivo.json` admite `integrity` versionado con checks de etapa `up`, `down` y `forward`; las consultas usan el workspace fijo. Los checks intermedios todavía requieren integración.
- `lock-contention`: dos conexiones propias y timeout limitado, con resultado real del motor y medición UTC/monotónica en el registro. No se proyectan SLA, downtime ni RPO/RTO de producción.
- Evidencia de consumidor opcional: recibo local ligado a hash, veredicto y IDs de consumidores, además de checks propios. No constituye integración certificada con Contractivo.

## Pruebas y herramientas

- `tests/m4-exact-invariants.test.mjs`, `tests/m4-projection.test.mjs`, `tests/m4-sqlite-real.test.mjs`.
- `tools/relational/test-m4-server-real.mjs`, `tools/postgres/test-m4-workspace-real.mjs` y `tools/relational/qualify-m4-docker.mjs`.
- `tools/validation/validate-m4-windows.sh` y `tools/validation/validate-m4-wsl.sh`: runners de calificación con logs privados, preflight de SHA, toolchain y matriz existente más M4. Windows admite normalización de formato exclusivamente por opción explícita; el SHA debe coincidir en ambos entornos.

La suite no se ejecutó en esta sesión. Los scripts no deben utilizarse como aceptación anticipada del hito.

## Cierre de implementación aún pendiente

Paridad PostgreSQL de checkpoints intermedios, compensación y expand/contract; recibo independiente PG durable; escenarios negativos completos de restore e inyección de fallos por motor; interoperabilidad verificable con Contractivo y revisión de paridad UI/CLI. Los criterios originales del [checklist](upgrades/CHECKLIST.md) se mantienen abiertos hasta acreditar su aceptación. No se abre PR ni se comienza M5.
