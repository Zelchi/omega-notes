# Chat com IA

## Usar o chat

O Chat oferece integração com Codex, Claude Code, OpenCode e Antigravity CLI, usando os CLIs
instalados na máquina. Cada provedor mantém seu próprio histórico em cada vault.

1. Instale uma versão recente do CLI escolhido e configure a conta ou o modelo nele.
   Para Claude, é necessário Claude Code 2.1.248 ou mais recente; use
   `claude auth login`. Para provedores online do OpenCode, use
   `opencode auth login` e conecte sua conta OpenCode Go ou Zen (Console).
   Para Antigravity, instale Antigravity CLI 1.4.2 ou mais recente, execute `agy` e
   entre na sua conta Google antes de conectar pelo aplicativo.
2. Abra um vault no Ômega Notes.
3. Ative **IA Features** nas configurações (vem desativado por padrão) e use o ícone de conversa na barra superior.
4. Clique em **Codex**, **Claude**, **OpenCode** ou **Antigravity**. A autenticação existente no CLI é reaproveitada.
5. Se necessário, use **Entrar**. No Codex, o login abre no navegador; no Claude,
   abre em um terminal. Depois do login do Claude, clique em atualizar a conta.
6. Escolha o modelo e as opções disponíveis no provedor. Envie sua mensagem.

Para escolher outro provedor, desative e ative novamente Recursos de IA nas
configurações e use o botão da IA desejada no Chat. Desativar o recurso encerra
as conexões e apaga os históricos de todos os provedores, conforme descrito abaixo.

Após a primeira conexão, o aplicativo lembra o provedor escolhido e reconecta
automaticamente ao abrir um vault, quando Recursos de IA estiver ativado.
O login existente do CLI escolhido é reaproveitado. Isso não abre o painel nem envia
mensagens. Se a conexão falhar, o botão Conectar permite tentar novamente.
Desativar Recursos de IA encerra a conexão, apaga os históricos, rascunhos e
preferências de chat de todos os provedores em todos os vaults e esquece o provedor
salvo para reconexão. Ao reativar, conecte novamente pelo botão.
Somente o identificador do provedor é salvo nas preferências locais, sem credenciais.

Os CLIs são localizados pelo PATH e por pastas comuns de instalação. No Windows,
as instalações globais por npm são procuradas nos prefixos do PATH e em
`%APPDATA%\npm`. O executável nativo `opencode-ai/bin/opencode.exe` é reconhecido
sem depender do Node no PATH. Para lançadores JavaScript, o Node precisa estar no PATH.
Caso o provedor não seja encontrado, confira a instalação e reinicie o Ômega Notes.
Ao abrir a tela Conectar IA, o aplicativo verifica os executáveis usando os mesmos
caminhos da conexão e desativa os botões dos CLIs não encontrados. Essa verificação
não inicia os provedores nem faz login. Reabrir o Chat atualiza a disponibilidade.

Erros de envio aparecem por três segundos acima da linha inferior do Chat.
Para OpenCode, o aviso inclui o motivo retornado pela CLI quando disponível,
com credenciais comuns ocultadas. Esses detalhes não são salvos na conversa.
O aviso distingue falha local do CLI de uma resposta de erro do serviço.
Assinatura Go ausente ou expirada só é indicada quando a resposta informa isso
explicitamente para um modelo Go. Erros de autenticação ou HTTP 403, por si só,
não confirmam falta de assinatura; o motivo original é preservado no aviso.
Saldo, pendências de cobrança, limites de uso, modelo indisponível e falhas de
rede ou do serviço também recebem mensagens específicas quando identificados.

Modelos gratuitos do catálogo OpenCode podem retornar uma recusa de acesso
ao plano gratuito. Há relatos desse erro no próprio OpenCode v2 ao usar agentes
com ferramentas bloqueadas ([relato no repositório oficial](https://github.com/anomalyco/opencode/issues/50081)).
O Ômega Notes mantém essas restrições para limitar as consultas ao vault ativo.
Por isso, o seletor da integração OpenCode mostra modelos OpenCode Go e do Zen (Console), sem os modelos gratuitos da categoria OpenCode ou de outros
provedores. A presença de um modelo no catálogo não garante acesso pela conta.
Sem modelos elegíveis disponíveis, o envio é
bloqueado com um aviso para conferir a conexão no CLI.

Enter envia a mensagem; Shift+Enter insere uma linha. Você pode continuar
escrevendo enquanto a IA responde. No Codex, enviar durante uma resposta acrescenta uma
orientação ao trabalho em andamento, usando `turn/steer`. Claude, OpenCode e Antigravity permitem
preparar o rascunho; o envio fica disponível quando a resposta termina. O botão de parar
permanece separado e cancela a resposta. Se a resposta já tiver terminado,
a mensagem inicia uma nova resposta. No cabeçalho, o X oculta o painel.

O atalho do Chat vem como Ctrl+J e pode ser alterado nas configurações, abaixo
de Recursos de IA, quando a opção estiver ativada. Clique no campo e
pressione uma tecla isolada ou uma combinação com Ctrl, Alt ou Shift.
Teclas sem Ctrl/Alt que afetam a digitação não acionam o Chat dentro de inputs
ou da edição da nota; teclas F1–F24 podem ser usadas nesses campos.
Escape cancela a escolha e Tab mantém seu comportamento próprio nas notas.
Ctrl+A permanece reservado para
selecionar todo o texto. A escolha é mantida ao desativar e reativar Recursos
de IA e ao reiniciar o aplicativo.
O atalho abre ou fecha o Chat quando Recursos de IA está ativado e há um vault
aberto. Ao abrir, o campo de mensagem recebe foco quando a conexão estiver
pronta. Ao fechar, o foco não é restaurado na nota. O atalho fica suspenso
enquanto um modal ou a instalação de atualização estiver aberto.

As referências são armazenadas como `[[ID]]` e aparecem como links sublinhados
com o título atual da nota. Clique para abrir a nota do vault atual mantendo o
chat ao lado. Renomear a nota não altera o destino do link. Para um nome de
exibição personalizado, use `[[ID|Nome de exibição]]`.
O histórico guarda também o último título conhecido das notas referenciadas.
Apagar uma nota mantém esse nome na conversa, sem link clicável; restaurar a
mesma nota reativa o link. Nomes personalizados são preservados. Esses títulos
ficam no arquivo de chat do respectivo provedor e vault, junto com as mensagens,
e são descartados quando não há mais mensagens que referenciem a nota.
Referências por título que possam ser resolvidas no vault são convertidas para
ID ao carregar ou receber mensagens e antes de salvar o histórico.

Mensagens também exibem listas numeradas, citações, texto riscado, marca-texto e
código. Trechos entre crases e blocos cercados por três crases são literais:
formatação e referências dentro deles não viram links.

O chat entra e sai pela direita. Clique novamente no ícone da barra, no botão de
fechar ou use Escape para ocultá-lo. As notas e o canvas continuam acessíveis
enquanto o painel está aberto.

## Nota aberta no contexto

Cada envio inclui o ID, o título (até 500 caracteres) e a referência da nota aberta.
No canvas, informa explicitamente que nenhuma nota está aberta. O contexto é
capturado ao enviar; trocar de nota depois não altera uma solicitação já enviada.
O título é consultado após o salvamento, para incluir uma renomeação pendente.
Isso também vale para mensagens enviadas durante uma resposta no Codex.

A IA é orientada a usar essa nota quando o pedido não especifica outra, como em
“analise esta nota”. Uma referência explícita tem prioridade. Se o pedido exigir
uma nota e o usuário estiver no canvas, a IA deve perguntar qual nota usar.
O contexto não inclui automaticamente o conteúdo: a IA o lê pelas ferramentas.
Esses dados ficam associados à mensagem no histórico do vault, sem aparecer no
balão, e permitem interpretar mensagens anteriores sem confundir com a nota atual.

## Contexto separado por vault

- No Codex, cada ID de vault possui uma thread própria no App Server. OpenCode
  mantém uma sessão nativa por vault no servidor privado e reutiliza o
  histórico; Claude e Antigravity iniciam uma sessão nova em cada envio do Chat,
  com o histórico recente do respectivo provedor e vault. Renomear o vault preserva
  essa associação.
- Trocar de vault solicita a interrupção da resposta anterior. Eventos atrasados
  continuam associados ao vault, à conexão e à solicitação de origem.
- As ferramentas recebem a pasta autorizada pelo backend Blood. A IA não pode fornecer
  outro vault nem um caminho de arquivo.
- Antes de cada leitura, o backend Blood verifica se o vault continua registrado e ativo.
- O host oferece quatorze ferramentas de consulta e uma ferramenta restrita de vinculação, com
  paginação e limites de leitura.
  `get_kanban_board` consulta as colunas, os limites WIP e os cartões visíveis do Kanban,
  com filtros por coluna/prioridade e paginação; descrições legadas não são expostas.
  Claude, OpenCode e Antigravity recebem essas ferramentas por um endpoint MCP via stdio
  do próprio executável do Ômega Notes. Cada consulta verifica novamente o vault ativo.
  As consultas não executam recuperação, limpeza ou gravação de notas.
- O acesso a ambientes do Codex é desativado (`environments: []`). Shell,
  integrações externas, plugins, memórias e outras ferramentas de ambiente também
  são desativados para essas threads. Solicitações de aprovação são recusadas.

O histórico, o rascunho e as escolhas de modelo, pensamento e velocidade são
salvos em `vaults/<ID>/ia/<provedor>.json` (por exemplo, `codex.json`). Ocultar o painel ou fechar o aplicativo
preserva esse arquivo. Desativar Recursos de IA remove os arquivos de histórico
`codex.json`, `claude.json`, `opencode.json` e `antigravity.json` de todos os vaults registrados.
Os diretórios de trabalho `claude-workspace` e `opencode-workspace`, dentro de
`ia`, também são removidos ao desativar Recursos de IA. A pasta `ia`, as notas e
as credenciais da `.key` são mantidas.
Cada vault mantém seus próprios dados enquanto Recursos de IA está ativado.

As threads do Codex continuam temporárias. Ao iniciar uma nova conexão, a primeira
mensagem inclui o histórico recente do vault: até 40 mensagens e 60 mil caracteres.
O histórico mantém até 50 mensagens, contando mensagens do usuário e respostas
da IA separadamente. Ao exceder esse total, as mais antigas são apagadas da
interface e do arquivo; arquivos maiores também são reduzidos ao serem carregados.
Claude usa `--no-session-persistence`. O OpenCode guarda o identificador da
sessão nativa em `opencode-workspace/session.json` para continuar a conversa no
banco do OpenCode e troca o modelo pela API da sessão quando necessário. Logs e
credenciais já administrados pelos CLIs continuam sob responsabilidade desses
programas.
Tokens e chaves de API não são guardados pelo Ômega Notes nessa pasta.

## Criar vínculos com ajuda da IA

Peça uma análise para receber sugestões, ou peça explicitamente para aplicar os
vínculos. Exemplo: “Analise a nota Teste e vincule as menções a outras notas
existentes neste vault”. A instrução do provedor diferencia sugerir de aplicar;
esta distinção depende da interpretação da IA, não de um classificador de comandos.

`link_note_mentions` é a única ferramenta de edição. Ela recebe `noteId`,
`revision` retornada por `read_note`, `operation` opcional (`link` por padrão,
`unlink` para remover referências) e até 100 `mentions`, cada uma com
`start`, `end` (exclusivo), `text` exato e `targetId`. Os deslocamentos contam
caracteres Unicode no texto completo retornado por `read_note`; páginas lidas com
`offset` precisam somar esse deslocamento. A IA deve ler as notas candidatas
para avaliar o contexto e a ambiguidade antes de escolher os destinos.

O backend Blood valida os destinos no mesmo vault, a revisão, os trechos exatos e a ausência
de sobreposição. Autorreferências à própria nota de origem são permitidas.
Na inserção, código, links existentes, URLs e partes de palavras são recusados.
Se o trecho for exatamente igual ao título atual do destino, incluindo maiúsculas
e acentos, ele vira `[[ID]]`. Caso contrário, vira `[[ID|texto original]]`,
preservando a escrita original. Títulos, mídias e outros trechos são preservados.
O MCP anuncia essa ferramenta com `readOnlyHint: false`.

A aplicação acontece pela biblioteca de notas no frontend, usando a fila normal
de salvamento. O documento em memória também precisa corresponder ao que foi
analisado: uma revisão antiga ou edição concorrente exige nova leitura e análise.
Codex encaminha a chamada diretamente ao aplicativo. Claude, OpenCode e Antigravity usam uma
ponte temporária em loopback, com porta aleatória e capacidade por solicitação,
apenas em memória. A ponte não grava notas nem aceita caminhos de arquivo.
Pedidos de outra conexão, solicitação cancelada ou vault inativo são recusados.

Após aplicar, aparece um pequeno ícone de desfazer à direita do nome da IA, na
resposta que fez a última vinculação do vault na sessão. Ele desfaz diretamente
quando os blocos afetados continuam iguais. Se houver
edições posteriores, envia um pedido à IA para reler a nota atual e desfazer
somente os vínculos daquela operação, preservando as alterações do usuário.
O balão exibe apenas “Pedido de desfazer” (traduzido conforme o idioma),
enquanto o histórico mantém o pedido completo para a IA. Essa identificação
também é salva para preservar a apresentação ao reabrir o Chat.
O rascunho do Chat é mantido. A IA recebe os destinos e rótulos daquela operação
como contexto; rótulos longos são abreviados, e ambiguidades exigem esclarecimento.
O modo `unlink` só remove uma referência interna completa fora de código,
substituindo-a pelo alias atual ou pelo título atual do destino, sem restaurar
uma cópia antiga do documento. Também exige revisão atual e trecho exato.
Desativar Recursos de IA remove esse estado de desfazer, mas mantém os links já salvos nas notas.

## Ferramentas de consulta

O catálogo e as descrições ficam em `apps/desktop/backend/src/ai/tools/catalog.blood`.
Codex recebe esse catálogo como ferramentas dinâmicas; Claude, OpenCode e Antigravity o consultam
pelo MCP. As permissões desses provedores são geradas a partir do catálogo.
Todas as consultas são de leitura e usam somente o vault autorizado.
Resultados que identificam notas também incluem `reference`, com o link `[[ID]]`
pronto para copiar na resposta; fontes de links sem destino usam `sourceReference`.
As instruções compartilhadas em `ai/tools/catalog.blood` orientam todos os provedores
a usar esses links também em listas, resumos e confirmações, em vez de apenas nomes em negrito.

| Ferramenta | Consulta e limites |
|---|---|
| `list_notes` | Lista IDs e títulos; 100 notas por página. `contentAvailable` indica se há texto na nota. |
| `get_recent_notes` | Lista notas pela data de atualização (mais recentes primeiro), com título, referência clicável e `contentAvailable`; não inclui texto. 20 por página, máximo 100. |
| `search_notes` | Busca em títulos e textos; 20 resultados por página. Resultados com correspondência no texto incluem apenas `matchOffset`; leia a nota para consultar o trecho correspondente. |
| `read_note` | Lê até 16 mil caracteres. Nota sem texto e deslocamento fora do conteúdo retornam erros explícitos em vez de uma página vazia. |
| `read_notes` | Lê até oito notas distintas; até 4 mil caracteres por nota, com erros individuais para notas vazias ou deslocamentos inválidos. |
| `read_study_context` | Consulta o snapshot preparado para geração ou avaliação: manifesto de fontes e atribuições, até 50 fontes por página e segmentos com caminho de títulos Markdown h1–h6, tipo e contagem de caracteres. Tabelas Markdown são segmentos próprios; elementos de imagem são omitidos. Fontes de até 8 mil caracteres incluem o texto; em fontes maiores, `segmentId` lê só o segmento selecionado e `segmentOffset` pagina o índice. O texto de segmento pagina em blocos de até 16 mil caracteres Unicode. Notas principais sem texto causam nova tentativa com outra nota; fontes complementares vazias são marcadas como `contentAvailable=false`. Usa `sourceId` local, como `N1`, na leitura e nas citações. É anunciada somente nas tarefas de estudo, sem aparecer no Chat comum. Fora de uma solicitação preparada, não disponibiliza contexto. |
| `list_note_connections` | Lista referências de entrada, saída ou ambas, sem duplicatas; 100 notas por página. |
| `get_vault_overview` | Conta notas legíveis, referências direcionadas, conexões únicas, notas isoladas e links sem destino. |
| `get_note_outline` | Lista títulos Markdown h1–h6, com nível, linhas e `sectionId`; 100 títulos por página. |
| `read_note_section` | Lê uma seção pelo `sectionId`, incluindo os subtítulos, até o próximo título de nível igual ou superior; até 16 mil caracteres. O ID zero lê a introdução. |
| `get_note_segments` | Divide o texto de uma nota em segmentos com `headingPath` h1–h6 e contagem de caracteres; tabelas Markdown são listadas à parte. Elementos de imagem são omitidos. Lista 100 por página. |
| `read_note_segment` | Lê um segmento de texto ou uma tabela pelo `segmentId`, com seu caminho de títulos, em páginas de até 16 mil caracteres. |
| `find_unresolved_links` | Lista links para notas ausentes, com ID/título da origem e destino escrito; permite filtrar a origem por `noteId`, com 100 resultados por página. |
| `find_connection_path` | Encontra um caminho mínimo entre duas notas, considerando ambas as direções ou somente as saídas; profundidade padrão de 12 conexões e máxima de 32. |
| `get_kanban_board` | Consulta as cinco colunas, limites WIP e cartões do vault ativo; filtros por coluna e prioridade, 50 cartões por página (máximo 100). Descrições legadas não são expostas. |

Consultas paginadas usam `offset` e retornam `nextOffset`; valor nulo indica o fim. Uma busca sem resultados retorna uma mensagem explícita. Não solicite outra página depois do fim; offsets fora do conteúdo retornam erro.
Deslocamentos de texto contam caracteres Unicode. A busca retorna `matchOffset`
para continuar a leitura perto do resultado. IDs de seção são específicos da versão
atual do texto: consulte novamente o sumário depois de editar uma nota.

Conexões reconhecem destinos por ID ou título e apelidos `[[destino|nome]]`, ignorando
referências dentro de código e a própria nota. Links inexistentes são listados pela
ferramenta de referências sem destino. Consultas do grafo e de listagem informam
`unreadableNotes` quando há arquivos que não puderam ser lidos; os resultados podem
estar incompletos. Na busca de caminhos, `depthLimited` indica que a profundidade
máxima impediu explorar todas as possibilidades.

Rótulos de títulos de seção e destinos sem referência são limitados a 600 caracteres,
com `titleTruncated` ou `targetTruncated` indicando cortes. A leitura da seção ou
da nota de origem permite consultar o conteúdo completo.

Os testes geram vaults temporários e ficam no pacote `apps/desktop/backend`:

```sh
cd apps/desktop/backend
blood test
```

## Dados e conta

Dados comuns do Chat ficam em `vaults/<ID>/ia`. A pasta `.key`, na raiz de dados
do aplicativo, ao lado de `vaults` e `vaults.json`, fica reservada a credenciais
que o próprio aplicativo venha a administrar. No Linux, seu acesso é restrito
ao usuário proprietário (`0700`). O nome oculto da pasta não implica criptografia.

Cada CLI administra sua autenticação. O Ômega Notes não pede chaves de API na
interface. O Codex usa a conta ChatGPT, o Claude usa a conta
configurada no Claude Code e o OpenCode usa o provedor/modelo configurado nele.
O Antigravity usa a autenticação existente do `agy`, normalmente pelo keyring
seguro do sistema. Seu runtime temporário fica protegido fora do vault; caches
legados conhecidos, quando presentes, são copiados apenas para esse runtime e
removidos após a solicitação.

Esta integração consulta textos e produz respostas. Criar ou editar notas por IA
exigirá um fluxo próprio de revisão e confirmação das alterações.

## Código

- `apps/desktop/frontend/src/entities/ai`: tipos comuns de modelos, provedores e conversas.
- `apps/desktop/frontend/src/features/chat-with-ai`: estado das conversas e painel lateral genérico.
- `apps/desktop/frontend/src/features/chat-with-ai/api/ai-provider.ts`: contrato para integrações de IA.
- `apps/desktop/frontend/src/features/chat-with-ai/api/providers/codex.ts`: adaptador específico do Codex.
- `apps/desktop/frontend/src/features/chat-with-ai/api/chat.repository.ts`: armazenamento comum dos dados do Chat.
- `apps/desktop/frontend/src/app`: compõe a feature com o vault ativo e o salvamento pendente.
- `apps/desktop/backend/src/ai/sessions/codex.blood`: sessão persistente Codex e eventos.
- `apps/desktop/backend/src/ai/sessions/{common,cli,opencode}.blood`: sessões CLI persistentes, helpers compartilhados e streaming.
- `apps/desktop/backend/src/ai/mcp.blood`: servidor MCP e consulta de notas por ferramentas.
- `apps/desktop/backend/src/ai/chat.blood`: leitura e gravação atômica dos dados de IA por vault.
- `apps/desktop/backend/src/ai/tools/{catalog,graph,mentions,runner}.blood`: catálogo, grafo, menções, validação e despacho das consultas.
- `apps/desktop/backend/src/ai/study_context.blood` e `studies.blood`: contexto de estudo, geração e progresso.

Na integração Codex, não é aberto um servidor HTTP. As ferramentas são registradas diretamente no
App Server por `dynamicTools`, uma API experimental. A implementação segue o
esquema gerado pelo Codex CLI **0.162.1** e foi conferida contra o esquema atual
**0.180.0** (campos, respostas de erro, modelos, steer/interrupt e `item/tool/call`).
Versões antigas podem exigir atualização do CLI. O handshake, `account/read`
sem login, `config/read`, `model/list` e `thread/start` com `dynamicTools` também
foram executados no binário oficial 0.180.0.

Referência: [Codex App Server](https://learn.chatgpt.com/docs/app-server).

## Modelo, pensamento e Fast

Os controles usam as opções anunciadas pelo Codex para o modelo selecionado.
Cada vault mantém suas próprias escolhas no arquivo de IA. Ao trocar de modelo,
o pensamento volta ao padrão do novo modelo e Fast é desativado.

Fast fica desativado por padrão e só pode ser habilitado quando o modelo anuncia
suporte (`fast` ou `priority` no catálogo do Codex). Esse modo aumenta o consumo dos limites da conta: consulte a
[documentação de velocidade do Codex](https://learn.chatgpt.com/docs/agent-configuration/speed).

### Claude e OpenCode

Claude oferece os aliases Default, Sonnet, Opus e Haiku. Sonnet e Opus oferecem
os níveis low, medium e high; a disponibilidade efetiva depende da conta e do
modelo resolvido pelo CLI. Default não força um modelo; o CLI resolve o padrão
disponível para a conta e o ambiente.
Falhas de conexão ao servidor de ferramentas de notas recebem um aviso
específico e interrompem a solicitação antes de uma resposta sem acesso ao vault.
A listagem de modelos exige OpenCode CLI v2. Ela consulta um servidor OpenCode v2
privado (`/api/model` e `/api/provider`) e respeita o que está habilitado no
Console/workspace: mantém apenas modelos `enabled` cujo provedor esteja com
`activation: enabled`, restritos a IDs `opencode-go/` e aos modelos pagos de
`opencode/` (Zen). Modelos `opencode/` com sufixo `-free` e Big Pickle são
ocultados. A lista não é limitada aos primeiros 500 modelos e não contém uma
opção Default artificial.
Os envios usam um servidor persistente `opencode serve` privado em `127.0.0.1`,
com HTTP Basic (`opencode` e senha aleatória via `OPENCODE_PASSWORD` /
`OPENCODE_SERVER_PASSWORD`), configuração v2 isolada por
`OPENCODE_CONFIG_CONTENT`/`OPENCODE_CONFIG_DIR` e provedores/modelo do usuário
mesclados por `opencode debug config --standalone` sem valores redigidos. O
modelo é aplicado em `/api/session/{id}/model` e o streaming usa SSE
(`/api/event`: `session.text.delta`, `session.execution.succeeded` e
`session.execution.failed`); o cancelamento chama `/interrupt`.
O agente usa `agents.omega.system`, permissões ordenadas e `mcp.servers.omega`,
com `command` em array no formato v2 do OpenCode (executável e argumentos `--ai-mcp` juntos) e Code Mode desativado para disponibilizar diretamente as ferramentas de consulta de notas; `command` como string ou `args` separado faz o OpenCode v2 descartar o servidor MCP como configuração inválida e deixa o modelo sem ferramentas. No OpenCode, o recurso de vazamento abaixo é apenas uma proteção extra para falhas do servidor/CLI.
Se o OpenCode devolver a chamada de ferramenta como texto bruto (por exemplo, tags `<tool_calls>`/`<arg_key>`), o adaptador detém o stream antes de exibir o markup, interrompe a sessão, apaga a sessão nativa nesse servidor e termina com `AI_OPENCODE_TOOL_CALL_LEAK`; o próximo envio cria uma sessão nova. O histórico local enviado como contexto também ignora mensagens que contenham markup de tool call, para um turno com vazamento não contaminar os turnos seguintes nem outros modelos.
Fast fica indisponível nesses dois adaptadores. No OpenCode, os seletores de
pensamento e velocidade são ocultados, deixando somente o modelo.

Claude exige CLI 2.1.248 ou mais recente para usar modo restrito (`--restricted`), preservando o login da assinatura,
sem ferramentas nativas e com MCP restrito ao servidor do Ômega Notes. Fontes
de configurações do usuário/projeto, hooks, comandos personalizados e memória
automática são desativados nessa sessão. OpenCode usa um agente próprio, com permissões apenas
para essas ferramentas. A configuração de provedores e modelos é reaproveitada;
instruções, agentes, plugins e outros servidores MCP globais ficam fora da conversa.

Referências: [CLI Claude Code](https://code.claude.com/docs/en/cli-reference),
[CLI OpenCode v2](https://opencode.ai/v2/docs/cli/commands/) e
[MCP no OpenCode v2](https://opencode.ai/v2/docs/mcp-servers).
Os flags e o fluxo `stream-json` do Claude foram conferidos no binário oficial
2.1.358 com API Anthropic e MCP locais simulados, sem login real. No OpenCode
oficial 2.6.7 foram conferidos a configuração, a listagem de modelos
(`ai_cli_models`) e um turno completo com modelo local simulado, chamada da
ferramenta MCP `omega_list_notes`, retorno da nota e eventos SSE.


### Antigravity CLI

O provedor usa o executável nativo `agy` (mínimo 1.4.2). Instale o CLI oficial,
abra `agy` no terminal e autentique sua conta antes de conectar no Omega.
A instalação é detectada pelo PATH e pelos diretórios usuais, incluindo
`~/.local/bin` no Linux e `%LOCALAPPDATA%/agy/bin` no Windows.

O Chat lista os modelos retornados por `agy models`. O item Default deixa o CLI
resolver seu modelo padrão. Se a consulta não estiver disponível, Default continua
selecionável e a solicitação real apresenta o erro de autenticação, cota ou rede.
Assim como no OpenCode, a conexão local não prova a validade da conta: ela é
verificada pelo CLI ao enviar a solicitação. Não é feita uma pergunta de teste.
O modelo escolhido no Chat também vale para gerar e avaliar os cinco estudos.

Cada pedido inicia um processo novo com entrada e saída `stream-json`. O prompt
é enviado como um evento `user` por stdin; `step_update` fornece fragmentos e
`result` fornece a resposta final autoritativa. Status diferentes de SUCCESS,
respostas vazias e streams incompletos não são aceitos como respostas concluídas.
O Chat inclui apenas o histórico recente do próprio provedor/vault; estudos
recebem seus snapshots sem o histórico do Chat.

O runtime fica em `.key/antigravity/<vaultId>/`, e o diretório de estado
`.key/antigravity/<vaultId>/state` é passado ao CLI pelo argumento nativo
`--gemini_dir` (com sublinhado; o comando principal não aceita `--gemini-dir`).
Somente o MCP omega é configurado ali. Um agente omega usa
`inheritCustomizations: true`, `excludeDefaultComponents: true` e `tools: []`
para receber apenas as instruções da finalidade, sem os componentes padrão do
CLI. As ferramentas MCP permitidas são marcadas com `eager: true`, ficando
declaradas diretamente (`mcp_omega_*`) sem depender de `read_file` para ler o
esquema. Permissões bloqueiam arquivos, comandos e navegação e permitem apenas
o catálogo MCP dessa finalidade; o `disabledTools` bloqueia as ferramentas fora
do catálogo, e hooks preexistentes são removidos antes da configuração. O
harness do Antigravity ainda pode declarar utilitários internos limitados
(`manage_task`, `list_resources` e `read_resource`), sem conceder acesso a
notas, arquivos ou comandos; o servidor MCP em Blood também valida vault,
solicitação e autorização em cada chamada. Configurações, MCPs, plugins, hooks
e históricos pessoais não são importados. A autenticação reaproveita o keyring
do sistema e as preferências de modelo, provedor, ADC e créditos (`useG1Credits`).
Tokens em arquivo (`antigravity-oauth-token`, `antigravity-oauth-token-unified`
e o arquivo de sessão unificado), quando presentes, são copiados apenas para o
runtime protegido com permissão `0600`; com token unificado o runtime usa
armazenamento em arquivo. Os dados temporários são limpos ao concluir ou cancelar.
O histórico do Chat fica em `ia/antigravity.json` no vault.

Pensamento e velocidade não aparecem no seletor desse provedor.

Referências oficiais: [headless e streaming](https://www.antigravity.google/docs/cli/headless/),
[MCP](https://www.antigravity.google/docs/mcp?tab=cli),
[agentes](https://www.antigravity.google/docs/subagents/),
[solicitações de permissão](https://www.antigravity.google/docs/permissions/),
[configuração](https://www.antigravity.google/docs/cli/reference/) e
[hooks](https://www.antigravity.google/docs/hooks/). Flags, versão e o fluxo
headless (agente, ferramenta MCP eager com permissão, eventos `stream-json` e
`result`) foram conferidos no binário oficial 1.6.4 com endpoint Gemini e
servidor MCP locais simulados, sem login nem solicitação de IA real neste ambiente.
