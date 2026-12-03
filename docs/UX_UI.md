# UX/UI — Control Center

## Requisito obligatorio

**Un único clic sobre el icono Persistivo en la Activity Bar debe abrir o enfocar directamente el Control Center en la sección central de desarrollo de VS Code.** No Side Bar, Secondary Side Bar, TreeView ni WebviewView como dashboard. No botón intermedio. Command Palette alternativa equivalente. Usar vscode.window.createWebviewPanel/reveal, instancia única por ventana, conservar proyecto/tab/filtros y recrear al cerrar. No abrir por mera activación.

En M1 probar el mecanismo público de Activity Bar (contenedor y visibilidad de una vista lanzadora mínima si no existe comando directo); sin APIs privadas. Validar un clic en Extension Host real, repetición desde otra vista, focus, close/reopen y no dashboard lateral. Si existe limitación de API, documentarla y resolver antes de cerrar requisito; no sustituir el panel central por uno lateral.

## Referencia obligatoria: Vivativo

Revisar [Vivativo](https://github.com/Drako01/vivativo), README y capturas reales antes de cada pantalla. Adoptar su calidad visual, panel central, acción siguiente contextual, agrupación por intención, estados accionables, revisión de plan transparente y cancelación visible. Persistivo mantiene identidad propia, no copia Android ni branding. Igualar o superar su nivel mediante revisión comparativa y aceptación humana; no basta un dashboard genérico.

![Concepto central, datos sintéticos](../branding/assets/control-center-concept.svg)

## Navegación interna

| Vista        | Contenido                                                             | Acción principal          |
| ------------ | --------------------------------------------------------------------- | ------------------------- |
| Overview     | Estado, engine, proyecto, riesgo estático, evidencia y próxima acción | Analyze migrations        |
| Migrations   | Orden, archivos, ledger, diff, findings y fuente                      | Inspect change            |
| Schema       | Snapshots, objetos, drift y grafo accesible                           | Compare snapshots         |
| Environments | Source read-only, sandbox, versions, capabilities, límites            | Review environment        |
| Rehearsal    | Plan de provisioning, target identity, statements, progreso y journal | Review / approve / cancel |
| Integrity    | Fixture, invariantes, antes/después, resultados y límites             | Review assertions         |
| Recovery     | Down, compensating, restore, estado y residuos                        | Review recovery plan      |
| Evidence     | Baselines, filters, reports, gate, cleanup                            | Compare/export            |
| Settings     | Trust, retención, idiomas y preferencias                              | Save                      |

Header persistente: proyecto, entorno con etiqueta read-only/owned disposable, motor, estado textual y una acción contextual. Durante run Cancel visible, sin ocultar cleanup. Cambiar proyecto/destino invalida plan. No verde global si un check obligatorio está unknown. Graph tiene alternativa tabular y source navigation. No presentar riesgo estático como falla ejecutada.

## Flujos

Primera sesión: seleccionar proyecto → analizar offline → elegir fixture/engine → revisar provisioning → validar target → aprobar plan → ejecutar → integridad → recuperación opcional → reporte/cleanup. Fallos de parser muestran scope parcial y source; fallo de provisioning no activa runner; cancelación muestra estado y residuos. Exportación muestra preview redacted. Empty/loading/error/partial/blocked/cancelled/success con acción siguiente clara. Sin popups repetidos, acción destructiva separada y confirmada.

## Calidad y accesibilidad

Nielsen: visibilidad mediante progreso real, lenguaje del dominio, control y cancelación, consistencia con VS Code, prevención de errores mediante plan, reconocimiento con aliases, atajos, minimalismo, recuperación accionable y ayuda contextual. Objetivo WCAG 2.2 AA: labels, headings, landmarks, keyboard, focus restore/trap, aria-live moderado, semántica tablas, texto+icono para status, contraste medido, zoom 200%, ancho 320px sin overflow salvo tabla explícita, reduced motion y temas claro/oscuro/alto contraste. UI funcional usa tokens --vscode-\*; marca no sustituye estados.

EN, es-AR, pt-BR desde M1; catálogo único, no strings sueltos; plurales/formatos locales, IDs/SQL no traducidos, tests de keys y textos largos. Floating/popup solo si API oficial y pruebas lo permiten; no prometerlo.

Gate premium: capturas reales en Extension Host con fixture sintética, comparar con Vivativo jerarquía, spacing, densidad, foco, estados, acciones y ausencia de clipping; aprobar diseño humano. El concepto SVG no cuenta como captura real. No alterar identidad sin aprobación.

## M1 implementation candidate

Build with `pnpm install --frozen-lockfile && pnpm build`; open the repository as an extension development workspace (F5 with the supplied launch configuration). Central WebviewPanel uses the same public TreeView visibility launcher mechanism as Vivativo, without sidebar dashboard. Trust checks precede filesystem analysis; explicit local project and migration directory selection; no database connection. Unit/contract tests are not real Extension Host evidence. Single click from another view, close/reopen, focus, all locales and comparative visual review remain manual/E2E gates.

## Central offline operations

See [CENTRAL_OFFLINE_WORKFLOWS](CENTRAL_OFFLINE_WORKFLOWS.md). Actions remain in the central editor, with host-mediated prompts, bounded localized results, and explicit untitled evidence preview. No sidebar dashboard or automatic save. Real host UX remains NOT RUN.

An explicit local real Extension Host smoke harness is available after build: `node tools/vscode/run-host-smoke.mjs ABSOLUTE_CODE_EXECUTABLE`. It uses a separate temporary VS Code profile and tests activation, command, central editor tab, singleton and close/reopen through public APIs. NOT RUN here; Activity Bar click, trust dialogs, keyboard, theme, visual benchmark and packaging remain separately pending. No VS Code download or publication.

The central workbench groups actions under migrations/ordering, schema/drift, rehearsal/recovery and evidence/history. The primary Analyze button stays separate. Three locales, same allowlisted bridge; real host and visual benchmark remain NOT RUN.

See [PRODUCT_QUALIFICATION](PRODUCT_QUALIFICATION.md) for the per-statement private-cluster candidate, native review, redacted evidence removal, combined interactive Docker qualification and exact installed VSIX/Extension Host checks. Candidate execution remains subject to the documented gates; no publication or production authority.

See [RELEASE_DOSSIER](RELEASE_DOSSIER.md) for exact source revalidation, strict risk waivers, parent-bound statement Docker candidate, native revision projections, qualification history, fail-closed release dossier, measured offline performance/core coverage and unsigned build-to-VSIX inventory. Actual Docker and release acceptance remain independently gated.
