# Persistivo — Inteligencia de migraciones e integridad de datos

![Persistivo](../branding/assets/persistivo-icon-256.png)

**Cambiá el esquema. Preservá los datos.**

Proyecto local-first para VS Code orientado a Backend, Full Stack, DBA y QA. Permite analizar migraciones, comparar esquemas, ensayar en bases descartables propias, comprobar invariantes, rollback y backup/restore, y exportar evidencia. PostgreSQL, MySQL, MariaDB y SQLite tienen perfiles de capacidades independientes y ensayos sintéticos restringidos; SQL Server y MongoDB son expansión prevista.

Estado: candidato de desarrollo, no publicado. Incluye CLI, Control Center central con nueve secciones, configuración guiada, revisión de esquemas, historial y gestión de credenciales mediante SecretStorage. La cualificación final del runtime, UX y VSIX instalado depende de las evidencias documentadas. No ejecutará migraciones en producción ni en bases existentes compartidas; fuente opcional de metadata read-only. Rehearsal sintético no garantiza seguridad productiva.

Un clic en Activity Bar abre el Control Center en la sección central de desarrollo, nunca en la sidebar. Vivativo es referencia obligatoria de UX/UI. [Alcance](PRODUCT_SCOPE.md) · [Roadmap](ROADMAP.md) · [Checklist](ACCEPTANCE_CHECKLIST.md) · [Identidad](../branding/README.md) · [English](../README.md).

Autor: Alejandro Daniel Di Stefano · [ArmoTuSitio.com.ar](https://armotusitio.com.ar) · [MIT](../LICENSE).
