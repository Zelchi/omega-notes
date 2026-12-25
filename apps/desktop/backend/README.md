# Backend Blood

Backend do desktop Ômega Notes implementado em **Blood**. Comunica-se com o app Electrobun por JSON-lines em `stdin`/`stdout` e concentra protocolo, armazenamento, vaults, mídia, IA, estudos e updater.

```sh
cd apps/desktop/backend
blood pkg fetch
blood check
blood lint
blood test
blood build -o ./omega-notes-backend
./omega-notes-backend --documents-dir DIR --cache-dir DIR
```

Na raiz do repositório, `make test-backend` executa `blood check`, `blood lint`, `blood test`, build e os smokes Python. `make dev` e `make build-desktop` compilam o backend automaticamente com `blood pkg fetch` antes do build. Em um clone novo, `blood pkg fetch` baixa/verifica as dependências oficiais (`http`, `schedule`, `tls`, `tls.io`) para o cache do Blood.

## Rodar o desktop com este backend

```sh
export PATH="$HOME/.blood/bin:$PATH"
OMEGA_DEV_DOCUMENTS=/tmp/omega-notes-test \
OMEGA_DEV_PROFILE=/tmp/omega-notes-profile \
make dev
```

`make dev` compila este pacote e passa o binário ao Electrobun via `OMEGA_BACKEND`. Para usar um binário já compilado em outro caminho, defina `OMEGA_BACKEND=/caminho/absoluto/omega-notes-backend`. Use `OMEGA_DEV_DOCUMENTS`/`OMEGA_DEV_PROFILE` para dados isolados.

O updater é configurado a partir de `apps/desktop/app/updater.json` e da versão em `apps/desktop/package.json`:

```sh
bun apps/desktop/backend/scripts/generate-updater-config.mjs
```

## Módulos

- `src/notes/` — modelos `.omega`, validação, documento texto/canvas, IO atômico, repositório, lixeira, títulos de referência, links, estatísticas e comandos.
- `src/vaults/` — registro, criação/renomeação/troca/exclusão de vaults, detalhes, tarefas do pomodoro, kanban e biblioteca/realces de PDFs.
- `src/app/` — runtime/estado ativo, setup, biblioteca (summaries, criação, save com conflito externo e limpeza de mídias órfãs, rename, delete/restore).
- `src/storage.blood` — escrita atômica, backup, checagem de conflito, `.key`.
- `src/images/` e `src/media/` — importação, deduplicação, resolução e remoção de imagens/áudio/vídeo; parser de rotas tokenizadas, ranges HTTP, CORS, content-types, streams locais (PDF/áudio/vídeo) e rádio remota.
- `src/pomodoro.blood` — timer persistido, fases e configurações.
- `src/web.blood` — validação de URLs públicas e extração de título HTML.
- `src/updates.blood` — manifesto, seleção de pacote, download e verificação Minisign (Ed25519/BLAKE2b).
- `src/ai/` — submódulos `state`, `chat`, `tools`, `markdown_segments`, `cli_providers`, `study_context` e `studies` (namespace `omega_notes.ai`), cobrindo chats, providers, comandos AI e armazenamento de estudos.
- `src/dispatch.blood` + `src/main.blood` — dispatch dos comandos e protocolo JSON-lines (`ready`, `id`/`result`/`error`, `protocolError`).

O modo Gambiarra e o terminal PTY foram removidos do projeto; o pacote `pty` não faz parte da árvore. O servidor MCP `--ai-mcp` é coberto por `scripts/mcp_smoke.py`.

## Smokes

Com o binário Blood compilado:

```sh
python3 scripts/ai_codex_smoke.py
python3 scripts/mcp_smoke.py
python3 scripts/cli_smoke.py
python3 scripts/opencode_smoke.py
python3 scripts/async_smoke.py
python3 scripts/media_concurrency_smoke.py
python3 scripts/stress_smoke.py
python3 scripts/radio_registry_smoke.py
```

- `async_smoke.py`: um `stream_note_summaries` longo não bloqueia `list_vaults` concorrente.
- `media_concurrency_smoke.py`: múltiplas conexões simultâneas no servidor de mídia.
- `stress_smoke.py`: CPU idle, streaming de mídia >200 MiB sem buffer em RAM e integridade de `Content-Length`.
- `radio_registry_smoke.py`: registro de estações em memória, rejeição HTTPS e soak de streams com Range (`OMEGA_RADIO_SOAK_SECONDS` ajusta 6–60s).
- `cli_smoke.py`: sessões CLI persistentes (`claude`/`agy`), streaming `ai-event`, `ai_cli_cancel`/`ai_cli_disconnect`, `--mcp-config`/`--ai-mcp` e aprovação de `link_note_mentions`.
- `ai_codex_smoke.py`: `codex app-server` persistente, tool calls, aprovação de links, `read_study_context`, steer/cancel/interrupt e eventos.

## Lint

`blood lint` roda com **0 warnings** (`status 0`). `blood-lint.json` permite exceções justificadas para achados de estilo que não são erros de segurança ou protocolo: `clone_in_loop`, `empty_catch_swallow`/`silent_catch` e `unwired_export`. Os `advice` restantes são sugestões de micro-otimização e não bloqueiam o lint.

## Comportamento relevante

- Canais: `stream_note_summaries` emite eventos `{"channel":"<id>","payload":{"event":"item"|"complete","data":...}}` e atualiza snapshot externo quando solicitado; `read_studies` segue o mesmo contrato.
- Reads de notas: cancelamento, validação de vault e concorrência são cobertos pelos testes/smokes; `notes_changes`/`acknowledge_note_changes` mantenem observer incremental com snapshot, TTL, diff por token e acknowledge.
- Rename: journal persistente (`.rename-in-progress` + `manifest.json`) com rollback/recover/commit.
- Mídia/HTTP: camadas fail-closed por finalidade (`ClientFetch` estrito para updater/música; override público sem IP privado para `fetch_url_title`; OpenCode restrito a `127.0.0.1`); Minisign incremental em chunks de 64 KiB; chaves externas em `std.SecureMap`.
- Atualização: `updates.blood` aceita `packages.linux-x86_64` (`.deb`/`.rpm` via APT/DNF/Polkit) e `platforms.windows-x86_64` (`.exe` com `/P /R`); no Windows o Electrobun passa `OMEGA_WINDOWS_UPDATER=1`.
- IA: provedores Codex, Claude Code, OpenCode e Antigravity; `ai_installed_providers` usa `std.sys.which`; Codex usa `codex app-server` persistente por worker; sessões CLI persistentes com streaming de eventos.
- `--ai-mcp`: initialize/ping/tools/list/tools/call, propósito chat/estudo e bridge TCP local opcional para aprovação de mutações.

## Estrutura de testes

Os testes Blood ficam em `src/**/tests` e nos módulos `*_tests.blood`; os smokes em Python exercitam o binário compilado, o protocolo JSON-lines, canais, MCP e fluxos externos com CLIs falsos.
