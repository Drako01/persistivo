# Motor de bases de datos — alcance por capacidad

El soporte es específico de cada capacidad y versión. Consultar [la matriz de implementación y acreditación](MULTI_ENGINE_QUALIFICATION.md). El adapter publica una matriz de capacidades por motor, versión exacta, plataforma y operación. No inferir compatibilidad por similitud de SQL ni ejecutar para detectar dialecto sin permiso.

| Familia | Prioridad | Fuente | Rehearsal | Particularidades a validar |
| --- | --- | --- | --- | --- |
| PostgreSQL | M1–M5 | SQL + pg_catalog/information_schema de solo lectura | Container propio con imagen digest | DDL transaccional con excepciones, search_path, extensions, concurrent index, constraints, advisory locks |
| MySQL | M6 | SQL + information_schema | Container propio | DDL implicit commit, engine storage, SQL mode, charset/collation, online DDL y versión |
| MariaDB | M6 | Adapter propio, reutilizar tipos comunes | Container propio | No asumir paridad con MySQL, diferencias DDL, versiones, collations |
| SQLite | M6 | Archivo local opt-in en modo read-only; PRAGMA catalog allowlist | Copia sintética propia en directorio controlado | WAL y snapshots consistentes, foreign_keys, ALTER TABLE, locking, version |
| SQL Server | M9 | RFC independiente | No habilitar antes de gates | Batch separators, schemas, T-SQL y permisos |
| MongoDB | M9 | RFC independiente | No habilitar antes de gates | Validators, índices y evoluciones documentales; no simular SQL |

## Contrato de adapter

- describeCapabilities(version) devuelve support/partial/unsupported y rationale.
- parse(source, dialect) conserva offset/línea, comentarios relevantes, batch boundaries y constructs no soportados.
- readCatalog(sourceRef, scope) usa exclusivamente consultas predefinidas y acotadas, no SQL del usuario.
- buildDisposablePlan, verifyTargetIdentity, applyStatement, observeCatalog, evaluateInvariant, backupOwned, restoreOwned, disposeOwned.
- Separar source connector read-only de runner con privilegios de sandbox; no compartir credenciales.
- Verificar engine/version e identidad del target antes de SQL; incompatibilidad invalida el plan.
- Nunca reutilizar un container/archivo preexistente del usuario como destino de escritura.

## Compatibilidad y fixtures

Versiones concretas se seleccionan al implementar usando documentación oficial y versiones mantenidas; fijar imágenes por digest, registrar disponibilidad/licencia y testear cada combinación declarada. Cada adapter tiene casos good/regressed, DDL destructivo, error parcial, cancelación, constraints, diferencias de catálogo y restore. Capability parcial no se presenta como PASS global. La UI muestra matriz y límites; reportes llevan versión exacta. No publicar una lista de versiones soportadas hasta ejecutar la matriz.

## PostgreSQL metadata capture candidate

See [POSTGRES_CATALOG_CAPTURE](POSTGRES_CATALOG_CAPTURE.md). A manually reviewed SQL extractor and strict offline import are available. Import version range 14–18 is a format guard only; no server version or source permission is qualified. The original offline increment is historical; subsequent PostgreSQL runtime and TLS source implementation is recorded in CONTINUITY_STATE and the multi-engine matrix.
