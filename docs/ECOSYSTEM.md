# Ecosistema ArmoTuSitio

Independencia por defecto, adapters opt-in y versiones verificadas. No afirmar integración live sin pruebas.

| Producto                                              | Límite e intercambio propuesto                                                                                                                                          |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Vivativo](https://github.com/Drako01/vivativo)       | Gestiona servicios y desarrollo Android; Persistivo nunca modifica sus recursos, puede recibir metadata de entorno sin permiso de escritura. Referencia UX obligatoria. |
| [Noditrivo](https://github.com/Drako01/noditrivo)     | Impacto estático general; intercambiar finding SQL e identificación de cambios, no confundir con rehearsal.                                                             |
| [Contractivo](https://github.com/Drako01/contractivo) | Contratos API/negocio; importar evidencia de consumidores para expand/contract, sin duplicar test HTTP.                                                                 |
| [Probato PR](https://github.com/Drako01/probato-pr)   | Review de código; exportar gate funcional de migraciones con exact source SHA.                                                                                          |
| [Orquestivo](https://github.com/Drako01/orquestivo)   | Pipeline y CI; proveer CLI gate y artifact evidence.                                                                                                                    |
| [Vinculivo](https://github.com/Drako01/vinculivo)     | Decisiones y contexto; adaptar a vinculivo-evidence-v1 tras verificar schema real.                                                                                      |
| [Indizivo](https://github.com/Drako01/indizivo)       | Diagnóstico local; readiness externo no autoriza rehearsal.                                                                                                             |
| [Saturivo](https://github.com/Drako01/saturivo)       | Carga/concurrencia; timings de fixture no son benchmarks de producción.                                                                                                 |
| [Vestigivo](https://github.com/Drako01/vestigivo)     | RCA; transferir evidencia de incidente redactada, sin causalidad automática.                                                                                            |

Envelope versionado: producer/version, artifact kind, digest, scope, createdAt, limitations, findings/assertions redacted. Imported = external/unverified, validación de schema no prueba veracidad. Primero archivos explícitos, luego API opcional si hay necesidad. Sin IPC o instalación obligatoria; no compartir secretos, raw rows, dumps ni conexión a DB de otro producto.

See [PRODUCT_QUALIFICATION](PRODUCT_QUALIFICATION.md) for the per-statement private-cluster candidate, native review, redacted evidence removal, combined interactive Docker qualification and exact installed VSIX/Extension Host checks. Candidate execution remains subject to the documented gates; no publication or production authority.
