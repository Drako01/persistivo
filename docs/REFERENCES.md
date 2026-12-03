# Referencias técnicas y landscape

Referencias de diseño a comprobar durante cada spike; no constituyen auditoría actual de versiones, licencias ni compatibilidad.

| Tema             | Referencia                                                                     |
| ---------------- | ------------------------------------------------------------------------------ |
| PostgreSQL       | https://www.postgresql.org/docs/                                               |
| MySQL            | https://dev.mysql.com/doc/                                                     |
| MariaDB          | https://mariadb.com/docs/                                                      |
| SQLite           | https://www.sqlite.org/docs.html                                               |
| SQL Server       | https://learn.microsoft.com/sql/                                               |
| MongoDB          | https://www.mongodb.com/docs/                                                  |
| Docker security  | https://docs.docker.com/engine/security/                                       |
| VS Code webviews | https://code.visualstudio.com/api/extension-guides/webview                     |
| Workspace Trust  | https://code.visualstudio.com/api/extension-guides/workspace-trust             |
| WCAG 2.2         | https://www.w3.org/TR/WCAG22/                                                  |
| Publishing       | https://code.visualstudio.com/api/working-with-extensions/publishing-extension |
| SBOM             | https://cyclonedx.org/                                                         |

## Landscape inicial

- [Atlas](https://atlasgo.io/): evaluar lint, schema diff y migration testing como posible adaptador.
- [Flyway](https://documentation.red-gate.com/flyway): fuentes de migraciones y ledger; respetar semántica de versiones.
- [Liquibase](https://www.liquibase.com/): changelog y checks; no ejecutar imports arbitrarios.
- [Prisma Migrate](https://www.prisma.io/docs/orm/prisma-migrate): SQL generado y metadata; no ejecutar ORM hooks.
- [Sqitch](https://sqitch.org/): deploy/revert/verify; evaluar contrato de integración.
- [pgTAP](https://pgtap.org/): tests de PostgreSQL; estudiar compatibilidad con invariantes explícitas.

Diferencial propuesto: experiencia central VS Code, offline risk + disposable rehearsal + integrity + recovery + evidence en un solo flujo seguro. No afirmar exclusividad ni sustituir herramientas maduras. Verificar licencias, APIs, versionado y límites antes de integrar.
