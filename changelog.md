# Histórico de atualizações

## v0.9.10

### Canvas

- O menu de contexto permite adicionar uma forma ao redor de um texto e adicionar um rótulo centralizado a uma forma; os itens ficam vinculados para mover, redimensionar, bloquear, apagar e duplicar em conjunto.
- Redimensionar texto segurando Shift também ajusta o tamanho da fonte; sem Shift, a fonte permanece igual.
- A ferramenta de linha agora desenha um único traço reto, mantendo o estilo irregular nas outras formas e nas setas.

## v0.9.9

### Canvas

- Caixas de texto passam a quebrar linhas e ajustar largura e altura de forma equilibrada quando o texto fica longo; o redimensionamento manual mantém o controle da pessoa.
- Colagens que ultrapassariam o limite de 4.000 caracteres são recusadas com uma mensagem clara, evitando deixar a nota Canvas inválida ou travar a renderização.

## v0.9.8

### Manutenção e qualidade

- Blood atualizado para `0.0.30`, com dependências e lock sincronizados e workflows atualizados com hashes oficiais.
- Código do backend migrado para a sintaxe do Blood 0.0.30.
- Bandage permanece em `0.3.2` (versão mais recente disponível), com verificações do backend sem erros nem warnings.

## v0.9.7

### Conversor de notas

- O botão **Import** fica desativado enquanto uma nota de texto ou Canvas está aberta, incluindo o arrastar e soltar arquivos.
- O botão **Export** fica ativo apenas em notas de texto e desativado em notas de Canvas.

## v0.9.6

### Transferência de notas e Canvas

- A aba Conversor agora importa e exporta arquivos nativos `.omega` para notas de texto e Canvas.
- Notas de texto aceitam importação de `.omega` e `.md`/`.markdown`; o Export pergunta se o formato deve ser `.omega` ou `.md`.
- Notas de Canvas aceitam somente `.omega` tanto na importação quanto na exportação.
- A importação nativa cria uma nova nota com novo ID e preserva tipo, título, documento e elementos; mídias continuam referenciando o vault.

### Canvas e interface

- Corrigida a ordem de camadas do canvas quando há imagens, áudios ou vídeos intercalados com formas e textos.
- O canvas redesenha todas as camadas ao recuperar foco ou visibilidade da janela.
- A barra de busca mantém a largura normal nas demais telas e só usa o layout reduzido em notas de Canvas.

## v0.9.5

### Canvas e mídias

- Áudio e vídeo bloqueados no canvas continuam com play/pause, progresso, volume e fullscreen interativos; o bloqueio impede somente movimentação, redimensionamento e rotação.
- Áudio e vídeo passam a usar a mesma borda e alças de seleção das imagens, sem a alça flutuante de mover; arrastar a mídia move o elemento, o áudio redimensiona apenas na horizontal e o vídeo mantém a proporção.

### Estabilidade e migração

- No Linux, pastas de dados migradas do Windows com a pasta oculta `.key` em permissões diferentes de `0700` passam a ser ajustadas automaticamente para `0700` na inicialização.
- Falhas de inicialização do backend agora exibem a mensagem real do erro no diálogo do Electron, sem o aviso secundário de carregamento da interface.

### Manutenção e qualidade

- Blood atualizado para `0.0.28`, com capacidades explícitas de TLS (`tls.Tls`/`tls.Unaudited`), dependências e manifests sincronizados e workflows atualizados com hashes oficiais.
- Bandage atualizado para `0.3.2`; verificações do backend sem erros nem warnings e complexidade sem achados.

## v0.9.4

### Conversor de notas Markdown

- Nova aba **Conversor** na barra de título para exportar a nota de texto aberta como um único arquivo `.md` e importar um arquivo `.md`/`.markdown` como nova nota `.omega`, com suporte a arrastar e soltar.
- Exportação converte o título em cabeçalho `#`, preserva o corpo Markdown e embute imagens anexadas como data URIs; a importação restaura essas imagens no vault e remove o data URI do texto.
- Notas de canvas, áudio e vídeo não participam da conversão; arquivos acima de 64 MiB são rejeitados.

### Interface e desempenho

- O botão de stop agora ocupa o lugar do botão de enviar durante a geração, com ícone de quadrado preenchido.
- Otimizações de inicialização do app desktop, comportamento de janelas ocultas/em segundo plano e animação ao remover PDFs.
- Processos renomeados para `omega-client` e `omega-core` no empacotamento desktop.

### Manutenção e qualidade

- Blood atualizado para `0.0.26`, com dependências e manifests sincronizados e workflows atualizados com hashes oficiais.
- Suítes de testes de frontend, backend Blood e Electron reorganizadas por domínio; timeout dos testes de integração Electron ampliado e bandage sem achados.

## v0.9.3

### Qualidade interna do backend

- Remoção de código morto, tipos e funções sem uso, helpers de teste realocados e eliminação de funções duplicadas no backend Blood.
- Deduplicação de blocos repetidos no backend, com helpers compartilhados para protocolo, sessões de IA, arquivos, PDFs, Pomodoro, notas, mídia, atualizações e web.
- Refatoração das funções mais complexas do backend (Codex, Claude/Antigravity, OpenCode, protocolo, estudos, notas, mídia, atualizações e web), extraindo helpers e reduzindo todas as funções ao limite de complexidade cognitiva do bandage.
- Verificação do backend com bandage, `blood check`, 48 testes Blood e os 8 smokes de integração sem falhas.

## v0.9.2

### Inteligência Artificial

- Auditoria dos quatro provedores de IA contra a documentação, os esquemas e os binários oficiais atuais, com correções no Codex CLI, Claude Code, OpenCode v2 e Antigravity CLI, além de testes reais com servidores e modelos locais simulados.
- OpenCode v2: servidor MCP agora usa `command` em array, `codemode:false` e `protocol:"legacy"`; a sessão nativa é reutilizada sem reenviar o histórico local, os modelos habilitados são filtrados por provedor ativo e apenas IDs `opencode-go/` e pagos de `opencode/` são exibidos, com proteção contra markup de ferramenta vazado.
- Codex: payloads JSON de erro, classificação atualizada de `CodexErrorInfo`, eventos de conta e turno, opções de raciocínio/velocidade, instruções, cancelamento com limpeza de thread e verificação de autenticação no envio.
- Claude Code: modo restrito, permissões explícitas de ferramentas MCP, prompt de sistema próprio, memória automática desativada, verificação de autenticação, detecção de falhas do servidor MCP no evento `init` e classificação de erros por subtipo/status HTTP.
- Antigravity CLI: isolamento de estado com `--gemini_dir`, agente sem componentes padrão, ferramentas MCP declaradas como eager, permissões restritas ao catálogo de notas, cópia de tokens legados/unificados e preferências atuais de ADC e créditos (`useG1Credits`).
- Descoberta de CLIs mais robusta, exigência de Blood 0.0.23 e apresentação de erros IPC/JSON no frontend corrigida.

## v0.9.1

### Segurança e Estabilidade

- Backend Blood endurecido contra travessia de caminho e symlinks nas ferramentas de IA e contextos de estudo, janela TOCTOU na verificação Minisign, injeção de shell na inicialização do updater no Windows e Slowloris/header injection no servidor local de mídia e rádio lo-fi.
- Camada Electron endurecida com validação rigorosa de origem/frame no IPC, bloqueio de redirecionamentos não confiáveis, leitura de imagens com `O_NOFOLLOW`, validação reforçada no parser de migração LevelDB/Snappy e encerramento seguro do backend.
- Instalador NSIS do Windows endurecido na validação de diretórios de instalação e na detecção de upgrades de versões anteriores, evitando limpeza legada em instalações limpas.
- Correções de confiabilidade em sessões de IA (CLI, Codex e OpenCode com suporte a `Transfer-Encoding: chunked` e isolamento de threads de estudo), Pomodoro, Kanban, troca de cofres, área de transferência e leitor de PDF.

### Desempenho e Organização

- Otimizações algorítmicas no backend Blood (Kanban, grafo de notas, cache de sumários e proteção de menções) e na interface (fundo ASCII com inicialização preguiçosa e `ResizeObserver`, carregamento em lote de estudos e cooldown nas verificações de atualização ao alternar janelas).
- Remoção de ícones legados não utilizados do pacote desktop e endurecimento dos workflows de build e release com verificação por SHA-256.

## v0.9.0

### Arquitetura e Desempenho

- Backend desktop reescrito 100% em Blood puro, mantendo total compatibilidade com os vaults, notas `.omega`, anexos, PDFs, Kanban, Pomodoro, Rádio lo-fi, IA e estudos existentes.
- No Windows, o aplicativo usa Electron com instalador NSIS empacotado pelo `electron-builder`, mantendo atualização direta sobre instalações anteriores (`≤ v0.8.15`) e migração automática das preferências salvas; o instalador embute `VCRUNTIME140.dll` junto ao backend Blood para funcionar em instalações limpas sem o runtime Visual C++.
- No Linux, o aplicativo continua em Electron (`.deb` e `.rpm`) com camada nativa migrada para TypeScript e integrada ao mesmo backend Blood.
- Atualizador unificado com verificação criptográfica Minisign (BLAKE2b + Ed25519) em streaming no próprio backend; as releases são assinadas no pipeline com `minisign` 0.12, sem compilar `cargo-packager` nem depender da toolchain Rust.

### IA e OpenCode

- Corrigida a integração com OpenCode CLI v2 no Linux: autenticação HTTP Basic v2 (`opencode` + senha via `OPENCODE_PASSWORD`), configuração isolada, instruções do agente, permissões apenas para ferramentas de notas e mesclagem dos provedores/modelos do usuário.
- O streaming voltou a funcionar com os eventos SSE v2 (`session.text.delta`, `session.execution.succeeded`/`failed`), o modelo selecionado é aplicado na sessão e os erros do OpenCode são classificados para o Chat.
- A lista de modelos agora respeita o que está habilitado no Console/workspace do OpenCode: aparecem apenas modelos ativos de provedores ativos, como os modelos habilitados do OpenCode Go, em vez do catálogo estático completo.

### Windows

- O erro de backend no Electron agora informa o código de saída e o `stderr` do processo, facilitando o diagnóstico de falhas de inicialização.

## v0.8.15

### Notas Canvas

- Corrigido o canvas ficando cortado/pequeno após maximizar, restaurar ou redimensionar a janela no Windows/Tauri (WebView2): o Stage agora sincroniza o tamanho de forma síncrona, verifica periodicamente sem redraw quando inalterado, ressincroniza ao voltar a visibilidade e antes de interações no canvas.

## v0.8.14

### Notas Canvas

- Corrigido o menu de contexto sobre mídias: quando há uma linha, seta, shape ou texto desenhado por cima de uma imagem, o clique direito agora atua no elemento do canvas em vez da mídia abaixo, evitando apagar a imagem errada.

## v0.8.13

### Notas Canvas

- A ferramenta Lock/Unlock agora dá feedback visual durante o arrasto: os elementos que serão afetados ficam temporariamente semitransparentes, como na borracha.
- As setas podem ser grudadas também nas bordas de textos, acompanhando movimento, redimensionamento e rotação do texto.
- A ponta da seta não fica mais presa apenas às extremidades dos shapes: perto da borda continua grudando, mas também é possível posicioná-la livremente, por exemplo próxima ao centro de um quadrado.
- Seleção inteligente por camadas: clicar repetidamente em elementos sobrepostos alterna entre eles de cima para baixo e volta ao topo, respeitando a categoria da ferramenta ativa; a ferramenta Selecionar inclui mídias.
- O ciclo de seleção não tem limite de tempo e é reiniciado ao clicar em outro ponto, arrastar, usar marquee, trocar de ferramenta, desfazer/refazer ou alterar a seleção.
- Shift+clique continua selecionando de forma aditiva e o duplo clique em texto continua abrindo a edição em vez de ciclar.

## v0.8.12

### Notas Canvas

- Todas as ferramentas de desenho agora permitem selecionar, arrastar, redimensionar e rotacionar elementos existentes do mesmo tipo, mantendo a criação em área vazia.
- As ferramentas de forma (retângulo, elipse e losango) foram unificadas em um único botão com submenu acima dele; clicar já ativa a última forma usada e o submenu fecha ao arrastar o canvas ou usar o botão direito.
- Setas agora podem ser curvas, com controles de início, meio e fim, e a caixa de seleção acompanha o desenho em tempo real durante a edição.
- As pontas das setas podem ser grudadas nas bordas de retângulos, elipses e losangos, acompanhando o movimento e o redimensionamento da forma e sendo persistidas no documento.
- O tamanho da fonte passou a ser escolhido por um menu suspenso para cima com tamanhos predefinidos, usando 16 como padrão.
- Nova ferramenta Lock/Unlock ao lado da borracha: arrastar pelo canvas bloqueia ou desbloqueia todos os elementos atingidos, com submenu para escolher o modo e atalhos K/U.
- O menu de contexto agora mantém a ferramenta ativa, funciona em itens já selecionados e mantém apagar, subir e descer disponíveis mesmo para itens bloqueados.
- Borda de seleção e seleção retangular atualizadas com as cores do app, com contorno visível em fundos claros e escuros.

## v0.8.11

### Notas Canvas

- Corrigida a persistência no app desktop da caixa fixa de texto e da formatação em negrito, itálico, sublinhado e riscado.
- A ferramenta Texto agora permite selecionar, arrastar, redimensionar e editar textos existentes com duplo clique.
- Enter quebra linha no texto em vez de confirmar a edição; o foco só é fechado ao clicar fora, o que também desmarca o texto selecionado.
- A altura do texto cresce ao adicionar linhas com Enter e diminui ao removê-las; redimensionar a largura reflui o conteúdo e ajusta a altura.
- Os controles de formatação e tamanho da fonte funcionam durante a edição mantendo o foco e atualizando a área de edição em tempo real.
- A edição acompanha textos rotacionados e o zoom/câmera do Canvas.
- O redimensionamento forçado de textos respeita os limites mínimos e não inverte, pula ou amplia a seleção.
- Apagar todo o conteúdo e digitar novamente preserva o tamanho da caixa e a formatação do texto.

## v0.8.10

### Notas Canvas

- A seleção retangular agora usa coordenadas de mundo corretas com zoom e pan, selecionando textos e elementos corretamente mesmo em retângulos estreitos.
- Gestos de ponteiro no Canvas finalizam a animação de zoom antes de calcular as coordenadas, evitando seleções incorretas ao iniciar uma seleção durante o zoom.
- Redimensionar um texto agora altera apenas a caixa de texto: a fonte mantém o tamanho e o conteúdo se reorganiza para caber na caixa.
- O tamanho da fonte pode ser ajustado pelo controle na barra inferior quando a ferramenta de texto ou um texto está selecionado.
- A edição de texto em caixa agora acompanha a largura e a quebra de linha da caixa.

## v0.8.9

### Notas Canvas

- Abrir uma nota ou canvas no quadro agora responde ao primeiro clique; o pré-carregamento não recria mais o botão da nota.
- O zoom do Canvas de notas avança de 10% em 10% e anima suavemente entre os níveis.
- O zoom dos canvases estático e dinâmico também é animado suavemente, mantendo o ponto sob o cursor.
- O zoom do leitor PDF agora usa uma prévia animada antes da renderização final das páginas.
- As animações de zoom respeitam a preferência de movimento reduzido.

## v0.8.8

### Notas Canvas

- Imagens e mídias bloqueadas agora ignoram clique e seleção, deixando textos e outros elementos sobrepostos serem selecionados normalmente.
- A seleção retangular ignora elementos bloqueados, e bloquear um item remove ele da seleção.
- Imagens bloqueadas continuam acessíveis apenas pelo menu de contexto do botão direito, permitindo desbloquear sem selecionar a imagem.
- A seleção pode ser arrastada a partir de qualquer ponto do retângulo, incluindo espaços vazios entre os itens selecionados.

### Atualizações

- O aplicativo verifica atualizações periodicamente e ao recuperar foco ou visibilidade, sem precisar fechar e abrir.
- A ação Atualizar da bandeja verifica e, se houver versão nova, continua para o download e a instalação no mesmo clique.

## v0.8.7

### Notas Canvas

- Formatação de texto no Canvas com negrito, itálico, sublinhado e tachado.
- Os estilos podem ser aplicados diretamente no texto selecionado ou definidos antes de criar um novo texto.
- Atalhos durante a edição: Ctrl/Cmd+B para negrito, Ctrl/Cmd+I para itálico e Ctrl/Cmd+U para sublinhado.
- A formatação é salva junto com o documento do Canvas e preservada ao redimensionar textos e imagens com desenhos vinculados.
- A barra de ferramentas cresce e encolhe suavemente ao mostrar ou ocultar os controles de formatação de texto, respeitando a preferência de movimento reduzido.

## v0.8.6

### Notas Canvas

- A ferramenta padrão ao abrir uma nota Canvas agora é o cursor de seleção.
- Texto em edição usa a caixa de seleção do Canvas, com input transparente e sem fundo/borda próprios; clicar fora confirma apenas o texto aberto.
- Textos já posicionados podem ter a cor do texto e a cor de fundo alteradas.
- Imagem selecionada usa a mesma caixa tracejada do texto, com 8 alças de redimensionamento e alça de rotação.
- Desenhos sobre uma imagem acompanham movimento, redimensionamento e rotação da imagem.
- Removida a barra inferior de ações da mídia; exclusão voltou ao menu de contexto.
- A borracha não apaga imagens/mídias.
- Botão direito e botão do scroll (meio) arrastam a câmera independentemente da ferramenta; a roda continua controlando o zoom.
- Cursor do mouse acompanha as alças de redimensionamento/rotação.
- Seletor de cor mais próximo da barra de ferramentas.

## v0.8.5

### Notas Canvas

- Texto é criado e salvo desde o primeiro caractere, sem precisar confirmar com Enter.
- Clicar fora do texto confirma apenas o texto aberto, sem abrir outra caixa de texto no mesmo clique.
- Desenhos agora podem ser feitos por cima de imagens e outras mídias.
- Desenhos sobre uma imagem acompanham o movimento e o redimensionamento dela, incluindo posição, tamanho, pontos do traço, espessura e fonte.
- A roda do mouse continua funcionando com imagem selecionada, inclusive sobre os controles da mídia.
- Barra superior responsiva: lados espelhados em telas grandes, Search preenchendo o espaço central e layout em duas linhas preenchendo toda a largura.

## v0.8.4

### Notas Canvas

- A imagem selecionada no canvas agora usa a mesma barra de ações das notas, com deletar, confirmar e redimensionar.
- Clicar na imagem abre os controles de seleção; clicar novamente nela fecha, e arrastar continua movendo.
- A seleção retangular consegue passar e selecionar imagens e outras mídias.
- Removido o botão X da barra superior; a exclusão fica na lixeira da mídia, no menu de contexto e no atalho Delete.

### Mídias

- Imagens idênticas importadas ou coladas são armazenadas uma única vez no vault e reutilizam o mesmo identificador.
- O catálogo Media agrupa referências da mesma imagem e mostra no hover os nomes das notas onde ela aparece, separados por vírgula.
- Aprimorada a colagem com Ctrl+V de imagens, inclusive pela janela Media.

## v0.8.3

### Notas Canvas

- O canvas agora ocupa toda a área da nota, com o título no canto superior direito.
- Ferramentas reorganizadas em barras flutuantes: zoom, histórico e fundo no topo esquerdo; ferramentas e configurações do lápis na parte inferior.
- Arraste o canvas com o botão direito em qualquer ferramenta; o clique simples com o botão direito abre o menu de contexto.
- Removida a ferramenta de mão; o deslocamento fica disponível pelo botão direito, botão do meio, espaço ou no modo de visualização.

## v0.8.2

### Notas Canvas

- Crie notas do tipo Canvas com formas, texto e mídias de imagem, áudio e vídeo.
- Use o menu de contexto para apagar, bloquear/desbloquear e mover elementos entre camadas.
- Notas Canvas são incluídas na busca, catálogos de mídia, links e limpeza, com validação no backend.

## v0.8.1

### Biblioteca de PDFs

- As barras de rolagem do leitor ficam fora da página, alinhadas à borda do painel e à barra lateral.
- Corrigido o desalinhamento da barra horizontal ao chegar ao fim da rolagem.

### Melhorias internas

- Refatorações com testes de comportamento, documentação de paridade entre hosts e endurecimento do CI.

## v0.8.0

### Biblioteca de PDFs

- Avance ou volte entre páginas usando `Shift` + rolagem.

### Melhorias internas

- Reorganizados módulos do desktop e ampliada a cobertura de testes.

## v0.7.9

### Notificações

- Avisos de atualização e erros aparecem em notificações abaixo da busca, com ações para abrir as configurações ou tentar novamente.

### Biblioteca de PDFs

- Refinados o zoom do leitor e os controles de edição de marcações.

## v0.7.8

### Canvas

- Notas agora se empurram em cadeia no layout estático, respeitando notas bloqueadas.

### Biblioteca de PDFs

- Arraste o conteúdo com `Alt` pressionado, amplie com `Ctrl` + rolagem e salte para uma página pelo indicador.
- A ampliação pela rolagem mantém o ponto sob o cursor; o modo de duas páginas permanece disponível conforme o espaço.

## v0.7.7

### Biblioteca de PDFs

- No painel estreito, o botão de fechar permanece alinhado à direita e separado do título do livro.

## v0.7.6

### Biblioteca de PDFs

- Pré-carregamento das páginas vizinhas para agilizar a navegação no leitor.
- Exibição automática de duas páginas lado a lado quando o espaço e o zoom permitem.

## v0.7.5

### Fundos

- Constelação e Matrix passam a ser renderizados pelo Canvas 2D do Asciify Engine.
- Ajustado o mosaico da Constelação para remover as faixas vazias entre as repetições.

### Kanban

- Barra de busca e filtro de prioridade alinhados às lanes.
- Limites de largura do Kanban e do painel de PDFs coordenados para preservar espaço para o painel oposto.

### Biblioteca de PDFs

- Capas da primeira página carregadas sob demanda nos cards.
- O nome do arquivo selecionado é sugerido como título, sem a extensão `.pdf`.
- Ações de renomear e excluir ficam disponíveis pelo card.

## v0.7.4

### Canvas

- Corrigido o recorte vertical de letras nos títulos das notas.

## v0.7.3

### Player lo-fi

- Removida a descoberta dinâmica de estações; o player oferece somente Lush, Salad, Blender e Fluid.
- Os metadados das faixas continuam vindo da SomaFM.

## v0.7.2

### Player lo-fi

- Adicionadas Lush, Salad e Blender como estações SomaFM fixas; os metadados da faixa acompanham o canal selecionado.
- O ícone da bandeja indica música em azul, Pomodoro em vermelho e ambos em roxo; sem atividade, permanece branco.

### Editor

- O menu de contexto das notas permite copiar o texto selecionado.

## v0.7.1

### Editor

- O menu de contexto das notas permite colar, colar sem formatação, localizar o trecho selecionado e pesquisar no Google.
- A colagem de conteúdo HTML preserva formatação compatível, e o texto é normalizado entre plataformas.

### Listas

- Ajustados o posicionamento dos marcadores em listas alinhadas e a quebra do texto ao redor de imagens.

## v0.7.0

### Editor

- Corrigida a exibição do primeiro item de listas posicionadas após headings.

### PDFs

- Os controles da biblioteca e do leitor de PDF agora reproduzem os sons padrão do app.

### Exclusões

- Notas, PDFs, mídias e vaults agora usam o mesmo diálogo integrado de confirmação de exclusão.

## v0.6.9

### Notas

- A leitura da nota começa no clique e acontece em paralelo ao salvamento atual, reduzindo a espera para abrir documentos.

### PDFs

- O leitor preserva página, zoom e rolagem ao fechar o painel, mantém o PDF carregado até voltar à biblioteca e recentraliza a rolagem horizontal ao alterar o zoom.
- A exclusão de PDFs agora usa a confirmação integrada ao app.

### Organização

- Cartões do Kanban mostram prioridade e dias até o vencimento; edição e exclusão ficam nos detalhes do cartão.
- Ajustes visuais no seletor de vaults e no catálogo de mídia.

## v0.6.8

### Windows

- Corrigido o carregamento de imagens nos vaults.

## v0.6.7

### PDFs

- Importe e organize PDFs em cada vault, retome a leitura da última página e salve destaques no documento.

### Mídia e Windows

- A exclusão de mídia compartilhada considera os vaults que ainda a utilizam.
- Corrigido o carregamento de imagens no Tauri para Windows.

## v0.6.6

### IA

- O Chat pode consultar o Kanban do vault ativo em modo somente leitura e listar notas recentes sem carregar o conteúdo delas.

## v0.6.5

### Editor

- A seleção das sugestões de links entre notas é preservada quando a lista atualiza ou o cursor é medido novamente.

## v0.6.4

### Kanban

- Durante o arraste, o cursor fica oculto e o cartão continua visível junto ao ponteiro.
- O modo expandido reserva espaço para a barra de rolagem.

## v0.6.3

### Kanban

- Cartões agora aceitam prioridade, etiquetas, prazo e vínculo com uma nota; limites WIP por coluna ajudam a acompanhar o fluxo sem bloquear movimentações.
- O painel se adapta melhor à largura disponível, preserva seu tamanho entre sessões e mantém os dados antigos compatíveis durante a migração.

### IA e estudos

- Autorizações de ferramentas de IA e solicitações de vínculo entre notas ficam mais restritas e resilientes; o contexto de estudos foi aprimorado.

### Preferências e janelas

- Atalhos de ações podem ser configurados nas Preferências, com validação de conflitos.
- A bandeja acompanha o estado da janela, do Pomodoro e da música; os controles de visibilidade e os painéis receberam ajustes para Electron e Tauri.

## v0.6.2

### Vaults

- A lista de vaults ganhou ações de contexto e um visual alinhado aos demais itens; as métricas exibidas acompanham o vault selecionado sem reaproveitar resultados obsoletos.
- Com um vault ativo, é possível alternar para outros painéis sem perder o acesso ao seletor de vaults.

### Preferências

- A opção para silenciar música durante as pausas do Pomodoro foi movida para Preferências; o modal agora mantém altura fixa de 450 px entre categorias.

## v0.6.1

### Aparência

- O raio das janelas restauradas passa a ser 8 px. Janelas maximizadas ou que ocupam toda a largura ou altura da área útil ficam com cantos quadrados.

## v0.6.0

### Canvas

- Bloquear e desbloquear a posição das notas selecionadas com um atalho configurável nas preferências.

### Pomodoro e música

- A configuração para silenciar música durante as pausas fica junto ao rádio e ganhou um checkbox redesenhado.

### Aparência

- Cantos arredondados nas janelas desktop com transparência para evitar vazamento no contorno.

## v0.5.9

### Estudos

- A biblioteca de estudos conclui o carregamento mesmo quando o evento final chega depois da resposta do comando, evitando manter as ações desativadas.

### Bandeja

- Sair pela bandeja espera o fechamento do menu nativo sem reabrir a janela no Linux e no Windows.

### Site

- Os downloads de Windows, Ubuntu e Fedora agora têm links diretos e nomes estáveis nas releases.

## v0.5.8

### Bandeja e atualizações

- Sair pela bandeja tenta salvar as alterações pendentes e encerra o aplicativo.
- Atualizações Tauri reiniciam o aplicativo após a instalação; o manifesto usa o nome publicado do pacote NSIS, corrigindo o download no Windows.

### Canvas

- Removido o layout Arquivo. Preferências antigas passam para Dinâmico sem apagar os dados de organização já salvos; o Kanban continua oculto em produção.

## v0.5.7

### Aplicativo

- Abrir o Ômega Notes novamente agora traz a janela existente para frente no host Tauri, evitando instâncias duplicadas.
- O Kanban fica disponível apenas durante o desenvolvimento, e a edição dos cartões usa um botão de salvar com ícone.

## v0.5.6

### Notas e vaults

- A troca de vault cancela leituras antigas sem travar o carregamento do vault seguinte; a sincronização externa e a recuperação de notas lidam melhor com cancelamentos e alterações concorrentes.
- Ações de desfazer texto não reaplicam histórico obsoleto após uma edição externa, e o terminal restaura suas dimensões ao reconectar.

### Organização

- O Arquivo e o Kanban preservam os dados existentes quando a leitura falha e permitem tentar novamente.
- O Canvas mantém as presilhas alinhadas aos fios e melhora a restauração do histórico por vault.

### Pomodoro, estudos e áudio

- O timer Pomodoro permite tentar novamente após falhas; o progresso de estudos é salvo e retomado com mais segurança.
- A reprodução lo-fi cancela fluxos antigos ao parar ou trocar de estação e lida melhor com streams interrompidos.

## v0.5.5

### Correções

- O Canvas Estático preserva as posições salvas enquanto o vault carrega e evita descartar a organização se o carregamento falhar.

## v0.5.4

### Canvas

- Notas no layout Estático podem ser bloqueadas individualmente ou em grupo para mantê-las fixas enquanto as demais evitam sobreposição; conexões numerosas se compactam pela lateral da nota.

## v0.5.3

### Pomodoro e música

- O rádio lo-fi pode ser silenciado nas pausas curtas e longas do Pomodoro, com retorno automático ao foco; o alarme também silencia o rádio temporariamente.
- Ao terminar um ciclo de foco, o aplicativo traz a janela de volta se ela estiver escondida na bandeja.

### Aparência

- Controle de intensidade dos fundos animados e melhor alinhamento da chuva de código durante a abertura de painéis.
- A opção de inicialização agora se chama “Centralizar câmera” e altera apenas o enquadramento, não as posições das notas.

### Site

- Vídeo de demonstração reencodado em 1080p, reduzindo o tamanho do arquivo.

## v0.5.2

### Canvas

- Crie, edite, mova e desfaça alterações em presilhas para organizar os fios; as conexões passam pela presilha mais próxima.

### Música e estudos

- Rádio lo-fi com estações alternativas, controles no painel Pomodoro e na bandeja, e áudio integrado ao volume das mídias das notas.
- Ajustes no painel Pomodoro e nos fluxos do catálogo e da importação de mídias, incluindo prévias de vídeo pelo ponto médio.

### Atualizações

- O Electron reabre o aplicativo ao concluir a instalação de uma atualização.

### Site

- Demonstrações animadas para os cards de recursos, incluindo canvas, edição de notas, vínculos, Kanban, mídias, Chat com IA e vault local.

## v0.5.1

### Correções

- O seletor de vault no centro da barra não inicia mais o arrasto da janela.

## v0.5.0

### Conversa com IA

- A aplicação de vínculos entre notas se recupera de conflitos de edição relendo as notas e recalculando os trechos antes de tentar novamente, com limite de três tentativas e sem expor erros técnicos na conversa.

### Notas e mídias

- Notas aceitam imagens, GIFs, áudio e vídeo.
- O desktop aceita áudio `aac`, `flac`, `m4a`, `mp3`, `oga`, `ogg`, `opus` e `wav`, e vídeo `mp4`, `ogv` e `webm`.
- O catálogo compartilhado encontra mídias de outras notas sem carregar todos os documentos completos; os itens podem ser reposicionados e as contagens são separadas por vault.
- O backend mantém cópias gerenciadas em `audios/` e `videos/` e transmite os arquivos localmente para os players, sem transcodificação.
- Notas e mídias antigas são preservadas; a limpeza remove somente arquivos sem referências em notas, backups, journals de renomeação, recuperação ou notas excluídas.

### Janela e interface

- A barra personalizada permite arrastar, redimensionar pelas bordas e maximizar com duplo clique.
- O fundo nativo acompanha o canvas durante o redimensionamento da janela.
- O painel Pomodoro e a lista de tarefas receberam ajustes de interação e apresentação.

## v0.4.9

### Arquivo e organização

- O modo Arquivo e o painel Pomodoro com To Do independente ficam disponíveis nas versões de produção.
- O Kanban conclui salvamentos pendentes antes de fechar o aplicativo.
- Falhas ao salvar a organização do modo Arquivo agora são informadas e podem ser tentadas novamente.

### Notas e mídias

- O catálogo encontra mídias de outras notas sem carregar os documentos completos, incluindo imagens, áudios e vídeos.
- Falhas ao carregar o catálogo de mídias agora mostram uma opção para tentar novamente.

### Qualidade e documentação

- Documentação reorganizada por feature, com páginas de arquitetura e desenvolvimento.
- Workflow de qualidade e testes de regressão adicionados para Kanban, Arquivo, preferências, catálogo de mídias e recursos de produção.

## v0.4.8

### Pomodoro e tarefas

- Novo painel Pomodoro com ciclos de foco e pausa configuráveis e uma lista To Do independente, salva por vault.
- O timer mantém o andamento ao ocultar a janela e restaura o estado salvo ao reabrir o aplicativo.
- A bandeja do sistema permite mostrar ou ocultar o aplicativo e controlar o Pomodoro.

### Métodos de estudo

- A seleção de fontes filtra notas sem conteúdo suficiente antes do sorteio e considera referências encadeadas até três níveis antes de enviar o pedido à IA.
- O índice de notas registra as métricas de texto usadas nessa filtragem.

### Integrações e interface

- A sessão da CLI continua ativa quando o painel é ocultado, e o histórico do terminal reaparece ao abri-lo novamente.
- No Windows, a execução das CLIs usa a chamada direta do programa, e a detecção do OpenCode inclui outro pacote v2 antes do fallback v1.
- Painéis e diálogos preservam o estado ao alternar entre eles.

## v0.4.7

### Organização

- A visualização Arquivo apresenta notas e pastas em colunas encadeadas, permite criar pastas aninhadas e reorganizar itens por arraste.
- Kanban vertical por vault, com cinco etapas. Cartões podem ser criados, editados, movidos e reorganizados; as datas registram a criação e a mudança de etapa.
- Títulos repetidos de notas são aceitos e recebem sufixos numerados na interface.

### Integrações de IA

- No Windows, a detecção procura primeiro a CLI v2 do OpenCode e tenta a v1 como fallback.

## v0.4.6

### Estudos

- Os limites de quantidade, vidas e tempo aceitam "Infinito"; quantidade infinita inclui todos os itens salvos na prática.
- É possível encerrar uma prática antes de responder todos os itens. Avaliações de respostas em andamento terminam antes da exibição do resultado parcial.
- A biblioteca de questões e cards ganhou busca sem distinção de acentos e paginação de oito itens.
- O Questionário centraliza o conteúdo quando ele cabe e usa rolagem responsiva em janelas menores, mantendo cabeçalho e ações visíveis.

## v0.4.5

### Estudos

- Questões e cards gerados são salvos como itens individuais. A pessoa escolhe quando gerar cada item e monta a própria prática selecionando quantos quer responder.
- A geração contínua pode ser ligada ou desligada durante o processo. Cada nova questão é gerada em uma chamada separada, com até três tentativas quando falta conteúdo.
- O estudo prioriza itens errados, mantém progresso por item e mostra revisão de erros no método inteiro. O temporizador estima o tempo usando até as dez últimas gerações de cada método.
- O contexto para a IA identifica seções por títulos e tabelas, resume notas extensas e desconsidera imagens, vídeos e áudios ao preparar conteúdo para estudo.

### Notas e ferramentas de IA

- Leituras de notas extensas podem ser direcionadas a seções e tabelas, com resumos reutilizáveis e limites de leitura para reduzir o contexto enviado à IA.
- Operações de leitura, edição e renomeação de notas coordenam alterações concorrentes e detectam mudanças externas com mais segurança.
- A busca e as referências a notas foram aprimoradas, e o carregamento de recursos de IA passa a ocorrer sob demanda.

### Interface e compatibilidade

- Atalhos de busca configuráveis e configurações reorganizadas, com a versão do aplicativo na seção de preferências.
- Em NVIDIA proprietária + Wayland, o aplicativo desativa o renderer DMA-BUF do WebKitGTK antes de inicializar a janela; as animações da interface permanecem ativas.
- Removido o código e as dependências da exportação PDF que estava desativada.

## v0.4.4

### Estudos com IA

- Cada método de estudo guarda o tempo das últimas dez gerações concluídas no modo normal e usa a média para estimar a duração da próxima geração. O indicador mostra uma contagem regressiva dentro do anel e continua em 00:00 caso a geração ultrapasse a média; sem histórico, o anel gira e o relógio mostra `--:--`.

## v0.4.3

### Confiabilidade e armazenamento

- Criação, renomeação e exclusão de notas e vaults agora coordenam operações concorrentes e recuperam operações interrompidas.
- Leituras e alterações pesadas de arquivos saíram da thread assíncrona do Tauri; detecção de alterações externas compara também o conteúdo das notas.
- O catálogo de mídias permite remover arquivos órfãos com confirmação, verificando notas, backups e itens na lixeira.
- O servidor local de mídia limita conexões, tempo de leitura e tamanho de cabeçalhos.

### Ferramentas de IA

- Chamadas MCP reutilizam a biblioteca e o grafo de conexões em cache, com invalidação após mudanças locais ou externas.
- Estudos serializam o acesso aos arquivos e executam operações de armazenamento fora da thread principal.
- O Antigravity deixa de receber o hook de execução do Omega; configurações antigas de hooks são removidas ao conectar, evitando a falha de codificação associada ao hook no Windows.

## v0.4.2

### Integrações com IA

- Claude e Antigravity passam a reutilizar um processo de streaming durante a conversa, evitando iniciar o CLI a cada mensagem.
- OpenCode v2 usa um servidor persistente e eventos em streaming, reutilizando a sessão do Chat entre mensagens.
- Cancelamento e encerramento das solicitações acompanham as sessões persistentes dos provedores.

### Chat e correções

- Texto das mensagens enviadas e das respostas da IA pode ser selecionado e copiado no Chat.
- Ajustada a chamada dos hooks do Antigravity no Windows para evitar falhas com executáveis entre aspas e solicitar UTF-8 à shell quando disponível. Falhas de codificação do CLI recebem uma mensagem específica.

## v0.4.1

### Correções

- Normalizados os caminhos das pastas de notas e backups ao ativar o vault. No Windows, caminhos comuns e caminhos com prefixo estendido deixam de ser interpretados como vaults diferentes, corrigindo o bloqueio de carregamento e salvamento que também podia impedir apagar notas.
- Erros de vault passam a identificar a causa e a operação: vault não ativo ou ausente, pasta inacessível, caminho inválido, carregamento, salvamento, envio de mensagens, preparação e validação de estudos, aplicação e desfazer de links.
- Contextos de estudo e conversas vinculados a outra pasta são distinguidos de uma mudança do vault ativo ou da conexão com a IA.
- Mensagens em português e inglês na conexão com IA, no terminal do Gambiarra e no aviso de carregamento das notas.

## v0.4.0

### Integração com IA

- Antigravity CLI disponível como provedor, com detecção da instalação, autenticação existente, seleção de modelos, Chat em streaming e ferramentas MCP do vault. Os cinco métodos de estudo também usam esse provedor.
- Controles de modelo, raciocínio e velocidade posicionados acima do campo de mensagem, conforme os recursos de cada provedor.

### Modo Gambiarra — experimental e não confiável

- Com Recursos de IA desativados, segurar o controle por cinco segundos ativa o modo Gambiarra. A preferência permanece salva ao reabrir o aplicativo.
- O Chat passa a abrir um terminal interativo na raiz do vault. Na primeira abertura, escolha Codex, Claude, OpenCode ou Antigravity; opções sem CLI instalado ficam desativadas.
- Fechar a lateral preserva o terminal. Sair normalmente do CLI fecha a lateral; reabrir retoma a conversa vinculada ao vault e ao provedor. Falhas permitem reiniciar o terminal.
- Conversas vinculadas por ID, mantendo o histórico no armazenamento do próprio CLI. Trocar de vault, desligar o modo ou sair do aplicativo encerra o terminal.
- Manual AGENTS.md gerenciado na raiz do vault, com procedimentos para localizar, criar, editar, conectar e arquivar notas, além dos formatos e limites dos estudos. Desativar o modo remove as instruções gerenciadas e preserva instruções próprias do usuário.
- Os cinco métodos de estudo usam pedidos em arquivos: copie o pedido para o CLI, aguarde a resposta e confirme para voltar ao estudo. O aplicativo valida o material e mantém as sessões, avaliações em fila e relatórios.
- Terminal com redimensionamento sincronizado, controle do fluxo de saída, foco automático e atalhos próprios preservados. Botão de copiar acima e Confirmar no rodapé.

### Notas e confiabilidade

- Alterações externas nas notas são sincronizadas no Gambiarra. Trocar de vault relê os arquivos.
- Salvamentos com versão desatualizada são bloqueados, com opções para carregar a versão do arquivo ou guardar a edição local como nova nota.
- Corrigidas leituras externas atrasadas que podiam reaplicar uma versão anterior após salvar. Resolver conflitos preserva as edições feitas durante a operação.
- Aberturas e fechamentos do terminal são executados em sequência. Desligar o modo invalida aberturas pendentes também no backend.
- Respostas de estudo no Gambiarra aceitam o JSON da tarefa ou o envelope do pedido, mantendo a validação de IDs e conteúdo. O último retorno é preservado para diagnóstico.
- Links das fontes de estudo funcionam também no Gambiarra.

### Site

- Guia de ativação do modo Gambiarra, identificado como experimental e não confiável, com requisitos de instalação e autenticação dos CLIs.

## v0.3.9

### Estudos com IA

- Barra Estudar no modo leitura com cinco métodos: Memorização, Questionário, Redação, Lacunas e Correção. Os exercícios usam a IA conectada no Chat e ficam disponíveis com Recursos de IA ativados.
- Memorização com cartas, avaliações Fácil/Médio/Difícil e revisão espaçada. Questionário com alternativas; Redação com respostas nas próprias palavras; Lacunas com correção por significado; Correção com trechos incorretos para identificar.
- Na nota aberta, a geração mantém esse assunto como foco e inclui suas referências diretas. No canvas, sorteia uma nota com conteúdo por exercício. Conteúdo insuficiente permite buscar outras notas em até três rodadas; no modo Nicho, o apoio prioriza notas relacionadas ao foco original.
- Quantidade, tempo por pergunta e vidas configuráveis, com preferências lembradas por método. Nota aleatória permanece disponível sem depender de IA.
- Materiais salvos como sessões por data e hora, com taxa de acerto, revisão de erros, revisão de cartas pendentes e opção de limpar o progresso sem apagar o material. Redação e Lacunas incluem relatórios com explicações e fontes clicáveis.
- Redação e Lacunas avaliam respostas em fila enquanto o estudante continua nas próximas questões. Paráfrases, siglas e traduções equivalentes são aceitas; o relatório mostra os resultados individuais das lacunas.
- Fechar um estudo preserva a tela, as respostas e o cronômetro pausado. Gerações e avaliações continuam em segundo plano; Cancelar/Home interrompe as tarefas pendentes. Cada método conserva seu próprio estado.
- O aviso de IA ocupada identifica o método ou o Chat responsável pela solicitação em andamento.

### Integração com IA e armazenamento

- Estudos usam tarefas independentes do histórico do Chat, com fontes preparadas pelo aplicativo, leitura paginada e autorização restrita ao vault e à solicitação atual.
- Geração em lotes de até cinco exercícios, com recuperação dos itens ausentes ou inválidos sem refazer os já aprovados. A sessão só começa depois de completar a quantidade solicitada.
- Fontes inalteradas são reutilizadas nas avaliações. Alterações ou exclusões das fontes impedem aceitar uma correção desatualizada; falhas técnicas permitem tentar novamente sem descontar vidas.
- Sessões armazenadas em arquivos individuais por método, com leitura de resumos e carregamento do material ao abrir. Leitura e gravação executadas fora da thread principal, com carregamento progressivo e proteção contra resultados de outro vault.
- Falhas de geração e avaliação preservam o motivo informado pelo provedor; relatórios grandes deixam de ser limitados pelo tamanho reservado às respostas da IA.
- Corrigida a desativação de MCPs externos no Codex, evitando entradas sem transporte válido. Erros distinguem limites de uso, contexto, conexão e rejeição da solicitação.
- Corrigida a limpeza de tarefas do Codex quando o vault muda durante a criação da thread. Ferramentas de estudo ficam separadas do catálogo do Chat, incluindo as permissões do Claude.

### Interface e preferências

- O último modo de leitura ou escrita é restaurado ao reabrir o aplicativo. O preview temporário com Alt não altera essa preferência.
- Modais respeitam o espaço da barra da janela.
- Tooltips na barra de ferramentas e ajustes nos dropdowns dos estudos.

## v0.3.8

### Notas e canvas

- A lista de vaults permite arrastar pelo nome para reorganizar a ordem, que permanece salva ao reabrir o aplicativo.
- Botão de apagar na barra de edição; notas com texto ou mídia pedem confirmação, e notas vazias são apagadas diretamente.
- Posições e câmera do canvas passam a ser armazenadas separadamente por vault e modo. A organização anterior, que era global, não é migrada; cada vault inicia sua própria organização.
- Desfazer uma exclusão feita dentro da nota recupera a posição anterior no canvas, incluindo o modo dinâmico.
- Carregamentos antigos do histórico não alteram os erros ou o bloqueio de operações de outro vault.
- Corrigida a recuperação de autosave após falhas para preservar as edições mais recentes.
- Referências em código não criam conexões no canvas; zoom inválido no armazenamento é descartado.

## v0.3.7

### Correções

- Corrigida a detecção do OpenCode instalado pelo npm no Windows, reconhecendo o executável nativo do pacote sem depender do Node no PATH.
- A busca por instalações npm também considera os prefixos presentes no PATH, além de `%APPDATA%\npm`.

## v0.3.6

### Chat e vínculos com IA

- A IA recebe o ID e o título da nota aberta em cada mensagem, ou a indicação de que o usuário está no canvas. Esse contexto é usado quando o pedido não especifica outra nota, mantendo a consulta às demais notas do mesmo vault.
- Ferramenta restrita para aplicar vínculos entre menções e notas existentes, incluindo autorreferências, com preservação do texto. Aliases são usados apenas quando o trecho difere do título do destino.
- Validação de revisão, trechos exatos e destinos, com aplicação pela fila de salvamento do aplicativo para evitar sobrescrever edições concorrentes. Código, URLs e links existentes são protegidos na inserção.
- Ícone discreto de desfazer na resposta que aplicou os vínculos. Se os blocos afetados tiverem sido editados, o botão solicita à IA uma nova análise para remover os vínculos preservando as alterações posteriores.
- Pedidos automáticos de desfazer aparecem no Chat como uma mensagem curta e traduzida: “Pedido de desfazer”. O pedido completo continua disponível para a IA e o rascunho é preservado.

### Busca e edição

- Referências a notas apagadas preservam o último título conhecido, com armazenamento por vault e reaproveitamento do histórico de exclusões. O destino por ID é mantido para restaurar o vínculo se a nota voltar.
- Ctrl + F abre e fecha a busca dentro da nota, no espaço da subbarra inferior, com contador, destaques e setas para navegar pelas ocorrências. Funciona em edição e leitura; outras subbarras têm prioridade enquanto abertas.
- Enter e Shift + Enter avançam ou voltam entre os resultados. Escape fecha a busca. A busca exibe até 1.000 ocorrências, com indicação quando esse limite é atingido.
- Ctrl + P foca a busca de notas na barra superior e seleciona o texto existente, tanto no canvas quanto nas notas.
- Botão de vínculo da barra de edição passa a remover a marcação de links já selecionados, preservando o alias quando existir, em vez de criar colchetes aninhados.

## v0.3.5

### Navegação e desempenho

- Histórico das setas à esquerda da busca passa a guardar apenas notas, separado por vault. Os botões ficam desativados no canvas.
- O botão à direita continua alternando entre canvas e última nota, preservando o histórico de voltar e avançar.
- Removidas as animações de entrada e saída entre notas e canvas para evitar lentidão em janelas grandes no Linux. As demais animações da interface continuam disponíveis.
- Removida a ocultação temporária da scrollbar durante a navegação.

## v0.3.4

### Navegação

- Animação de zoom em direção à nota ao abrir pelo canvas estático ou dinâmico, com afastamento ao voltar ao canvas e preservação da posição da câmera.
- Scrollbars ficam ocultas durante a transição e reaparecem ao terminar, sem alterar a posição da rolagem.
- Animações respeitam a preferência de movimento reduzido do sistema. A simulação do canvas dinâmico fica pausada durante a transição.

## v0.3.3

### Chat e ferramentas de IA

- Catálogo com dez ferramentas de consulta: listagem, busca com trechos encontrados, leitura individual ou em lote, conexões de entrada e saída, panorama do vault, sumário, leitura por seção, referências sem destino e caminhos entre notas.
- Consultas mantêm o isolamento por vault, com validação dos argumentos, paginação, limites de leitura e indicação de arquivos ilegíveis. As ferramentas são somente de leitura.
- Ferramentas devolvem referências `[[ID]]` prontas para copiar. Instruções compartilhadas dos três provedores orientam usar links também em listas e confirmações, em vez de apenas nomes em negrito.
- Permissões do Claude e do OpenCode acompanham automaticamente o catálogo de ferramentas.

### Navegação

- Setas de voltar e avançar à esquerda da busca, com histórico de canvas e notas separado por vault durante a sessão. Notas apagadas são ignoradas; abrir outro destino depois de voltar descarta o caminho de avanço.
- Botão de alternar entre canvas e última nota movido para a direita da alternância de leitura/edição, com seta para cima ou para baixo conforme o destino.

## v0.3.2

### Correções

- Links internos mostram o título da nota no editor, mantendo o vínculo por ID no arquivo, inclusive ao criar uma nota a partir de um link inexistente. Apelidos e conteúdo de código são preservados.
- Importações de mídia deixam de inserir conteúdo quando a nota de origem é fechada ou deixa de estar em edição; lotes interrompidos não continuam importando os arquivos seguintes.
- A conclusão do salvamento aguarda também operações adicionadas à fila enquanto uma gravação anterior estava em andamento.
- No modo navegador, falhas de leitura das notas são informadas e impedem sobrescrever a biblioteca como se estivesse vazia.
- O índice de nomes usado para editar links internos é reaproveitado quando apenas o conteúdo das notas muda. Títulos com delimitadores de código mantêm a referência por ID para evitar uma conversão ambígua.

### Desempenho do canvas dinâmico

- Repulsão entre notas calcula cada par uma única vez, com grade numérica e menos alocações durante a simulação.
- Conexões são desenhadas em três grupos SVG, com renderização apenas das notas e conexões próximas da área visível. A nota arrastada permanece montada mesmo fora dessa área.
- Arraste e movimento da câmera agrupam atualizações por frame. Alterar apenas a ordem da lista de notas não reinicia a simulação, que deixa de consumir frames quando está estabilizada.

## v0.3.1

### Sons e interface

- Efeitos sonoros de bolha/pingo ao criar, restaurar e excluir notas, além de sons de clique nos controles e de digitação nos campos de texto, nas notas, nas tabelas e no Chat.
- Controle de volume dos efeitos nas configurações, com barra de dez blocos. A escolha permanece ao reabrir o aplicativo; volume zero silencia os efeitos.
- Uma nova solicitação do mesmo som interrompe e reinicia a reprodução anterior, sem fila, limite de três reproduções ou intervalo mínimo entre pedidos.
- Interações sonoras são emitidas pelos próprios componentes e pelas ações de criação/exclusão, com sons dessas operações após a conclusão com sucesso.
- Processador fixo de áudio mantém os efeitos em memória e recebe comandos de reprodução, com suavização nas interrupções e proteção dos picos contra distorção.

### Limitações conhecidas

- A estabilidade do áudio durante digitação prolongada no Fedora ainda precisa ser confirmada com o processador final. As verificações de compilação não validam a saída de som no dispositivo.

## v0.3.0

### Chat com IA

- Claude valida a versão mínima do CLI (2.1.248), distingue erros de autenticação, cobrança e limites, preserva os detalhes das falhas e evita exibi-los como respostas da IA. Falhas explícitas ao conectar às ferramentas de notas interrompem a solicitação com um aviso próprio. A descoberta do executável reconhece também o pacote nativo das instalações npm no Windows.
- Atalho configurável do Chat abaixo de Recursos de IA, visível quando Recursos de IA está ativado. O padrão é Ctrl+J e a escolha permanece ao desativar e reativar o recurso. Ctrl+A continua selecionando todo o texto. Ao abrir, o campo de mensagem recebe foco quando disponível; ao fechar, o foco não é restaurado na nota.

### Limitações conhecidas

- A integração com Claude ainda precisa de validação de uma conversa autenticada e da conexão MCP em um ambiente real. A revisão e os testes isolados não cobrem essa etapa.

## v0.2.9

### Chat com IA

- Integração com OpenCode atualizada para a CLI v2, corrigindo falhas no envio e o aviso incorreto que pedia atualizar uma CLI já compatível.
- Seletor de modelos do OpenCode mostra Go e os modelos do Zen, ocultando os modelos gratuitos da categoria OpenCode e a opção Default artificial.
- No OpenCode, o topo do Chat mostra apenas o modelo, com CustomScrollbar no dropdown e altura ajustada ao espaço disponível.
- A tela Conectar IA verifica os CLIs instalados e desativa os provedores não encontrados. No Linux, também confere permissão de execução.
- Erros distinguem falhas do CLI, autenticação, acesso ao modelo, assinatura Go exigida, saldo, cobrança, limites de uso e problemas de rede ou do serviço. O motivo original é mostrado com credenciais comuns ocultadas, sem ser salvo no histórico. Erros genéricos de acesso não são tratados como prova de assinatura ausente.
- Corrigido o recebimento de respostas do OpenCode em partes. Falhas ao atualizar o catálogo descartam modelos antigos, e falhas de limpeza da sessão não escondem o erro original da solicitação.
- Sessões do OpenCode usam configuração isolada por vault; o registro de limpeza é mantido quando a exclusão falha para permitir uma nova tentativa antes do próximo envio.

## v0.2.8

### Chat com IA

- Suporte ao Claude Code e ao OpenCode pelos CLIs instalados, com conexão pelo Chat, histórico separado por provedor e vault e reconexão ao último provedor escolhido.
- Claude e OpenCode consultam notas pelas ferramentas do Ômega Notes via MCP, com referências por ID e acesso restrito ao vault ativo.
- Respostas podem ser interrompidas; os processos são encerrados ao desativar Recursos de IA. As opções de modelo e pensamento respeitam o adaptador escolhido.
- Para escolher outra IA, desative e ative novamente Recursos de IA nas configurações. O cabeçalho do Chat mantém apenas o título e o botão de fechar.
- Avisos de erro aparecem acima da linha inferior do Chat e desaparecem após três segundos; uma nova ocorrência reinicia o tempo.

### Interface

- A janela principal passa a conter o transbordamento do layout, evitando barras de rolagem nativas no canvas.

### Site

- Página de divulgação apresenta os canvases, a edição de texto, links, mídias e as integrações de IA. O guia inclui colagem de URLs, destaque de código, atalhos de Tab e configuração dos CLIs.

## v0.2.7

### Notas e chat com IA

- Corrigida a inicialização TLS da busca de títulos de URLs, evitando o encerramento da tarefa ao colar links.
- Colar uma URL nas notas ou nas células de tabelas busca o título da página e cria um link com esse nome. Em caso de falha, a URL é preservada; respostas atrasadas respeitam alterações no texto.
- Envolver vários parágrafos em `[[ ]]` preserva seus alinhamentos individuais, inclusive ao desfazer e refazer.
- Tab insere quatro espaços nas notas ou indenta as linhas selecionadas; Shift+Tab remove um nível, com suporte a desfazer/refazer.
- Blocos de código com linguagem após as crases recebem destaque de sintaxe em leitura, na prévia com Alt e no chat, com cores para os temas claro e escuro.
- Negrito, itálico, texto riscado e marca-texto agrupados numa subbarra de formatação, como os títulos H1–H6.
- Ícone de link na barra de edição insere `[[]]` ou envolve a seleção em `[[texto]]`, incluindo células de tabelas, com suporte a desfazer/refazer.
- Selecionar um texto na nota e digitar `[[` envolve a seleção em `[[texto]]`, preservando o conteúdo e deixando o cursor antes dos colchetes de fechamento.
- Links externos aceitam nomes personalizados, como `[GitHub](https://github.com)`, exibindo apenas o nome clicável na leitura, na prévia com Alt, nas tabelas e no chat.

## v0.2.6

### Canvas

- Ctrl+Z desfaz exclusões, criações e movimentos manuais nos canvases Estático e Dinâmico. Ctrl+Shift+Z e Ctrl+Y refazem as ações, com histórico separado por vault.
- Até 100 notas excluídas mais recentemente são preservadas para recuperação, mantendo IDs, conteúdo e mídias. As exclusões também podem ser desfeitas após reabrir o aplicativo; o histórico de posições pertence à sessão atual.

### Chat com IA

- Notas apagadas mantêm o último título conhecido nas referências do histórico, sem exibir o ID nem permitir abrir uma nota inexistente. Restaurar a nota reativa o link; nomes personalizados são preservados.
- Referências do chat passam a ser armazenadas pelo ID da nota, mantendo o destino após renomear. Links sem nome personalizado exibem o título atual; nomes de exibição continuam disponíveis.

### Notas

- Recuperação de gravações interrompidas usa os arquivos `.temp` quando o arquivo principal está ausente.
- Renomear uma nota preserva referências escritas como exemplo dentro de código em linha e em blocos.
- Código em linha preserva crases incompletas e delimitadores de formatação dentro do conteúdo literal.
- Corrigida a preservação de barras invertidas, pipes e referências incompletas ao editar células de tabelas.
- Adicionar uma linha com o cabeçalho selecionado insere a linha logo abaixo dele.
- A renderização acompanha alterações no tipo do bloco e nos marcadores de listas.
- Lista com marcadores disponível por ícone na barra, com estrutura de lista, indentação das linhas e conversão entre listas com marcadores, numeradas e de tarefas.
- A barra de edição inclui ícones para listas numeradas, citações, código em linha e em bloco, texto riscado, marca-texto e listas de tarefas. Os controles aplicam a formatação à seleção e usam o histórico de desfazer/refazer.
- Clicar em uma referência por nome que ainda não existe cria e abre a nota no vault atual. A referência de origem passa a usar o ID da nota, preservando nomes de exibição como `[[nota|apelido]]`.
- Corrigida a navegação com as setas entre linhas vazias: o cursor mantém a posição visual correta, sem saltar para o topo da nota.
- Listas numeradas, citações com `>`, código entre crases e blocos cercados por três crases, texto riscado com `~~texto~~` e marca-texto com `==texto==`. A formatação aparece na leitura, na prévia com Alt e no chat; código é exibido literalmente.
- Listas de tarefas com `- []` ou `- [ ]` para pendentes e `- [x]` para concluídas. Em leitura, clicar no checkbox atualiza a nota, com salvamento automático e histórico de desfazer/refazer. O chat também exibe a marcação.
- Apagar linhas vazias acima de uma tabela permite que ela suba, preservando seu conteúdo e a quebra de linha necessária para separar o texto anterior.
- É possível posicionar o cursor e inserir texto ou linhas antes de uma tabela no início da nota, inclusive quando ela é criada em uma nota vazia.
- Tabelas são protegidas contra exclusão pelo Backspace/Delete no texto e possuem um botão de lixeira nos controles; a exclusão pode ser desfeita com Ctrl+Z.
- Tabelas renderizadas também na edição, com células editáveis e controles abaixo para adicionar/remover linhas e colunas. As alterações usam o salvamento automático e o histórico de desfazer/refazer da nota.
- Tabelas em Markdown, com botão de inserção na barra de edição e visualização em leitura, na prévia com Alt e no chat. As células aceitam negrito, itálico e referências a notas, incluindo nomes de exibição.
- Histórico de desfazer e refazer para texto, formatação e alinhamento dos parágrafos, com Ctrl+Z, Ctrl+Shift+Z e Ctrl+Y. Digitação contínua é agrupada; cursor e rolagem são restaurados junto com a alteração.

### Site

- Guia de primeiros passos, formatação, tabelas, referências, atalhos e uso do chat com IA.
- Vídeo de demonstração com reprodução automática sem som, repetição e controles ocultados quando o mouse sai ou fica parado.

## v0.2.5

### Notas

- Modais só fecham pelo fundo quando o clique começa e termina fora do conteúdo. Arrastar uma seleção de texto para fora não fecha mais o modal.
- Linhas iniciadas com hífen de lista (`- `) aparecem com uma bolinha em leitura e na prévia, mantendo o texto original na edição. A formatação também se aplica às mensagens do chat.
- A prévia temporária de leitura agora usa Alt em vez de Ctrl, preservando cursor e rolagem ao soltar a tecla. Alt também mantém a rolagem acelerada dentro das notas.

## v0.2.4

### Chat com IA

- Mensagens do chat exibem negrito, itálico, títulos de H1 a H6 e separadores com a mesma formatação das notas, preservando as referências clicáveis.

### Notas

- Segurar Alt ao rolar dentro de uma nota aumenta o deslocamento em três vezes.

## v0.2.3

### Notas

- Segurar Ctrl durante a edição ativa temporariamente o modo leitura, com links clicáveis. Soltar Ctrl retorna à edição preservando cursor e rolagem; atalhos com Ctrl continuam disponíveis.
- Alternar entre edição e leitura com a nota aberta preserva a rolagem. O posicionamento inicial acontece apenas ao entrar na nota: final do texto em edição e início em leitura.

## v0.2.2

### Notas

- Imagens copiadas e capturas de tela podem ser coladas com Ctrl+V na nota e são armazenadas na pasta de imagens do vault.
- Busca de notas com navegação pelas setas e abertura do resultado selecionado com Enter.

### Repositório

- Site inicializado em Astro em `apps/web`, com página inicial, layout, estilos e comandos próprios de desenvolvimento e build.
- Publicação do site no GitHub Pages em `notes.zelchi.com`, com vídeo de demonstração, player e scrollbar customizados e fundo pontilhado do canvas.
- Aplicativo separado em `apps/desktop`, com `apps/web` reservado ao site de divulgação. Comandos da raiz e publicação no GitHub ajustados à nova estrutura.

## v0.2.1

### Chat com IA

- Campo de mensagem disponível enquanto a IA responde, permitindo preparar a próxima mensagem.
- Enviar durante uma resposta acrescenta uma orientação ao trabalho em andamento. O botão de parar permanece separado.
- Se a resposta terminar antes do envio da orientação, a mensagem inicia uma nova resposta.
- O texto digitado durante o envio anterior é preservado; orientações que não puderem ser enviadas retornam ao campo.
- Bolhas de texto com animação suave de entrada ao enviar e ao iniciar uma resposta, sem repetir a animação a cada trecho recebido. A preferência de movimento reduzido é respeitada.

## v0.2.0

### IA

- Novo Chat lateral para conversar com suas notas usando o Codex CLI instalado no computador e o login da conta ChatGPT.
- Recursos de IA desativados por padrão. Ao ativar, o ícone do Chat aparece na barra superior.
- Conversas e contexto separados por vault, com busca e leitura de notas restritas ao vault atual. Referências sublinhadas abrem a nota correspondente.
- Seleção de modelo, nível de pensamento e velocidade Default/Fast, quando suportada. Respostas em tempo real com opção de interromper.
- Reconexão automática ao provedor previamente conectado, reutilizando o login existente e sem enviar mensagens.
- Histórico, rascunho e preferências salvos em `ia` na raiz de cada vault. O histórico mantém as 50 mensagens mais recentes; mensagens antigas são apagadas automaticamente.
- Desativar Recursos de IA apaga históricos, rascunhos e preferências de Chat de todos os vaults, desconecta a IA e esquece a reconexão automática. Ao reativar, é necessário conectar pelo botão.
- Pasta `.key` na raiz dos dados reservada a credenciais do aplicativo. O login atual continua gerenciado pelo Codex.
- Estrutura comum de IA preparada para novos provedores. Nesta versão, apenas o Codex está disponível.

### Interface

- Dropdowns personalizados no Chat e nas configurações, com navegação por teclado, animações e altura ajustada às opções, sem rolagem.
- Chat usa o cursor de texto e a barra de rolagem personalizados do aplicativo. Scrollbars com 5px de espessura.
- Animações de fechamento dos modais preservam os títulos, valores dos campos e posição das listas.

## v0.1.9

### Interface

- Erros ao criar ou renomear notas e vaults aparecem em uma caixa acima do modal, sem deslocar o formulário.
- Avisos com texto vermelho centralizado, borda padrão e duração de 1,5 segundo; o mesmo erro reaparece a cada nova ocorrência.
- No gerenciador de vaults, a caixa acompanha a região do campo de nome. Ao criar, inclui também a largura do botão de adição.
- O erro do título dentro de uma nota mantém seu formato e desaparece após 3 segundos.

### Canvas

- Mensagem central nos canvases Estático e Dinâmico vazios orienta clicar para criar a primeira nota e começar as anotações.
- No modo de leitura, a mensagem orienta ativar a edição antes de criar uma nota.

## v0.1.8

### Windows

- Corrigido o salvamento de notas existentes: a sincronização da cópia `.temp` agora usa acesso de escrita, exigido pelo Windows. Isso também evita que alterações pendentes bloqueiem operações de vaults.
- Corrigida a sincronização dos arquivos durante a importação de mídias.
- Se o salvamento falhar ao fechar, o aplicativo oferece continuar aberto ou fechar sem salvar após confirmação explícita.

### Canvas

- Dois modos nas configurações: Estático para organização manual e Dinâmico para distribuir automaticamente as mesmas notas e referências `[[nota]]`.
- Dinâmico com destaque das conexões, fundo pontilhado, zoom, enquadramento e margem circular de clique de 20 px ao redor dos pontos.
- Clique numa área vazia do Dinâmico cria uma nota no modo de edição; clique direito num ponto abre Renomear/Apagar.
- Posições e zoom separados entre os modos, preservando a organização manual. A simulação para quando estabiliza e enquanto a janela está oculta.
- Bolhas do Estático abrem espaço ao criar, arrastar ou alterar o tamanho de uma nota, inclusive no arraste em grupo.
- A opção Ocultar botões esconde todo o conjunto do canto inferior direito nos dois modos.

### Editor

- Digitar `[[` em até 250 ms completa `[[]]`, deixando o cursor no meio para escrever o link.
- Apagar os dois colchetes de abertura remove também o fechamento correspondente, preservando o texto do link.

### Interface

- Corrigido o arraste da barra de rolagem personalizada, preservando o elemento e a captura do mouse durante a rolagem.
- Arraste disponível também pela faixa da barra, com tratamento de perda de captura e foco da janela.
- Inglês como idioma padrão quando nenhuma preferência de idioma está salva.

## v0.1.7

### Canvas

- Borda de seleção preservada quando a bolha recebe foco e durante o arraste.
- Seleção calculada pelas posições das notas no canvas, considerando zoom e deslocamento, sem depender das caixas visuais transformadas.
- Ajustada a camada de desenho e a movimentação das bolhas para evitar rastros de bordas durante o arraste.
- Seleção de várias notas ao arrastar com o botão esquerdo numa área vazia, com destaque visual e movimento em conjunto.
- Ctrl ou Shift permite ajustar a seleção; Escape ou um clique vazio desfaz a seleção.

### Editor

- Alinhamento aplicado ao parágrafo do cursor ou aos parágrafos selecionados, com configurações independentes para cada um.
- A barra de edição acompanha o alinhamento da seleção e indica seleções com alinhamentos diferentes.
- Novos parágrafos herdam o alinhamento do parágrafo de origem; os alinhamentos são preservados ao editar e ao salvar a nota.

## v0.1.6

### Linux

- Restaurada a identificação da janela no lançador para o GNOME associar o Ômega Notes ao ícone do aplicativo.

## v0.1.5

### Interface

- Segurar Ctrl no modo de edição torna os links clicáveis para abrir notas e endereços externos, sem alterar o texto ou a posição do cursor.
- Ao soltar Ctrl, o destaque e as áreas clicáveis dos links são removidos imediatamente.

- Sugestões de notas centralizadas acima do cursor dentro de `[[...]]`, com filtro por título e seleção por mouse, setas, Enter ou Tab.
- Clique direito em imagens, áudios e vídeos agora ativa o reposicionamento, com confirmação, lixeira e redimensionador lado a lado em uma barra centralizada abaixo da mídia.
- Controles de reposicionamento permanecem visíveis mesmo quando o cursor sai da mídia.
- Removido o menu Anexar mídia do clique direito na nota; o catálogo continua disponível pela barra de edição.
- Clique direito na área de escrita preserva a posição do cursor de texto.
- Um segundo clique direito na mídia em reposicionamento confirma a posição.
- Cursor de texto em toda a área de escrita, inclusive nos espaços vazios, com exceção das mídias e controles.

### Desenvolvimento

- Dados das compilações de desenvolvimento separados em `Documentos/Ômega Notes Dev`, incluindo vaults, notas, mídias e arquivos temporários.

## v0.1.3

### Correções

- Atualizações disponíveis agora são informadas no botão das configurações. O download e a instalação só começam após o clique do usuário.

## v0.1.2

### Aparência

- Ícone atualizado com cantos arredondados e símbolo ômega menor.
- Atualizados os ícones da interface e dos instaladores.

## v0.1.1

### Correções

- Corrigida a falha de inicialização no Fedora com Wayland que exibia `Error 71 (Protocol error)`.
- O aplicativo agora desativa o renderizador DMABUF do WebKitGTK por padrão no Linux, permitindo abrir pelo menu ou pelo comando `omega-notes` sem configurar uma variável no terminal.
- Configurações explícitas de `WEBKIT_DISABLE_DMABUF_RENDERER` no ambiente continuam sendo respeitadas.

## v0.1.0

### Primeira versão

- Canvas visual com notas conectadas e bibliotecas separadas em vaults.
- Editor com salvamento automático, títulos, negrito, itálico, separadores e alinhamento de texto.
- Imagens, áudios e vídeos nas notas, com players integrados.
- Temas claro e escuro, idiomas português e inglês e opções de cursor.
- Distribuição para Windows, Ubuntu e Fedora, com atualização pelo GitHub.
