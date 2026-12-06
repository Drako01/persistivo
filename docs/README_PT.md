# Persistivo

**Altere o esquema. Preserve os dados.**

Inspecione migrações, ensaie alterações em bancos descartáveis próprios e revise evidências na área
principal do VS Code. PostgreSQL, MySQL, MariaDB e SQLite têm capacidades independentes.

[English](https://github.com/Drako01/persistivo/blob/main/README.md) · [Español](https://github.com/Drako01/persistivo/blob/main/docs/README_ES.md)

![Central de controle instalada com dados sintéticos](https://raw.githubusercontent.com/Drako01/persistivo/5cbeff068ea596a799399b6149a9dcb894e8bd83/assets/screenshots/overview-en.jpg)

## Persistivo 1.0

A versão 1.0 incorpora ensaios sintéticos SQL Server Developer 2022 e MongoDB 8.0 standalone e replica set de um nó, revisão de journal, limpeza e restauração nativa independente, além de captura metadata-only de fontes TLS para SQL Server 2025 (TDS 8.0 estrito) e MongoDB 8.0. O release 1.0.0 passou pela qualificação completa em Windows e WSL, com matrizes reais de motores em Docker, antes da publicação. A versão 1.0.1 reforça a verificação de distribuição e os runners de qualificação local; o comportamento da extensão não muda.

## Agentes de IA (MCP)

A versão 1.1 traz um servidor MCP, então agentes de IA como a Lola no ArmotuSitio IDE usam o Persistivo sem nenhuma configuração. O IDE o encontra dentro da extensão instalada e passa o projeto aberto. Outros clientes MCP podem iniciá-lo com `node <pasta da extensão>/dist/mcp.mjs mcp` e o projeto em `ARMOTUSITIO_PROJECT_ROOT`.

| Ferramenta | O que faz |
| --- | --- |
| `persistivo_analyze_migrations` | Analisa as migrações `.sql` de uma pasta de primeiro nível (por exemplo `migrations`) para PostgreSQL, MySQL, MariaDB ou SQLite: ordem, lacunas, instruções, riscos por gravidade, verificações sugeridas e alternativas mais seguras. |
| `persistivo_enterprise_review` | Revisa um portfólio declarado contra uma política da organização, os dois arquivos JSON do projeto. |
| `persistivo_enterprise_gate` | Avalia a política da organização e diz se ela bloqueia. |

As três ferramentas só leem: nunca se conectam a um banco, não executam migrações nem gravam arquivos, e nunca devolvem texto SQL nem literais. O comando anterior `mcp-stdio ROOT` continua funcionando para clientes configurados manualmente.

## Evidência e quality gates — M5 (candidato 0.5.0)

O ramo cumulativo incorpora evidência redigida e selada, comparação com baseline explícito, arquivos limitados e gates fail-closed. Evidência local ou importada não autoriza publicação. O candidato 0.5.0 inclui cancelamento nativo explícito, seleção de baseline histórico por SHA-256 e diagnósticos redigidos. Qualificação local Windows e WSL aprovada; a publicação oficial exige CI do HEAD exato e verificação do artefato. Inclui timestamps dos journals, comparação de catálogos, políticas locais por escopo, histórico e exportações com consentimento. Consulte [rastreabilidade M5](https://github.com/Drako01/persistivo/blob/main/docs/M5_EVIDENCE_QUALITY.md).

## Integridade e recuperação — M4 (0.4.0)

A versão 0.4.0 incorpora invariantes tipadas, digests de valores selecionados, checkpoints, restauração com aprovação independente e testes de contenção limitados em fixtures próprias. Qualificação local incremental aprovada para o subconjunto suportado dos quatro motores; publicação condicionada ao CI final. Consulte [integridade e recuperação M4](https://github.com/Drako01/persistivo/blob/main/docs/M4_INTEGRITY_RECOVERY.md).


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

![Ensaio real com backup e limpeza verificados](https://raw.githubusercontent.com/Drako01/persistivo/5cbeff068ea596a799399b6149a9dcb894e8bd83/assets/screenshots/rehearsal-en.jpg)

As capturas mostram a extensão instalada no VS Code 1.149.0 com dados sintéticos.
A análise local funciona no Windows, macOS e Linux. Ensaios de servidor exigem Linux Docker confiável
com imagens locais fixadas por digest; SQLite verifica sua versão nativa exata.
Workspaces remotos, SQL Server e MongoDB não estão qualificados nesta versão.

Sem telemetria ou conexão implícita. Fontes fornecem somente metadados, com aprovação e TLS em servidores.
Credenciais ficam no SecretStorage e não são enviadas ao painel. Migrações nunca executam em produção;
recursos de terceiros nunca são removidos. Consulte a [matriz](https://github.com/Drako01/persistivo/blob/main/docs/MULTI_ENGINE_QUALIFICATION.md),
as [evidências](https://github.com/Drako01/persistivo/blob/main/docs/PRODUCTION_VALIDATION.md) e o [modelo de segurança](https://github.com/Drako01/persistivo/blob/main/docs/SECURITY_PRIVACY.md).

## Inteligência estática — M2 (0.2.0)

Revisão integrada de riscos versionados, precondições e alternativas manuais, históricos
de migrações, drift de esquema e grafos de dependências anteriores e atuais.
Inclui PostgreSQL, MySQL, MariaDB e SQLite, com projeções nativas de Flyway, Liquibase,
Prisma, TypeORM, Alembic, Goose e golang-migrate. Diferenças de tipos, defaults,
restrições e índices preservam a incerteza de metadados parciais.

Configure um `persistivo-engine.json` v2 com `mode: "offline"` e uma seção
`evidence` com os arquivos JSON locais `ledger`, `before` e `after`. Selecione
**Analisar projeto selecionado offline**. Revise filtros de riscos e drift, grafos,
histórico e navegação a fontes verificadas; exporte evidências com dados sensíveis omitidos.
O campo opcional `policy` seleciona uma política JSON vinculada ao mesmo escopo na CLI e na central.
Configurações v1 continuam compatíveis.

```bash
pnpm persistivo engine-static-gate . persistivo-engine.json
pnpm persistivo engine-framework-gate . manifest.json
```

Os gates integrados retornam 1 para risco bloqueante, 3 para evidência inconclusiva,
4 para entradas bloqueadas e 2 para argumentos inválidos. Políticas strict e
regression-only aceitam exceções vinculadas a escopo, hash, versão e expiração.
Nenhum resultado estático autoriza executar SQL ou qualifica um banco de produção.
Consulte os [contratos M2](https://github.com/Drako01/persistivo/blob/main/docs/M2_STATIC_INTELLIGENCE.md).

## Licença

[MIT](https://github.com/Drako01/persistivo/blob/main/LICENSE). Desenvolvido por **Alejandro Daniel Di Stefano** ·
[ArmotuSitio](https://armotusitio.com.ar).


### Ensaio isolado de migrações — M3 (0.3.0)

O candidato 0.3.0 inclui autoridade separada para fontes somente leitura e execução descartável, aprovações em duas fases, ensaios sintéticos em quatro motores, snapshots limitados e drift, evidências duráveis de interrupções e limpeza com novo consentimento. PostgreSQL usa um workspace próprio restrito; MySQL, MariaDB e SQLite executam planos relacionais tipados. Sem replay de SQL produtivo nem recuperação automática. A limpeza interrompida no Windows permanece bloqueada sem prova privada equivalente de propriedade. Qualificação local aprovada no Windows e WSL; publicação condicionada ao pipeline protegido.

[Contratos e qualificação M3](https://github.com/Drako01/persistivo/blob/main/docs/M3_ISOLATED_REHEARSAL.md).
