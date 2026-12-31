# Transferência de notas e Canvas

## Ciclo de vida

A aba **Conversor**, aberta pelo botão de caixa à esquerda da barra de título, atua no vault ativo e oferece dois botões: **Import** e **Export**. Operações são sempre de um arquivo por vez.

Tudo é armazenado internamente como `.omega` (`omega-page` v2): notas de texto usam `omega-document` e notas de Canvas usam `omega-canvas`. O `.omega` é o formato nativo completo, preservando documento, título, tipo, posições, estilos, mídias referenciadas e ordem dos elementos.

## Importação

- **Import**: disponível apenas fora de notas; dentro de uma nota de texto ou Canvas o botão e o arraste ficam desativados. O seletor aceita `.omega`, `.md` e `.markdown`; arrastar e soltar um arquivo único também funciona.
- A extensão decide o fluxo:
  - `.md`/`.markdown` cria uma nota de texto: o primeiro `# Título` vira título (sem ele, usa o nome do arquivo), imagens em data URI são restauradas no vault e arquivos acima de 64 MiB são rejeitados.
  - `.omega` valida o arquivo nativo (`omega-page` v2, tipo compatível e documento válido) e cria uma nova nota com novo ID, preservando se é texto ou Canvas.
- Após importar, a biblioteca é recarregada; falhas ou formatos não suportados exibem um aviso.

## Exportação

- **Nota de texto**: clicar em **Export** abre um modal com os botões `.omega` e `.md`.
  - `.omega` grava o arquivo nativo completo da nota.
  - `.md` grava título como `# Título`, corpo textual e imagens anexadas como data URIs.
- **Canvas**: o Export fica desativado; notas de Canvas não são exportadas pela aba Conversor.
- Antes de exportar, os salvamentos pendentes são descarregados. O nome sugerido vem do título sanitizado e o cancelamento do seletor não é tratado como erro.
- O `.omega` exportado mantém referências ao vault para mídias; áudio, vídeo e imagens não são embutidos no arquivo nativo.

## Falhas e cobertura

Falhas de leitura/escrita retornam erro de comando e exibem um aviso. Os testes de conversão Markdown ficam em [markdown_tests.blood](../../apps/desktop/backend/test/notes/markdown_tests.blood) e os de ida e volta `.omega` em [omega_transfer_tests.blood](../../apps/desktop/backend/test/notes/omega_transfer_tests.blood).

## Código

- [Conversão Markdown e comandos Blood](../../apps/desktop/backend/src/notes/markdown.blood)
- [Transferência nativa `.omega`](../../apps/desktop/backend/src/notes/omega_transfer.blood)
- [Comandos IPC](../../apps/desktop/backend/src/protocol/dispatch.blood)
- [API Markdown do frontend](../../apps/desktop/frontend/src/features/transform-notes/api/markdown.repository.ts)
- [API nativa do frontend](../../apps/desktop/frontend/src/features/transform-notes/api/omega.repository.ts)
- [Controlador do app](../../apps/desktop/frontend/src/app/controller.ts)
- [Aba Conversor](../../apps/desktop/frontend/src/features/transform-notes/ui/transform-panel/index.tsx)
- [Botão de caixa na barra de título](../../apps/desktop/frontend/src/app/ui/window-titlebar/index.tsx)
