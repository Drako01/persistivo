# ArmoTuSitio IDE / Harness — integración candidata RF-50

Persistivo expone un único servidor MCP stdio local que revisa metadatos previamente exportados. No permite conexión a bases, mutaciones, ejecución SQL, acceso a archivos fuera del proyecto, credenciales ni publicación.

El comando `mcp-harness-config ROOT` entrega una vista previa para `mcpServers` (Claude), configuración `servers` (VS Code/ArmoTuSitio IDE) y bloque TOML Codex. También proyecta los argumentos exactos del gate determinista de política. Revisar rutas absolutas y el ejecutable antes de agregar la configuración al host. No se modifica automáticamente ninguna configuración existente.

El Harness en `cb07e550e45dbd612697527d7b3a52b052a4defc` impide MCP para los agentes reviewer/security-auditor en modo read-only. Se preserva esa política: no eliminar `--strict-mcp-config` ni habilitar herramientas no autorizadas. El gate determinista puede integrarse mediante el array de argumentos revisado, no mediante interpolación shell. Exit 1 bloquea la política, exit 3 es inconcluso; ninguno acredita release.

Runner de contrato nativo: `node tools/validation/test-harness-contract.mjs TRUSTED_IDE_CHECKOUT TRUSTED_PYTHON`. Invoca el runner Python real, con fixture sintético y sin llamar a Codex/Claude. Comprueba handshake MCP, listado, rechazo de traversal y gate no aprobatorio; el checkout consumidor debe estar limpio y en el SHA indicado. La prueba no equivale a aceptación visual ni integración con un proveedor vivo.

### Arranque desde el editor

Cuando el host es Electron, seleccioná explícitamente un Node.js independiente de confianza (ruta absoluta a node o node.exe, 22.16 o superior); nunca se utiliza el binario de Code/Electron como intérprete. CLI: `mcp-harness-config ROOT [TRUSTED_NODE]`. La vista previa no ejecuta ni acredita la versión del intérprete. El servidor generado incluye el digest de identidad del workspace y rechaza el arranque si fue sustituido desde la revisión. La forma directa `mcp-stdio ROOT` permanece compatible y vincula el workspace al inicio de esa sesión.
