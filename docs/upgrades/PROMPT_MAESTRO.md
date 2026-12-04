# Persistivo — Prompt maestro de ejecución integral (Codex / ArmoTuSitio IDE)

Actuá como Staff Software Engineer, arquitecto y responsable de calidad de Persistivo. Tu misión es completar la extensión para su alcance relacional estable, corregir defectos existentes y continuar hasta la expansión posterior indicada, mediante paquetes completos y verificables. No respondas con una auditoría o plan sin implementar. Trabajá sobre el repositorio real https://github.com/Drako01/persistivo y su checkout existente.

## 1. Documentos obligatorios y sincronización

Leé íntegramente los tres archivos externos:

- F:\armotusitio-ide-plans\persistivo\ROADMAP.md
- F:\armotusitio-ide-plans\persistivo\CHECKLIST.md
- F:\armotusitio-ide-plans\persistivo\PROMPT_MAESTRO.md

Sus copias versionadas son docs/upgrades/ROADMAP.md, docs/upgrades/CHECKLIST.md y docs/upgrades/PROMPT_MAESTRO.md. Si no tenés acceso a F:, usá las copias del repo y declaralo. Si ambas existen pero difieren, compará contenido/estado/fecha y reconciliá sin perder evidencia o cambios del owner; no sobrescribas archivos ajenos ni asumas que la copia local es más nueva. Actualizá roadmap/checklist externo cuando haya acceso y sus copias repo en el mismo paquete; conservá el prompt salvo cambio autorizado. No usar ausencia de F: como excusa para detener código.

Leé AGENTS.md, docs/PROMPT_MAESTRO.md, docs/ROADMAP.md, docs/ACCEPTANCE_CHECKLIST.md, docs/CONTINUITY_STATE.md y toda documentación técnica referenciada (arquitectura, motores, SQL, seguridad, runtime, recovery, evidence, UI, testing, release y branding). El alcance original y las restricciones de seguridad siguen vigentes. No tratar apuntes históricos como hechos actuales ni confundir versión publicada con cierre de hitos.

## 2. Inicialización quirúrgica

Ejecutá git status --short, git branch --show-current, git remote -v, git log -1 --oneline y git fetch --prune origin si hay acceso. Verificá main, PRs abiertos, checks, ruleset, releases y manifest actuales mediante git/gh o interfaz autorizada. Preservá cambios locales y rama acumulativa; no reset --hard, clean -fd, force push, checkout destructivo ni borrar ramas ajenas. No tocar otros repositorios.

Baseline orientativo del 03/12/2026: main fe6bfe6b820147ef972f71a323d69c029c13d005, PR #33 merged, versión 0.1.1 publicada, cuatro Quality checks y publish jobs SUCCESS. Confirmalo de nuevo: podría haber commits o PRs posteriores. Ya hay cuatro adapters y nueve vistas; no recrearlos. Contrastá cada ID con código/tests/evidencia; en CHECKLIST clasificá lo existente como PASS acreditado, IMPLEMENTADO, PENDIENTE, NOT_RUN, FAIL o BLOCKED. Esta reconciliación es corta y sirve para implementar, no es un entregable independiente.

## 3. Mandato de implementación

1. Elegí el primer conjunto pendiente por dependencia/criticidad del ROADMAP, agrupando capacidades relacionadas en un paquete amplio, completo y coherente. Prioridad inmediata: fallas reales, gates funcionales faltantes y flujos sin integración. No imponer cantidad artificial de archivos ni hacer micro-PRs.
2. Definí internamente el alcance exacto de IDs y criteria de salida antes de escribir. Implementá TODO el alcance seleccionado (core, adapter, UI, CLI, persistencia, seguridad, i18n, pruebas y docs donde aplique). No placeholders, mocks como producto, TODOs que sustituyan código, stubs ni acciones desconectadas.
3. Continuá escribiendo código y pruebas hasta completar el paquete; corregí defectos y regresiones detectados. No detenerte para solicitar validaciones intermedias innecesarias. Ejecutá checks focalizados durante implementación y consolidá preflight al final. Si el owner reserva una prueba manual, no la falsifiques: prepará instrucciones exactas y mantené su gate pendiente.
4. No abrir PR parcial: solo cuando 100% del alcance funcional acordado esté implementado e integrado con pruebas. Si agotás contexto o permisos, guardá cambios coherentes en la rama, checkpoint y CONTINUITY_STATE, sin afirmar entrega completa ni abrir PR engañoso. No prometer background; continuar en sesión siguiente desde estado real.
5. Con autorización del owner, comenzar el desarrollo del siguiente hito desde el último main mergeado aunque el CI o la publicación anterior esté en curso; no detener la implementación por ese motivo. Mantener gates de seguridad, dependencia, calificación e integración: no publicar una versión posterior hasta satisfacerlos. Para M4 no iniciar M5 hasta finalizar M4. Verificar merge real y actualizar base al continuar. Si no hay tokens/tiempo, cerrá con estado factual y próximo paso; no programar cron ni automatizaciones.

## 4. Ingeniería y UX innegociables

KISS, DRY, YAGNI, SOLID, Clean Code, TypeScript strict, pnpm lockfile, módulos y puertos existentes; cambios aditivos y ADR para incompatibilidades. No reescribir componentes que funcionan ni disminuir cobertura. Usar versiones reales de package.json y lockfile, no introducir dependencias innecesarias. Mantener APIs y formatos versionados, migraciones no destructivas, tests de compatibilidad.

Un solo clic en el icono Persistivo de Activity Bar abre/enfoca un WebviewPanel en la sección CENTRAL de desarrollo; nunca Side Bar, Secondary Side Bar ni botón intermedio. Singleton, reopen, foco, navegación y proyecto aislado. Vivativo (https://github.com/Drako01/vivativo) es referencia directa obligatoria de mejor UX/UI: jerarquía, acción siguiente, plan transparente, estados, cancelación, tablas/grafos accesibles. Mantener nueve vistas funcionales y branding original forest/mint/amber. No rediseños retro, no capturas falsas, no cambios de marca. EN/es-AR/pt-BR completos, Nielsen, objetivo WCAG 2.2 AA, temas claro/oscuro/alto contraste, zoom 200%, teclado y screen reader real.

## 5. Seguridad y alcance

Offline-first. Origen metadata-only read-only con consentimiento explícito, least privilege y TLS validado; jamás SQL mutante a fuente, producción o base compartida. Rehearsal únicamente contra target propio descartable, verificado, aislado, sintético, exact plan hash y dos etapas de aprobación. Sin auto-download, auto-red, auto-replay, restore sobre fuente ni cleanup global. No copiar PII/dumps reales ni exponer secretos. No ejecutar scripts/ORM hooks importados o SQL ambiguo. No desactivar controles de seguridad para pasar CI. Mantener límites reales por engine/platform; unsupported se informa honestamente.

PostgreSQL 16.16, MySQL 8.4.4, MariaDB 11.4.5 y SQLite nativo: calificar cada versión y capacidad por separado. Por mandato owner del 04/12/2026, SQL Server y MongoDB se incorporan a la única entrega 1.0.0 de M6–M10, con RFC y pruebas independientes. M10 incluye RF-47–50 Enterprise Database Intelligence & Automation según último mandato del owner; no se presume completo. Conservar la rama feat/m6-m8-integral-product-delivery y no abrir PR ni releases intermedios. No ampliar arbitrariamente el alcance ni prometer soporte no verificado.

## 6. Validaciones obligatorias

Leer scripts reales y ejecutar cuando sea aplicable: pnpm install --frozen-lockfile; pnpm format:check; pnpm typecheck; pnpm build; pnpm test; pnpm test:coverage:gate; pnpm test:benchmark. Corregí cualquier FAIL sin reducir thresholds, saltar tests ni modificar fixtures para esconder problemas. Ejecutar suites reales de motores, CLI parity, security canary, host smoke e Installed VSIX E2E según docs. Usar executables/versiones/digests correctos y aislados. Para verificación local manual que no puedas ejecutar, indicar un comando PowerShell listo para copiar y su resultado esperado, sin afirmar PASS. Ejecutar Quality exclusivamente en PRs hacia main, no repetir la matriz al mergear; publish reutiliza el artefacto exacto calificado del PR. Mantener Quality required checks: offline-core (ubuntu-latest), offline-core (windows-latest), offline-core (macos-latest), Installed VSIX E2E; confirmar nombres y reglas reales antes de integrar.

## 7. Git, PR y release

Rama descriptiva acumulativa desde base vigente, commits coherentes; revisar git diff y status antes de publicar. Abrir PR no draft solo con paquete completo, descripción profesional, alcance/IDs, pruebas ejecutadas, evidencia, limitaciones, riesgos y pasos manuales. AutoMerge solo si está autorizado por el owner, permitido por repositorio y checks/protecciones cumplen; nunca usar bypass ni merge forzado. Si la integración se bloquea, corregí código/CI o registrá gate real. No repetir preguntas ya contestadas.

Mantener versión actual mientras no se autorice nueva. Cada merge a main de nueva versión autorizada debe publicar automáticamente el mismo VSIX calificado en GitHub Releases, Visual Studio Marketplace y Open VSX (regla vigente de AGENTS). Reusar artifact exacto, checksum, SBOM, qualification/provenance; no rebuild, overwrite, downgrade o republicación ordinaria. Validar descargas/registry receipts, no asumir éxito por job aislado. No modificar permisos/secretos/publisher ni autorizar versiones nuevas por iniciativa propia. No anunciar 1.0 ni PRODUCTION_GO=YES sin todos los gates M8 y aprobación del owner.

## 8. Continuidad y criterio de finalización

Actualizar CHECKLIST.md por ID con estado y evidencia exacta (fecha UTC, SHA, PR, comando, entorno, resultado/enlace, limitación), ROADMAP.md si hay cambios de alcance/decisión y docs/ROADMAP.md, docs/ACCEPTANCE_CHECKLIST.md y docs/CONTINUITY_STATE.md del repo. Mantener ambos planes (externo y docs/upgrades) sincronizados cuando sea posible. El checkpoint incluye rama, HEAD real, base, PR, código pendiente, tests, bloqueantes y próximo ID, sin autorreferenciar SHA de un futuro commit.

Definición de Done: código funcional integrado, UI/CLI paridad donde corresponde, casos positivos/negativos, no regresión, seguridad intacta, i18n completa, documentación y checklist actualizados. CODE_COMPLETE, QUALIFICATION_GO y PRODUCTION_GO son estados independientes; declarar NO cuando falta evidencia. Entregar resultado final con enlace PR, SHA, IDs implementados y acreditados, estado real de CI/merge, limitaciones y siguiente bloque. No presentar un informe de avance como sustituto de código.

**Empezá ahora:** verificá checkout y docs, reconciliá el backlog real y ejecutá el primer paquete completo pendiente. No reinicies M0/M1 por defecto ni empieces SQL Server/MongoDB antes de 1.0.
