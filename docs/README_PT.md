# Persistivo

**Altere o esquema. Preserve os dados.**

Inspecione migrações, ensaie alterações em bancos descartáveis próprios e revise evidências na área
principal do VS Code. PostgreSQL, MySQL, MariaDB e SQLite têm capacidades independentes.

[English](../README.md) · [Español](README_ES.md)

![Central de controle instalada com dados sintéticos](../assets/screenshots/overview-en.png)

## Primeiros passos

1. Instale o `.vsix` em **Extensões → … → Instalar do VSIX**.
2. Abra um projeto local confiável no **VS Code 1.147.0 ou posterior**.
3. Clique em Persistivo na Activity Bar: a central abre no editor principal.
4. Selecione **Configurar um projeto**, revise a configuração e escolha o diretório SQL.
5. Analise offline; revise a fixture e as duas aprovações antes de executar um ensaio.

Escolha inglês, espanhol argentino ou português brasileiro em **Configurações → Idioma**.

## Inspeção, ensaio e evidências

Revise ordem, hashes, riscos, dependências, diferenças de esquema e registros de migrações.
Abra os achados em arquivos verificados. Risco estático não significa que uma operação foi executada.

Ensaios verificam seus próprios recursos antes de escrever. Down/forward, invariantes sintéticas e
backup/restauração independentes produzem observações separadas. O cancelamento preserva o estado parcial.
Revise journals e histórico, compare execuções compatíveis e visualize JSON, Markdown ou JUnit
com dados sensíveis omitidos. Evidências locais não autorizam um deploy de produção.

![Ensaio real com backup e limpeza verificados](../assets/screenshots/rehearsal-en.png)

As capturas mostram a extensão instalada no VS Code 1.149.0 com dados sintéticos.
A análise local funciona no Windows, macOS e Linux. Ensaios de servidor exigem Linux Docker confiável
com imagens locais fixadas por digest; SQLite verifica sua versão nativa exata.
Workspaces remotos, SQL Server e MongoDB não estão qualificados nesta versão.

Sem telemetria ou conexão implícita. Fontes fornecem somente metadados, com aprovação e TLS em servidores.
Credenciais ficam no SecretStorage e não são enviadas ao painel. Migrações nunca executam em produção;
recursos de terceiros nunca são removidos. Consulte a [matriz](MULTI_ENGINE_QUALIFICATION.md),
as [evidências](PRODUCTION_VALIDATION.md) e o [modelo de segurança](SECURITY_PRIVACY.md).

## Licença

[MIT](../LICENSE). Desenvolvido por **Alejandro Daniel Di Stefano** ·
[ArmotuSitio](https://armotusitio.com.ar).
