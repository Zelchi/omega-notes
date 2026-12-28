# Importar e exportar Markdown

## Ciclo de vida

Na barra de título, os botões de importação e exportação atuam no vault ativo. A exportação abre um seletor de pasta, descarrega salvamentos pendentes e grava uma cópia `.md` de cada nota do vault na pasta escolhida. A importação abre um seletor múltiplo de arquivos `.md`/`.markdown`, descarrega salvamentos pendentes, cria novas notas `.omega` no vault ativo e recarrega a biblioteca.

A exportação usa o título da nota como primeiro título `#` e mantém o texto Markdown da nota como corpo. Para notas de canvas, apenas os elementos de texto são exportados, na ordem do documento; desenhos e mídias binárias não são representáveis em Markdown. Nomes de arquivo são sanitizados e recebem sufixo numérico quando já existem.

Na importação, um primeiro título `# Título` vira o título da nota e o restante do arquivo vira o corpo; sem título inicial, o nome do arquivo (sem `.md`/`.markdown`) é usado. O título é limitado ao máximo de 64 unidades UTF-16 e arquivos acima de 8 MiB ou com extensão diferente são contados como falhas sem interromper os demais. Arquivos de mídia referenciados no Markdown não são importados automaticamente.

## Falhas e cobertura

Falhas de leitura/escrita retornam erro de comando; importações parciais informam importadas e falhas em um aviso. Os testes de conversão e ida e volta pelo vault estão em [markdown_tests.blood](../../apps/desktop/backend/test/markdown_tests.blood).

## Código

- [Conversão e comandos Blood](../../apps/desktop/backend/src/notes/markdown.blood)
- [Comandos IPC](../../apps/desktop/backend/src/protocol/dispatch.blood)
- [API do frontend](../../apps/desktop/frontend/src/features/transfer-markdown/api/markdown.repository.ts)
- [Controlador do app](../../apps/desktop/frontend/src/app/controller.ts)
- [Botões na barra de título](../../apps/desktop/frontend/src/app/ui/window-titlebar/index.tsx)
