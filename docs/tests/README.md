# Persistivo — Manual de pruebas locales

Procedimientos reutilizables para validar el mismo código en Windows y Linux sin compartir dependencias ni consumir GitHub Actions.

| Guía                         | Entorno                      | Alcance                                                                                                                                                                                                         |
| ---------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [WINDOWS.md](WINDOWS.md)     | Windows / UCRT64             | Toolchain, formato, TypeScript, build, tests, coverage, benchmark, SQLite real, VSIX instalado en dos hosts e integridad, commit/push opcional.                                                                 |
| [LINUX-WSL.md](LINUX-WSL.md) | Ubuntu 24.04 / 26.04 / WSL 2 | Diagnóstico, Docker Desktop con CLI protegido, NVM, instalación, checkout exacto, calidad, PostgreSQL 16.x, MySQL 8.4.4, MariaDB 11.4.5, SQLite, preflight y reintento selectivo, VSIX Linux E2E independiente. |

## Orden recomendado

1. Ejecutar Windows, revisar el diff de formato si existe y publicar únicamente correcciones aprobadas.
2. Seleccionar el mismo SHA exacto en el checkout independiente Linux.
3. Ejecutar calidad y matriz de motores; luego el gate VSIX Linux si corresponde.
4. Conservar logs, SHA, versiones reales, digests de imágenes, artefactos y resultado por gate.

Las versiones de referencia de estas guías son Node 22.16.0, pnpm 10.11.0 y VS Code 1.147.0/1.149.0. Para futuras versiones comprobar [package.json](../../package.json) y [Quality](../../.github/workflows/quality.yml) antes de ejecutarlas.

## Reutilización en cada versión

La preparación de Windows y WSL es por entorno, no por versión. No reinstalar herramientas que ya satisfagan los requisitos. Seleccionar el SHA exacto después de actualizar; si falla un motor, usar el preflight y reintento de la sección 7 de [Linux / WSL](LINUX-WSL.md) para diagnosticar sin repetir de inmediato toda la suite. Antes de release, calificar íntegramente el SHA definitivo. Renovar la copia protegida del CLI únicamente si se actualiza Docker Desktop o cambia la instalación confiable.

## Registro de evidencia por SHA

Copiar este modelo al registro de desarrollo correspondiente. No commitear secretos, logs sin revisar ni artefactos generados.

| Gate                                   | Estado (PASS/FAIL/BLOCKED/NOT_RUN) | Evidencia                       |
| -------------------------------------- | ---------------------------------- | ------------------------------- |
| Windows quality, coverage, benchmark   | NOT_RUN                            | SHA + log                       |
| Windows SQLite 3.49.1                  | NOT_RUN                            | Versión + log                   |
| Windows Installed VSIX E2E / integrity | NOT_RUN                            | qualification.json + SHA256SUMS |
| Linux quality, coverage, benchmark     | NOT_RUN                            | SHA + log                       |
| Linux SQLite                           | NOT_RUN                            | Versión + log                   |
| PostgreSQL nativo                      | NOT_RUN                            | Versión exacta + log            |
| MySQL rehearsal / read-only TLS        | NOT_RUN                            | Versión + digest + log          |
| MariaDB rehearsal / read-only TLS      | NOT_RUN                            | Versión + digest + log          |
| Linux Installed VSIX E2E / integrity   | NOT_RUN                            | qualification.json + SHA256SUMS |
| macOS quality                          | NOT_RUN                            | CI del SHA                      |
| GitHub Actions / release qualification | NOT_RUN                            | Checks y evidencia del SHA      |

SOURCE_SHA: pendiente de completar.

PASS significa que el comando terminó correctamente y su evidencia pertenece al SHA indicado. Estas guías no acreditan pruebas por sí mismas. Una validación WSL no equivale a CI remoto ni a macOS; no implica cierre funcional M2 ni autoriza publicar. Consultar [Acceptance Checklist](../ACCEPTANCE_CHECKLIST.md), [Roadmap](../ROADMAP.md) y [Continuity State](../CONTINUITY_STATE.md).
