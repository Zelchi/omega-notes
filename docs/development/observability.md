# Observabilidade e cobertura

Levantamento de 05/12/2026 no commit `6a95f69` (v0.8.0), como parte do plano de correções estruturais.

## Cobertura de teste

O comando de cobertura é report-only e roda com o mesmo harness Bun dos testes:

```sh
make test-coverage
# ou: cd apps/desktop && bun run test:coverage
```

Linha de base medida em 05/12/2026 (556 testes passando):

| Métrica | Valor |
|---|---:|
| Statements | 78,58% |
| Branches | 79,32% |
| Functions | 74,08% |

Depois das extrações e dos testes de comportamento do plano (570 testes passando):

| Métrica | Valor |
|---|---:|
| Statements | 79,21% |
| Branches | 79,49% |
| Functions | 74,75% |

O relatório inclui arquivos carregados por efeitos de borda (por exemplo `scripts/`), não apenas os módulos sob teste; por isso os números devem ser lidos como tendência, não como meta de gate. A cobertura não bloqueia o CI.

## Console no frontend

Foram encontradas 93 chamadas (`console.error` 80, `console.warn` 13) em `apps/desktop/frontend/src`. Triagem por classe:

- **Diagnóstico em caminho com estado de UI**: a maioria. Os exemplos de persistência e de biblioteca registram o erro e também atualizam estado visível — `entities/note/model/notes-library.ts` chama `setLoadIssues`/`setSaveError`; exclusão de nota e diálogos de confirmação mantêm a mensagem; mídia importada notifica o editor por arquivo. Nesses casos o `console.*` é telemetria, não o único canal.
- **Fallback de navegador**: 1 ocorrência em `entities/*/api/browser-*.ts`. Fora do caminho desktop e sem efeito no vault.
- **Falha de recurso não crítico**: clipboard, abertura de URL externa, som de interface e detalhes de provedor de IA. Nenhuma delas é persistência.
- **Sem tratamento**: não foi encontrada falha de persistência de notas, vault ou mídia que termine apenas em `console.*` sem estado de UI correspondente.

Decisão: manter os `console.*` como telemetria e não trocar por texto novo na interface. Se um fluxo passar a depender só do console, ocorrência nova deve ser tratada com o estado de UI existente (toast, diálogo ou sinal de erro), sem acrescentar texto explicativo.

## Verificação

```sh
make typecheck
make test
make test-coverage
make test-backend
```

Os Gates de CI em `.github/workflows/quality.yml` continuam sendo a validação de referência; cobertura e console são instrumentação local.
