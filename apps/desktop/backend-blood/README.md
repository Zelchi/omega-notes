# Backend Blood (migração)

Porte incremental do core Rust (`apps/desktop/backend`) para Blood. Por enquanto
apenas o módulo `notes` está sendo migrado; o backend Rust continua sendo o usado
pelo aplicativo.

Requisitos: Blood `0.0.22+` e Clang 16+.

```sh
cd apps/desktop/backend-blood
blood check
blood test
blood lint
```

## Portado nesta etapa (`src/notes/`)

- `models.blood`: modelos e formato JSON `.omega` (`omega-page`, `omega-document`,
  `omega-canvas`), com os mesmos nomes de campos do `serde` Rust.
- `validation.blood`: validação de ID e título.
- `document.blood`: criação de documentos vazios, validação de notas de texto e
  canvas, extração de texto/IDs de mídia e remoção de referências de mídia.
- `io.blood`: escrita atômica com checagem de conflito externo, backup, cópia de
  recuperação e metadados.
- `repository.blood`: leitura/escrita de `notes/<id>.omega`, catálogo de mídias,
  remoção de mídia e exclusão dos arquivos da nota.
- `deleted.blood`: histórico de exclusão em `notes/.undo/`.
- `reference_titles.blood`: mapa `notes/.reference-titles.json`.
- `services.blood`: estatísticas de conteúdo e IDs de mídia referenciados.
- `links.blood` + `names.blood`: referências `[[nota]]`, índices por ID/título e
  renomeação de links resolvidos (ignorando código inline e blocos cercados).

## Ainda não portado

- `notes/commands.rs` (protocolo/async, streaming, cancelamento, snapshots externos)
- journal de renomeação (`begin/commit/rollback/recover_note_rename_journal`)
- adaptador de comandos do bridge (`dispatch`)
- integração com `app/library`, `vaults`, `media`, `ai` e `runtime`
- lock de operações por vault e cancelamento colaborativo
- validação de paridade byte a byte com o backend Rust em notas reais

Os testes atuais cobrem o formato `.omega`, validação de documentos, escrita
atômica/conflito, lixeira, títulos de referência, links e estatísticas.
