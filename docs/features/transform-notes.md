# Conversor de notas em Markdown

## Ciclo de vida

A aba **Conversor**, aberta pelo botão de caixa à esquerda da barra de título, atua no vault ativo e oferece dois botões: **Import** e **Export**. Operações são sempre de um arquivo por vez.

- **Import**: abre um seletor de arquivo sem seleção múltipla, descarrega salvamentos pendentes, cria uma única nota `.omega` no vault ativo a partir do arquivo escolhido e recarrega a biblioteca. Também é possível arrastar um único arquivo `.md`/`.markdown` para cima da aba para importá-lo.
- **Export**: abre um seletor de arquivo, descarrega salvamentos pendentes e grava a nota de texto aberta em um único arquivo `.md` no caminho escolhido. O botão fica indisponível quando não há nota de texto aberta (canvas ou nenhuma nota).

Na exportação, o título da nota vira o primeiro título `#` e o texto Markdown da nota vira o corpo. Imagens anexadas à nota são embutidas no próprio `.md` como data URIs (`data:image/...;base64,...`). Na importação, um primeiro título `# Título` vira o título da nota e o restante do arquivo vira o corpo; sem título inicial, o nome do arquivo (sem `.md`/`.markdown`) é usado. Imagens em data URI são restauradas como imagens do vault e removidas do texto. O título é limitado a 64 unidades UTF-16 e arquivos acima de 64 MiB ou com extensão diferente são rejeitados. Áudio, vídeo e notas de canvas não são convertidos.

## Falhas e cobertura

Falhas de leitura/escrita retornam erro de comando e exibem um aviso. Os testes de conversão e ida e volta pelo vault estão em [markdown_tests.blood](../../apps/desktop/backend/test/notes/markdown_tests.blood).

## Código

- [Conversão e comandos Blood](../../apps/desktop/backend/src/notes/markdown.blood)
- [Comandos IPC](../../apps/desktop/backend/src/protocol/dispatch.blood)
- [API do frontend](../../apps/desktop/frontend/src/features/transform-notes/api/markdown.repository.ts)
- [Controlador do app](../../apps/desktop/frontend/src/app/controller.ts)
- [Aba Conversor](../../apps/desktop/frontend/src/features/transform-notes/ui/transform-panel/index.tsx)
- [Botão de caixa na barra de título](../../apps/desktop/frontend/src/app/ui/window-titlebar/index.tsx)
