# Persistivo

**Cambiá el esquema. Preservá los datos.**

Inspeccioná migraciones, ensayá cambios en bases descartables propias y revisá evidencia desde un
Control Center central en VS Code. PostgreSQL, MySQL, MariaDB y SQLite tienen capacidades independientes.

[English](https://github.com/Drako01/persistivo/blob/main/README.md) · [Português](https://github.com/Drako01/persistivo/blob/main/docs/README_PT.md)

![Análisis real con datos sintéticos](https://raw.githubusercontent.com/Drako01/persistivo/5cbeff068ea596a799399b6149a9dcb894e8bd83/assets/screenshots/migrations-es.jpg)

## Persistivo 1.0

La versión 1.0 incorpora ensayos sintéticos SQL Server Developer 2022 y MongoDB 8.0 standalone y replica set de un nodo, revisión de journal, limpieza y restauración nativa independiente, además de captura metadata-only de fuentes TLS para SQL Server 2025 (TDS 8.0 estricto) y MongoDB 8.0. El release 1.0.0 pasó la calificación completa en Windows y WSL, con matrices reales de motores en Docker, antes de publicarse. La versión 1.0.1 refuerza la verificación de distribución y los runners de calificación local; el comportamiento de la extensión no cambia.

## Agentes de IA (MCP)

La versión 1.1 trae un servidor MCP, así los agentes de IA como Lola en ArmotuSitio IDE usan Persistivo sin configurar nada. El IDE lo encuentra dentro de la extensión instalada y le pasa el proyecto abierto. Otros clientes MCP pueden iniciarlo con `node <carpeta de la extensión>/dist/mcp.mjs mcp` y el proyecto en `ARMOTUSITIO_PROJECT_ROOT`.

| Herramienta | Qué hace |
| --- | --- |
| `persistivo_analyze_migrations` | Analiza las migraciones `.sql` de una carpeta de primer nivel (por ejemplo `migrations`) para PostgreSQL, MySQL, MariaDB o SQLite: orden, huecos, sentencias, riesgos por gravedad, controles sugeridos y alternativas más seguras. |
| `persistivo_enterprise_review` | Revisa un portfolio declarado contra una política de la organización, los dos archivos JSON del proyecto. |
| `persistivo_enterprise_gate` | Evalúa la política de la organización y dice si bloquea. |

Las tres herramientas solo leen: nunca se conectan a una base, no ejecutan migraciones ni escriben archivos, y nunca devuelven texto SQL ni literales. El comando anterior `mcp-stdio ROOT` sigue funcionando para los clientes configurados a mano.

## Evidencia y quality gates — M5 (candidato 0.5.0)

La rama acumulativa incorpora evidencia redactada y sellada, comparación contra baseline explícito, archivos acotados y gates fail-closed. La evidencia local o importada no autoriza publicación. El candidato 0.5.0 incorpora cancelación nativa explícita, selección de baseline histórico por SHA-256 y diagnósticos redactados. Calificación local Windows y WSL aprobada; la publicación oficial requiere CI del HEAD exacto y verificación del artefacto. Incluye timestamps de journals, comparación de catálogos, políticas locales por alcance, historial y exportaciones con consentimiento. Ver [trazabilidad M5](https://github.com/Drako01/persistivo/blob/main/docs/M5_EVIDENCE_QUALITY.md).

## Integridad y recuperación — M4 (0.4.0)

La versión 0.4.0 incorpora invariantes tipadas, digest de valores seleccionados, checkpoints, restauración con aprobación independiente y pruebas de contención acotadas en fixtures propias. Calificación local acumulativa PASS del subset soportado de los cuatro motores; publicación condicionada al CI final. Ver [integridad y recuperación M4](https://github.com/Drako01/persistivo/blob/main/docs/M4_INTEGRITY_RECOVERY.md).


## Primeros pasos

1. Instalá el `.vsix` desde **Extensiones → … → Instalar desde VSIX**.
2. Abrí un proyecto local confiable en **VS Code 1.147.0 o posterior**.
3. Hacé clic en Persistivo en Activity Bar: el panel se abre en el editor central.
4. Elegí **Configurar un proyecto**, revisá la configuración y seleccioná el directorio SQL.
5. Analizá offline; revisá la fixture y las dos aprobaciones antes de ejecutar un ensayo.

Elegí inglés, español argentino o portugués brasileño en **Configuración → Idioma**.

## Inspección, ensayo y evidencia

Revisá orden, hashes, riesgos, dependencias, diferencias de esquema y registros de migraciones.
Abrí cada hallazgo en su fuente verificada. Un riesgo estático no equivale a una operación ejecutada.

Los ensayos verifican sus recursos propios antes de escribir. Down/forward, invariantes sintéticos y
backup/restore independiente producen observaciones separadas. La cancelación conserva el estado parcial.
Consultá journals e historial, compará ejecuciones compatibles y previsualizá JSON, Markdown o JUnit
redactados. La evidencia local no autoriza por sí sola un despliegue productivo.

![Ensayo real con backup y limpieza verificados](https://raw.githubusercontent.com/Drako01/persistivo/5cbeff068ea596a799399b6149a9dcb894e8bd83/assets/screenshots/rehearsal-en.jpg)

Las capturas muestran la versión instalada anterior en VS Code 1.149.0 trabajando con datos sintéticos.
El análisis local admite Windows, macOS y Linux. Los ensayos de servidor requieren Linux Docker confiable
con imágenes locales fijadas por digest; SQLite verifica su versión nativa exacta.
Los workspaces remotos, SQL Server y MongoDB no están acreditados en esta versión.

Sin telemetría ni conexión implícita. Fuentes de solo metadatos con aprobación y TLS en servidores.
Credenciales en SecretStorage, sin enviarlas al panel. Nunca se ejecutan migraciones sobre producción
ni se borran recursos ajenos. Consultá la [matriz de capacidades](https://github.com/Drako01/persistivo/blob/main/docs/MULTI_ENGINE_QUALIFICATION.md),
la [validación](https://github.com/Drako01/persistivo/blob/main/docs/PRODUCTION_VALIDATION.md) y el [modelo de seguridad](https://github.com/Drako01/persistivo/blob/main/docs/SECURITY_PRIVACY.md).

## Inteligencia estática — M2 (0.2.0)

Revisión integrada de riesgos versionados, precondiciones y alternativas manuales,
historiales de migraciones, drift de esquema y grafos de dependencias anteriores y actuales.
Incluye PostgreSQL, MySQL, MariaDB y SQLite, con proyecciones nativas de Flyway, Liquibase,
Prisma, TypeORM, Alembic, Goose y golang-migrate. Las diferencias de tipos, defaults,
restricciones e índices conservan la incertidumbre de metadatos parciales.

Configurá un `persistivo-engine.json` v2 con `mode: "offline"` y una sección
`evidence` con los archivos JSON locales `ledger`, `before` y `after`. Elegí
**Analizar proyecto seleccionado sin conexión**. Revisá los filtros de riesgos y drift,
grafos, historial y navegación a fuentes verificadas; exportá evidencia redactada.
El campo opcional `policy` selecciona una política JSON acotada al mismo scope en CLI y Control Center.
Las configuraciones v1 siguen siendo compatibles.

```bash
pnpm persistivo engine-static-gate . persistivo-engine.json
pnpm persistivo engine-framework-gate . manifest.json
```

Los gates integrados devuelven 1 ante riesgo bloqueante, 3 ante evidencia no concluyente,
4 ante entradas bloqueadas y 2 ante argumentos inválidos. Las políticas strict y
regression-only admiten excepciones acotadas al scope, hash, versión y expiración.
Ningún resultado estático autoriza ejecutar SQL ni acredita una base productiva.
Consultá los [contratos M2](https://github.com/Drako01/persistivo/blob/main/docs/M2_STATIC_INTELLIGENCE.md).

## Licencia

[MIT](https://github.com/Drako01/persistivo/blob/main/LICENSE). Desarrollado por **Alejandro Daniel Di Stefano** ·
[ArmotuSitio](https://armotusitio.com.ar).


### Ensayo aislado de migraciones — M3 (0.3.0)

El candidato 0.3.0 incorpora autoridad separada de fuente de solo lectura y ejecución descartable, aprobaciones en dos fases, ensayos sintéticos para cuatro motores, snapshots acotados y drift, evidencia durable ante interrupciones y limpieza con consentimiento nuevo. PostgreSQL usa un workspace propio restringido; MySQL, MariaDB y SQLite ejecutan planes relacionales tipados. Sin replay de SQL productivo ni recuperación automática. La limpieza interrumpida en Windows queda bloqueada sin prueba privada equivalente de propiedad. Calificación local aprobada en Windows y WSL; publicación condicionada al pipeline protegido.

[Contratos y calificación M3](https://github.com/Drako01/persistivo/blob/main/docs/M3_ISOLATED_REHEARSAL.md).
