# Backend Blood

Porte incremental do core Rust (`apps/desktop/backend`) para Blood. O backend Rust
continua preservado; o pacote Blood já implementa o protocolo JSON-lines e o
dispatch dos comandos.

```sh
cd apps/desktop/backend-blood
blood pkg fetch
blood check
blood test
blood build -o ./omega-notes-backend
./omega-notes-backend --documents-dir DIR --cache-dir DIR
```

`make dev` e os scripts Node executam `blood pkg fetch` automaticamente antes de
compilar. Em um clone novo, `blood pkg fetch` baixa/verifica as dependências
oficiais (`http`, `schedule`, `tls`, `tls.io`) para o cache do Blood.

## Rodar o app desktop com este backend (Linux/Electron dev)

```sh
# na raiz do repositório
export PATH="$HOME/.blood/bin:$PATH"
OMEGA_DEV_DOCUMENTS=/tmp/omega-notes-test \
OMEGA_DEV_PROFILE=/tmp/omega-notes-profile \
make dev:blood
```

`make dev:blood` compila este pacote e passa o binário ao Electron via
`OMEGA_BACKEND`. Alternativamente, compile e rode `yarn dev:desktop:electron`
com `OMEGA_BACKEND=/caminho/absoluto/omega-notes-backend`. Use
`OMEGA_DEV_DOCUMENTS`/`OMEGA_DEV_PROFILE` para dados isolados: o backend Blood usa
`Ômega Notes`, enquanto o Rust de debug usa `Ômega Notes Dev`.

Smoke completo do Electron usando o backend Blood (sem display gráfico):

```sh
OMEGA_BACKEND="$PWD/apps/desktop/backend-blood/omega-notes-backend" \
xvfb-run -a node_modules/electron/dist/electron --no-sandbox \
  apps/desktop/bridge/electron/smoke.mjs
```

## Módulos portados

- `src/notes/` — modelos `.omega`, validação, documento texto/canvas, IO atômico,
  repositório, lixeira, títulos de referência, links, estatísticas e comandos.
- `src/vaults/` — registro, criação/renomeação/troca/exclusão de vaults, detalhes,
  tarefas do pomodoro, kanban e biblioteca/realces de PDFs.
- `src/app/` — runtime/estado ativo, setup, biblioteca (summaries, criação, save
  com conflito externo e limpeza de mídias órfãs, rename, delete/restore).
- `src/storage.blood` — escrita atômica, backup, checagem de conflito, `.key`.
- `src/images/` e `src/media/` — importação, deduplicação, resolução e remoção de
  imagens/áudio/vídeo.
- `src/pomodoro.blood` — timer persistido, fases e configurações.
- `src/web.blood` — validação de URLs públicas e extração de título HTML.
- `src/media/stream.blood` — parser de rotas tokenizadas (`/media/...`, `/music/...`),
  ranges HTTP, CORS, content-types, AUX de streams locais (PDF/áudio/vídeo) e
  registro/validação de rádio remota por URL pública.
- `src/updates.blood` — manifesto, seleção de pacote, download e verificação
  minisign (Ed25519/BLAKE2b).
- `src/ai/` — submódulos `state`, `chat`, `tools`, `markdown_segments`,
  `cli_providers`, `study_context` e `studies` (namespace `omega_notes.ai`
  preservado), cobrindo chats, providers, comandos AI e armazenamento de estudos.
- `src/dispatch.blood` + `src/main.blood` — dispatch dos comandos restantes e
  protocolo JSON-lines (`ready`, `id`/`result`/`error`, `protocolError`).
  O modo Gambiarra e o terminal PTY foram removidos do projeto (backend Blood,
  backend Rust e frontend), e o pacote `pty` foi retirado de `package.blood` e
  das dependências Rust/frontend.

## Paridade com o backend Rust

`scripts/parity.py` executa o binário Rust (`apps/desktop/backend/target/debug/omega-notes-backend`)
e o binário Blood lado a lado, com diretórios temporários separados, comparando as
respostas JSON normalizadas (UUIDs/timestamps/porta/token) de 46 comandos base + 47 comandos administrativos/secundários (os 82 comandos únicos cobertos, incluindo `resolve_note_image_path`) + 5 eventos de canal + fluxo AI/eventos + 11 respostas/12 eventos CLI + 6 respostas/4 eventos OpenCode + 6 respostas MCP: vaults, notas
(texto/canvas), save/conflito, rename, delete/restore, erros, kanban/pomodoro,
importação de áudio, URL de streaming, ciclo completo de PDF/highlights, e fluxo
AI Codex com fake app-server (connect/status/models/login/send com histórico/cancel/
disconnect + eventos `ai-event`), `stream_note_summaries` via canal (`onItem`
com eventos `item`/`complete`) e fluxo de estudos: `save_study`, `read_study`,
`save_study_progress`, `delete_study` e `read_studies` via canal (`onItem` com
eventos `item`/`invalidItem`/`complete`). O fluxo administrativo cobre ainda
`notes_changes`/`acknowledge_note_changes`, `get_note`, `list_deleted_notes`,
`save_kanban`/`read_kanban`, tarefas e timer do pomodoro, `update_pdf_highlight`,
`import_note_image`/`import_clipboard_image`, `import_note_media`/`delete_note_media`,
chats AI (`save/read/clear_ai_chat`), `ai_installed_providers`, administração de
vaults (`create/rename/reorder/delete`), `fetch_url_title` em caminhos inválidos,
`updater_ready/check/download/install` em estados determinísticos e
`start/pause_pomodoro_timer` com normalização de `remainingSeconds`. O
O provedor Antigravity lista modelos via `agy models` no mesmo formato do Rust,
isola o workspace em `.key/antigravity/<vaultId>` com `study-sessions/<requestId>`
em modo estudo, limpa o diretório em falha de configuração/`clear_ai_chats`, copia
`settings.json`/token OAuth do perfil com modo `0600`, remove `hooks.json` e executa
o CLI com `AGY_CLI_DISABLE_AUTO_UPDATE=true`, `NO_COLOR=1` e sem
`ANTIGRAVITY_GEMINI_DIR`.
O host Tauri/Windows tem sidecar Blood opt-in (`OMEGA_BACKEND=blood`,
`yarn dev:desktop:tauri:blood` / `build:desktop:tauri:blood`) com processo
JSON-lines, eventos e empacotamento em `bin/omega-notes-backend.exe`; o padrão
continua Rust até o gate de auditoria cripto/TLS.
A validação de versão dos CLIs (`AI_CLAUDE_VERSION_REQUIRED`,
`AI_OPENCODE_V2_REQUIRED`, `AI_ANTIGRAVITY_VERSION_REQUIRED`) e a classificação
de erros do Antigravity (`AI_ANTIGRAVITY_ENCODING_FAILED`, `_MCP_FAILED`,
`_LIMIT_REACHED`, `_AUTH_FAILED`, `_ACCESS_DENIED`, `_MODEL_UNAVAILABLE`,
`_CONNECTION_FAILED`, `_REQUEST_FAILED`) seguem o backend Rust. O
`ai_cli_login` é validado com terminal fake, o `ai_cli_cancel` cobre turno longo
interrompido e `complete_ai_link_request` é validado no fluxo de aprovação de
`link_note_mentions` pelo fake `codex`. O backend também cobre `--dev`/`OMEGA_DEV`
(diretório `Ômega Notes Dev` e updater desligado), cancelamento de leitura de
notas, validação de vault nas leituras, entradas não-UTF-8, streaming de mídia
com chunks de 64 KiB e rádio ao vivo via SSE/HTTP incremental, extração robusta de
`<title>` (comentários/script/style/svg e entidades HTML), SSRF fail-closed por
IP privado, Minisign com Key ID/trusted comment/assinatura global, download de
updates em streaming com eventos `update-download`, configuração sincronizada
com `bridge/electron/updater.json`, filas bloqueantes por canal (`Channel`/`Sink`)
entre protocolo e workers, estado mutável compartilhado via
`Shared<Mutex<AppContext>>`, worker de comandos longos assíncrono
(`stream_note_summaries`, `read_studies`, `fetch_url_title`, `updater_*`,
`ai_cli_connect/status/models/login`) para não travar o protocolo nem o fluxo de
aprovação de links, canais dedicados de resposta de aprovação Codex/CLI sem
polling, e encaminhamento de `purpose`/histórico de chat aos CLIs. O
`scripts/async_smoke.py` valida que um `stream_note_summaries` longo não bloqueia
um `list_vaults` concorrente. O servidor de mídia usa 4 workers concorrentes do
`PoolTasks`, mantém as fontes de rádio remotas em memória
(`Shared<Mutex<Map<str, str>>>`), usa um único `serve_connection` para mídia e
rádio (sem `serve_connection_full`/`fetch_audio_bytes` bufferizados) e escuta
múltiplas conexões simultâneas, validado por `scripts/media_concurrency_smoke.py`.
As camadas HTTP são fail-closed por finalidade: `ClientFetch` global estrito
(`allow_http: false`, `allow_private_ips: false`) para updater/música, override
público sem IP privado apenas em `fetch_url_title` e OpenCode restrito ao socket
loopback `127.0.0.1`; a verificação Minisign de pacotes grandes usa BLAKE2b
incremental em chunks de 64 KiB (sem carregar o arquivo em RAM) e os mapas de
chaves externas (observers de arquivos externos e operações de leitura) usam
`std.SecureMap`. `make dev`, `make dev:linux`, `make dev:blood`, `make test-backend`,
`make test-blood`, `make test-electron` e `make build-desktop` usam Blood por
padrão. Também valida `save_study` (quiz,
cloze, correction, progresso) e expõe o servidor MCP `--ai-mcp` (initialize/ping/
tools/list/tools/call, propósito chat/estudo e bridge TCP opcional), coberto por
`scripts/mcp_smoke.py`. Sessões CLI persistentes (`claude`/`agy`) mantêm o processo
vivo entre turnos, fazem streaming de eventos `ai-event` (`delta`/`message`/
`completed`), suportam `ai_cli_cancel` e `ai_cli_disconnect` e recebem
`--mcp-config` apontando para o modo `--ai-mcp` e um bridge TCP local automático
(porta efêmera + token) para aprovação de mutações (`ai-link-request`/
`complete_ai_link_request`); validado por `scripts/cli_smoke.py` (ferramentas
read-only via MCP e aprovação de `link_note_mentions` pelo bridge) e pela
paridade Rust vs Blood.

```sh
PATH="$HOME/.cargo/bin:$PATH" cargo build --locked --manifest-path ../backend/Cargo.toml
blood build -o ./omega-notes-backend
python3 scripts/parity.py
```

## Lint

`blood lint` roda com **0 warnings** (`status 0`). `blood-lint.json` permite
exceções justificadas para achados de estilo que não são erros de segurança ou
protocolo: `clone_in_loop` (cópias em loops de eventos onde o valor original é
mutado depois), `empty_catch_swallow`/`silent_catch` (escritas de eventos e
parsers best-effort que não podem propagar falha) e `unwired_export` (helpers
públicos exercitados pelos testes de contrato). Os `advice` restantes são
sugestões de micro-otimização (`needless_clone` etc.) e não bloqueiam o lint.

## Limitações atuais (próxima etapa)

- AI: `ai_installed_providers` usa `std.sys.which`; `ai_cli_connect/status/models`
  e `ai_cli_send` one-shot executam os CLIs reais (`claude`/`opencode`/`agy`) via
  processo. O cliente Codex app-server JSON-RPC agora é **persistente**: um worker
  dedicado (`ai_session.codex_worker`, task em `scope`) é dono do `PipeChild` do
  `codex app-server`, mantém um único processo entre chamadas e um loop contínuo de
  leitura/escrita. Cobre `initialize`/`initialized`/`account/read`/`model/list`/
  `account/login/start`, `thread/start` reutilizando thread por vault, `turn/start`
  com retorno imediato, notificações contínuas em `{"event":"ai-event","payload":...}`
  (`delta`/`message`/`completed`/`error`/`account`), `turn/steer` e
  `turn/interrupt` via `ai_cancel`, além de `item/tool/call` executando as
  ferramentas de notas (`list_notes`, `search_notes`, `get_recent_notes`, `read_note`,
  `read_notes`, `get_note_outline`, `read_note_section`, `get_note_segments`,
  `read_note_segment`, `link_note_mentions` (com revisão/proteção e aprovação
  `ai-link-request`/`complete_ai_link_request`), `read_study_context`
  (snapshot preparado por `prepare_study_context`/validate/release), `get_kanban_board`,
  `list_note_connections`, `get_vault_overview`, `find_unresolved_links`,
  `find_connection_path`) e
  `dynamicTools`/`developerInstructions` no `thread/start`; antes da thread o worker
  faz `config/read` e envia `config` desabilitando os `mcp_servers` configurados
  (mesmos flags de features/web_search do Rust, MCP desligado). O
  histórico do chat Codex do vault é restaurado como transcrição JSON no primeiro
  `turn/start` de uma thread (até 40 mensagens / 60k caracteres), igual ao Rust.
  Validado por `scripts/ai_codex_smoke.py` (fake `codex` persistente: connect/status/
  models/login, histórico no turn/start, tool calls incluindo aprovação de
  `link_note_mentions` e `read_study_context`, steer, cancel/interrupt, eventos)
  e pela paridade Rust vs Blood de AI/eventos em `scripts/parity.py`. Ainda faltam
  Alguns fluxos secundários do core ainda fora do harness completo (comandos
  administrativos, CLI persistente com streaming/sessões e detalhes de MCP bridge
  para todos os provedores).
- Journal persistente de rename (`.rename-in-progress` + `manifest.json`) foi
  portado com rollback/recover/commit.
- Observer incremental de mudanças externas portado (snapshot por observer, TTL,
  diff pendente por token, acknowledge e `notes_changes` incremental).
- `scripts/radio_registry_smoke.py`: registra 80 estações em memória (sem
  `.media-remote.json`), valida rejeição HTTPS e faz milhares de streams com
  Range em soak padrão de 15s (`OMEGA_RADIO_SOAK_SECONDS` ajusta 6–60s),
  verificando também crescimento de RSS do processo.
- `fetch_url_title` segue redirects manualmente (máx. 5), revalidando cada
  destino com `safe_redirect_target`/`is_safe_target_url` (bloqueia localhost,
  IPs privados, credenciais e esquemas não HTTP/HTTPS); coberto por testes em
  `core_tests.blood`.
- `scripts/stress_smoke.py`: mede CPU idle (0 ticks/1.2s), verifica streaming de
  mídia >200 MiB sem buffer em RAM (RSS estável) e integridade do `Content-Length`.
- Canais: `stream_note_summaries` emite eventos `{"channel":"<id>","payload":{"event":"item"|"complete","data":...}}` e atualiza snapshot externo quando solicitado; paridade validada no harness.
- `media/stream`: handler HTTP/1.1 local, ranges, CORS, listener TCP/accept loop,
  proxy ao vivo de rádio (`web.fetch_audio_bytes`) e validação de URL pública;
  o `main` agora inicia o listener em loopback, injeta porta/token reais no
  `AppContext` e serve requisições em paralelo ao protocolo via task `PoolTasks`
  (encerrando com flag de shutdown). Streaming real via URL tokenizada foi testado
  com o binário do backend.
- Cache `.note-summaries.json`, journal persistente de rename e observer
  incremental de mudanças externas já foram portados.
