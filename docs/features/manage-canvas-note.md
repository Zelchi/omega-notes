# Nota Canvas

## Ciclo de vida

Ao criar uma nota, o diálogo de nome oferece o seletor **Nota | Canvas** (padrão Nota). A escolha é enviada para `notes.create(title, kind)` e para o comando `create_note`. Uma nota Canvas é um arquivo `.omega` normal (`omega-page` v2) com documento `omega-canvas`: `background`, `grid` e uma lista de elementos do quadro (`freedraw`, formas, texto, imagem, áudio e vídeo). Notas de texto continuam usando `omega-document` e não são alteradas.

A nota Canvas aparece no canvas principal, na busca, no Kardex/Kanban, nas referências `[[...]]`, no catálogo de mídias, no histórico de exclusões e nas ações de renomear, excluir e restaurar como qualquer nota. O título fica no cabeçalho normal do editor. O resumo/busca considera o texto dos elementos `type: "text"` do Canvas e `hasContent` fica verdadeiro quando existe qualquer elemento.

## Edição e leitura

O corpo do editor alterna entre a nota de texto (`NoteCanvasEditor`) e o quadro (`CanvasNoteEditor`) conforme o formato do documento. Em modo edição o quadro oferece as ferramentas Selecionar (`V`), Mover (`H`), Lápis (`P`), Retângulo (`R`), Elipse (`O`), Losango (`D`), Linha (`L`), Seta (`A`), Texto (`T`) e Borracha (`E`), estilo, cores, desfazer/refazer (até 80 estados), duplicação (`Ctrl+D`), zoom, grade, fundo, limpar quadro, excluir seleção e excluir a nota. O histórico fica em memória por nota enquanto o editor está montado; o documento inteiro entra no autosave/histórico de conflitos existente das notas.

Em modo leitura o quadro fica somente leitura: permite pan/zoom e reprodução de mídias, mas desativa desenho, seleção para edição, mover, redimensionar, apagar, limpar e alterar estilo/fundo/grade.

## Mídias

Imagem, áudio e vídeo podem ser inseridos pela barra (catálogo de mídias com importação de arquivos), por arrastar e soltar sobre o quadro, e imagens também com `Ctrl+V`. No desktop os arquivos usam os mesmos comandos de importação das notas (`import_note_image`, `import_note_media`, `import_clipboard_image`) e ficam na pasta de mídias do vault; no fallback web usam `dataUrl` dentro do próprio documento. A imagem é desenhada no canvas do Konva; áudio e vídeo reutilizam os players das notas numa camada DOM sincronizada com o pan/zoom. Em modo edição, imagens, áudios e vídeos selecionados usam a mesma borda e alças de seleção; o áudio redimensiona apenas na horizontal e o vídeo mantém a proporção. Elementos de mídia usam IDs UUID canônicos para continuarem catalogáveis.

A validação Blood (`notes/document.blood`) e o decodificador TypeScript (`entities/note/model/canvas-document.ts`) aplicam os mesmos limites: até 2.000 elementos, 5.000 pontos/pressões, texto de 4.000 caracteres, dimensões/rotação/opacidade/seed válidos, IDs de mídia canônicos e extensões suportadas. A limpeza e o catálogo de mídias consideram imagens/áudios/vídeos referenciados dentro de documentos Canvas; apagar uma mídia remove os elementos correspondentes do Canvas.

## Falhas e riscos

Arquivos Canvas inválidos são rejeitados na leitura (o mesmo mecanismo de recuperação/backup do repositório de notas se aplica). Falhas de importação de mídia mostram aviso no quadro; a importação assíncrona confere se a nota/vault ainda estão ativos antes de alterar o documento. Como nas notas de texto, conflitos externos são detectados pelo `save_note` ao comparar `expectedNote.document`.

O Canvas não aparece no chat de IA como documento de texto rico: as ferramentas de IA leem apenas os elementos de texto extraídos pelo documento; operações que exigem bloco de texto (como vincular menções por offset) retornam erro para Canvas em vez de corromper o quadro.

## Testes

- [canvas-note.test.mjs](../../apps/desktop/frontend/test/canvas/canvas-note.test.mjs) cobre decodificador, mídias, textos, links, repositório web/desktop, criação e integração do editor.
- [notes_document_tests.blood](../../apps/desktop/backend/test/notes/notes_document_tests.blood) cobre validação, extração de texto/IDs e remoção de referências de mídia em Canvas.
- `desktop-command-contract.test.mjs` valida o contrato do comando `create_note` com `kind`; `save-checkpoints` e contratos de notas continuam protegendo o fluxo comum.
