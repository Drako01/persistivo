# Persistivo 0.3.0 — calificación definitiva M3

Rama: `feat/m3-isolated-rehearsal-030`. Validar Windows primero y WSL después, sobre el mismo SHA limpio. Mantener `release/acceptance.json` en pending. No publicar, abrir PR ni fusionar durante la calificación.

## 1. Windows — Bash / UCRT64

```bash
cd /f/persistivo
test -z "$(git status --porcelain)" &&
  git fetch origin &&
  git checkout --detach origin/feat/m3-isolated-rehearsal-030 &&
  bash tools/validation/validate-m3-windows.sh --normalize-format
```

La opción `--normalize-format` permite únicamente la normalización mecánica de Prettier. Si cambia archivos y pasa `format:check`, crea y sube un commit exclusivamente mecánico a la misma rama antes de TypeScript. Así un fallo posterior no deja 56 cambios de formato sin registrar; el SHA resultante es el que se somete a todos los gates, sin otorgar aceptación. Sin esa opción, el script solo verifica el formato y no realiza commits ni push. No se modifican los gates. Si falla con cambios pendientes (por ejemplo, un push rechazado), conservar el log y el working tree: no hacer reset. Para un checkout que conserva modificaciones de una ejecución anterior, guardarlas con `git stash push -u -m 'M3: respaldo previo a revalidación'` antes de sincronizar. No aplicar automáticamente el stash sobre el nuevo candidato.

Copiar el valor final de `SOURCE_SHA` después de `M3_WINDOWS=PASS` para WSL.

## 2. Ubuntu / WSL

Usar el checkout Linux separado, Node 22.16.0, pnpm 10.11.0 y el Docker local protegido ya preparado según [LINUX-WSL.md](LINUX-WSL.md).

```bash
cd "$HOME/persistivo-linux"
test -z "$(git status --porcelain)" &&
  git fetch origin &&
  git checkout --detach origin/feat/m3-isolated-rehearsal-030 &&
  bash tools/validation/validate-m3-wsl.sh SHA_WINDOWS --install-clients --pull-images
```

Sustituir SHA_WINDOWS por el SHA completo de Windows. El runner lo exige y rechaza cualquier discrepancia. Las opciones autorizan explícitamente instalación secuencial de clientes TLS (APT puede sustituir MySQL por MariaDB) y descarga de imágenes oficiales faltantes. Si ambas dependencias ya están preparadas, se pueden omitir. No utilizar un entorno de producción. No se usa Docker remoto ni se ejecuta prune.

## 3. Evidencias

Los scripts guardan stdout y stderr en archivos nuevos con fecha y hora fuera del repo:

- Windows: `$HOME/persistivo-m3-windows-*.log`.
- WSL: `$HOME/persistivo-m3-wsl-*.log`.

Imprimen LOG al inicio y al final, EXIT_CODE, LAST_STAGE y FINAL_SOURCE_SHA aun si una etapa falla. Un fallo se propaga a la consola aunque tee termine correctamente. No se omiten los gates siguientes ni se declara PASS si la ejecución se detiene. Adjuntar ambos logs, incluso si fallan; revisar que no contengan datos sensibles antes de compartirlos.

El runner comprueba Node/pnpm, versión, aceptación pendiente, formato, TypeScript, build, regresiones M3, suite completa, cobertura, benchmark y SQLite real. WSL agrega Docker protegido, la matriz real PostgreSQL/MySQL/MariaDB, fallos de provisioning y recuperación, TLS y VSIX mediante Xvfb. Ambos califican el VSIX instalado en VS Code 1.147.0 y 1.149.0. Guardar también `dist/release/qualification.json`, artefacto y checksums; el log no sustituye la evidencia del artefacto.

Esperado: M3_WINDOWS=PASS, M3_DOCKER_MATRIX=PASS, MYSQL_TLS=PASS, MARIADB_TLS=PASS y M3_WSL=PASS. El mismo SHA es obligatorio. La aceptación y el PR solo se gestionan después de revisar toda la evidencia; ningún script autoriza publicación.

## Revalidación selectiva tras un fallo TLS

Solo si los logs previos acreditan todos los gates anteriores y no cambió el código del producto ni el tooling de las pruebas ya aprobadas. Con el checkout limpio y sincronizado, ejecutar:

```bash
bash tools/validation/validate-m3-wsl.sh SHA_VALIDADO_ANTERIOR --install-clients --resume-tls
```

El runner verifica que el SHA anterior sea ancestro y que el diff se limite al harness TLS, al propio runner y a la documentación de diagnóstico. Recompila y ejecuta preflight, TLS de ambos motores y VSIX Linux. Registra `M3_WSL_TLS_VSIX=PASS` únicamente al completar ese subconjunto; no declara PASS de la matriz anterior ni de una calificación integral. Conservar ambos logs completos y cotejar los digests de imágenes. La aceptación final requiere revisar la evidencia previa y la selectiva, además de los gates CI; no se habilita publicación por el runner.

El fixture ahora explicita extensiones X.509, verifica estrictamente cadena e IP antes del arranque y, si el adapter bloquea TLS, emite una categoría diagnóstica acotada usando el mismo cliente y las mismas opciones. Conserva el fallo original aun si el sondeo diagnóstico pasa. No imprime stderr crudo, secretos ni relaja VERIFY_IDENTITY.

El fixture TLS usa copia de certificados a un contenedor recién creado, sin bind mount, verifica identidad de los tres archivos como usuario mysql y exige transporte seguro. Si falla el cliente host, se registra una línea TLS sintética acotada y se contrastan las pruebas dentro del contenedor y en el puerto publicado. No se califica con el sondeo alternativo: el adaptador real con cliente host debe aprobar.

El runner mantiene umask 077. El fixture fija mediante chmod los permisos de la carpeta temporal TLS y sus tres archivos antes de copiarlos, porque mkdir y OpenSSL heredan umask. El directorio padre en el host permanece privado (0700); no se exponen claves reales. Se comprueba la lectura como usuario mysql dentro del contenedor.
