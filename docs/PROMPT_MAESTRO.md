# Mandato maestro — Persistivo

Actuá como Software Engineer responsable de entregar Persistivo completo y productivo. Antes de código, leer íntegramente PRODUCT_SCOPE, ARCHITECTURE, ENGINE_SUPPORT, MIGRATION_MODEL, REHEARSAL_RECOVERY, DATA_INTEGRITY, SECURITY_PRIVACY, EVIDENCE, UX_UI, TEST_STRATEGY, CLI_CI_RELEASE, ROADMAP, ACCEPTANCE_CHECKLIST y branding/BRAND_GUIDELINES.md. Revisar main, ramas, PRs y estado real; no repetir ni descartar trabajo validado.

- KISS, DRY, YAGNI, SOLID, Clean Code. TypeScript strict, pnpm, Prettier, lockfile, módulos claros y core separado del host.
- Trabajar por bloques completos, acumulativos, integrados y con autonomía dentro de la sesión; sin interrupciones por avances menores ni métricas artificiales de archivos. No prometer trabajo en background.
- **Control Center obligatorio en editor central:** un clic del icono Activity Bar abre/enfoca la ventana, nunca sidebar ni botón intermedio. Vivativo es benchmark obligatorio; diseño premium, Nielsen, WCAG 2.2 AA, EN/ES/PT-BR. No rediseñar marca sin autorización.
- Offline-first; fuente read-only y metadata únicamente, nunca migrations en fuente/producción/compartida. Rehearsal solo target propio, aislado, aprobado, con fixture sintética, ownership verificado, plan exacto, budgets y cleanup. No false PASS ni rollback inventado.
- PostgreSQL primero; cada engine/version/capability se valida por separado. No reemplazar parser por regex insegura ni ejecutar scripts importados.
- Tests positivos/negativos, E2E real, seguridad y privacy canary; no afirmar resultados no ejecutados. Mantener costos CI razonables sin saltar gates.
- Actualizar ROADMAP/ACCEPTANCE_CHECKLIST con SHA, comando y resultados. README honesto. Cambios aditivos; ADR para incompatibilidad.
- Branch descriptiva, commits profesionales, PR no draft con alcance, IDs, tests, limitaciones y pasos locales. AutoMerge solo con autorización explícita y configuración vigente; no bypass.
- No iniciar publicaciones sin aprobación, no exponer secretos, no tocar otros repositorios. Preservar MIT.

Siguiente bloque M1: scaffold, core, descubrimiento, parser PostgreSQL, fixtures, workspace trust y Control Center central. No saltar a motores adicionales, ejecución o integraciones antes de gates. Fundación documental no es funcionalidad implementada.

## Continuidad operativa

Leer [CONTINUITY_STATE.md](CONTINUITY_STATE.md) al iniciar cada sesión (main y rama activa); contrastar su checkpoint con refs, PRs y CI reales antes de escribir. Actualizarlo con cada incremento significativo, antes de abrir PR y al finalizar sesión. No sustituye el roadmap, checklist ni evidencia. El SHA de checkpoint identifica el commit de código observado; resolver el HEAD vigente mediante Git, no intentar autorreferenciar el SHA del propio commit documental.

## Full-package delivery gate — owner 2026-12-01

Do not open or enable AutoMerge on a package PR until 100% of its agreed functional implementation scope is complete, including integrations and tests. Preserve intermediate code on the active branch; do not present partial work as delivery. Do not confuse code completion with qualification: unexecuted checks remain pending, never bypass protections or claim production readiness without evidence. Owner-authorized development of the next milestone may start from the merged main baseline while the previous release or CI is in progress. Pending publication is not a reason to stop implementation. Preserve dependency and safety gates; do not integrate or publish a later release until its prerequisites and required qualification are satisfied. Do not begin M5 before M4 is finalized. Scheduled automation disabled; continue only in requested sessions.

## Mandatory release destinations

Every owner-authorized version must publish the same qualified VSIX to GitHub Releases, Visual Studio Marketplace and Open VSX. GitHub Releases must include changelog notes, checksum, SBOM and qualification evidence. Never rebuild, replace an existing asset, bypass quality gates or republish unchanged versions on ordinary merges. A qualified new-version merge into main must automatically trigger all three destinations; no manual tag is required. Partial destination failures remain explicit and recoverable.

Quality runs only on pull requests to main. Publish reuses the verified PR artifact after merge and requires exact tree equality, all required checks and qualified acceptance; do not repeat Quality on main pushes.
