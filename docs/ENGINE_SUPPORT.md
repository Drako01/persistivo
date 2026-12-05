# Motor de bases de datos — alcance por capacidad

El soporte es específico de cada capacidad y versión. Consultar [la matriz de implementación y acreditación](MULTI_ENGINE_QUALIFICATION.md). El adapter publica una matriz de capacidades por motor, versión exacta, plataforma y operación. No inferir compatibilidad por similitud de SQL ni ejecutar para detectar dialecto sin permiso.

| Familia    | Prioridad | Fuente                                                           | Rehearsal                                       | Particularidades a validar                                                                                |
| ---------- | --------- | ---------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| PostgreSQL | M1–M5     | SQL + pg_catalog/information_schema de solo lectura              | Container propio con imagen digest              | DDL transaccional con excepciones, search_path, extensions, concurrent index, constraints, advisory locks |
| MySQL      | M6        | SQL + information_schema                                         | Container propio                                | DDL implicit commit, engine storage, SQL mode, charset/collation, online DDL y versión                    |
| MariaDB    | M6        | Adapter propio, reutilizar tipos comunes                         | Container propio                                | No asumir paridad con MySQL, diferencias DDL, versiones, collations                                       |
| SQLite     | M6        | Archivo local opt-in en modo read-only; PRAGMA catalog allowlist | Copia sintética propia en directorio controlado | WAL y snapshots consistentes, foreign_keys, ALTER TABLE, locking, version                                 |
| SQL Server | M9        | RFC independiente                                                | No habilitar antes de gates                     | Batch separators, schemas, T-SQL y permisos                                                               |
| MongoDB    | M9        | RFC independiente                                                | No habilitar antes de gates                     | Validators, índices y evoluciones documentales; no simular SQL                                            |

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

## Implemented version-bound qualification

[Quality 46794700686](https://github.com/Drako01/persistivo/actions/runs/46794700686), exact code SHA `16403671f69c4f9c096d01e8e9c94f8045b27d75`: SUCCESS on Ubuntu, macOS, Windows. Ubuntu 776 passed, 0 failed, 0 skipped; Core lines 97.65%, branches 90.03%, functions 97.39%. Frozen install, typecheck, build, tests, coverage gate, benchmark and real PostgreSQL/MySQL/MariaDB harnesses passed. Native SQLite tests ran in the matrix. Real MySQL 8.4.4 and MariaDB 11.4.5 TLS metadata-only tests passed with pinned IP/CA/client, least privilege and denial checks. [Quality 46794300093](https://github.com/Drako01/persistivo/actions/runs/46794300093) also succeeded with real server disconnection, no replay and owned cleanup.

Code checkpoint `6ce9c220d3c9b9cab593516fbe8412a62f981aed`: [Quality 46795096928](https://github.com/Drako01/persistivo/actions/runs/46795096928). This is the final expanded code qualification (including native lock contention and localized failure taxonomy). Consult the actual run conclusion; do not infer PASS from its existence. The documentation-only successor must also satisfy the required matrix before integration.

Owner-only gates remain NOT RUN: actual owner-host Docker configuration, actual VS Code Extension Host interaction and installed VSIX. No production readiness or release certification follows from CI; PRODUCTION_GO=NO.


## M9 independent candidate RFCs

- [SQL Server 16.0 (Developer, nonproduction)](M9_SQLSERVER_RFC.md)
- [MongoDB 8.0 standalone and single-node replica](M9_MONGODB_RFC.md)

Implementation candidates only. Qualification remains independent by capability, exact version, topology and platform. No production mutation or remote Docker authority.
