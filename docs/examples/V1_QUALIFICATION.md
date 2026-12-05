# Calificación acumulativa 1.0.0 — después del cierre de código

Los runners de esta rama no certifican su propio resultado. La aceptación y publicación quedan pendientes hasta las verificaciones exactas del owner y CI.

- Scripts Windows/WSL en `tools/validation/` conservan los gates históricos y agregan M9. Los fixtures reales requieren clientes e imágenes confiables, versiones y digests exactos; SQL Server Developer exige aceptación explícita de licencia.
- `validate-v1-contracts.sh TRUSTED_CHECKOUTS_DIR TRUSTED_PYTHON`: requiere los siete repositorios de consumidores y del IDE en subdirectorios con sus nombres exactos, SHAs fijados en los runners y dependencias de build existentes. No clona ni instala otros repositorios, no ejecuta proveedores IA.
- Para sumar la actualización real a la calificación VSIX, definir `PERSISTIVO_PRIOR_VSIX` con el archivo publicado 0.5.0 y `PERSISTIVO_PRIOR_SHA256` con su SHA-256 verificado por el operador. Ambos son obligatorios si se pide el escenario de upgrade. Sin ellos, el recibo refleja NOT_RUN, no PASS. El escenario usa un perfil distinto al de instalación limpia y no modifica datos del usuario.
- La calificación instalada verifica contratos offline y SQLite sintético; no sustituye las matrices reales Docker/TLS, las verificaciones físicas de UI/UX ni la revisión humana. No autoriza publicar automáticamente.
