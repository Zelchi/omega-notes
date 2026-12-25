# Arquitetura do desktop

O desktop combina o frontend SolidJS (`apps/desktop/frontend`), duas cascas nativas sobre o mesmo contrato `window.omegaDesktop` — **Electron** no Linux (`apps/desktop/app/electron`, `.deb`/`.rpm` via `electron-builder`) e **Electrobun** no Windows (`apps/desktop/app/electrobun`, Edge WebView2 nativo + `NSIS`) — e o backend unificado em **Blood** (`apps/desktop/backend`).

## Interface e fronteiras

O frontend consome uma API comum em `apps/desktop/frontend/src/shared/lib/desktop.ts`:
- No Linux (Electron), `apps/desktop/app/electron/preload.cjs` injeta `window.omegaDesktop` por IPC e `main.mjs` serve imagens e assets PDF.js via `omega-image://`.
- No Windows (Electrobun), `desktop-electrobun.ts` implementa `window.omegaDesktop` sobre `electrobun/view` (RPC + servidor loopback tokenizado para imagens/drag-drop e `./pdfjs/`).
- No navegador (dev/web), as implementações `browser-*.repository.ts` mantêm fallbacks locais.

Ambos os hosts validam comandos contra a allowlist compartilhada `apps/desktop/app/commands.json`, argumentos e URLs, e conversam com o backend Blood por `stdin`/`stdout` JSON-lines. O WebView não recebe acesso Node. Navegação externa, seletores de arquivo, comandos de janela e bandeja ficam no host.

Os canais de `stream_note_summaries` e `read_studies` podem continuar emitindo eventos depois da resposta RPC; `shared/lib/desktop.ts` os mantém registrados até o evento `exit`.

## Backend Blood

`apps/desktop/backend` implementa o protocolo JSON-lines (`ready`, `id`/`result`/`error`, `protocolError`) em `src/protocol/`, o dispatch dos comandos (`src/protocol/dispatch.blood`), armazenamento local (`src/storage/`), vaults (`src/vaults/`), mídia (`src/media/`), IA (`src/ai/`), estudos e updater (`src/updates/`). Os nomes e campos de argumentos são conferidos entre os consumidores do frontend, `backend/src/protocol/{dispatch,long_commands,server}.blood` e `app/commands.json` pelos testes de contrato `desktop-command-contract.test.mjs` e `desktop-channel-contract.test.mjs`.

## Mídia e drag-and-drop

`apps/desktop/app/electrobun/src/bun/media-assets.ts` sobe um servidor loopback `127.0.0.1:0` com token e rotas `GET /image/<token>/<vaultId>/<imageId>` e `POST /stage-drop/<token>`. O backend serve mídia/streams por rotas tokenizadas próprias, com suporte a ranges e CORS.

## Janela, instância e bandeja

- `src/bun/single-instance.ts`: Unix socket no Linux; lock + TCP loopback autenticado no Windows.
- `src/bun/tray.ts`: ícones, labels e ação `omega-tray-action`.
- `src/bun/storage-migration.ts`: migra dados legados de instalações `≤ v0.8.15` (Electron/LevelDB e Tauri WebView2) com validação, backup `0600` e marcador idempotente `migrated-storage-v1.json`.

## Updater

Linux e Windows compartilham o updater em `apps/desktop/backend/src/updates/` (`service.blood`, `minisign.blood`, `semver.blood`, `config.blood`), consultando `native-latest.json` com assinatura Minisign (`apps/desktop/app/key.txt`):

- Linux: baixa `.deb`/`.rpm` (`packages.linux-x86_64`), valida Minisign e instala via APT/DNF com Polkit.
- Windows: com `OMEGA_WINDOWS_UPDATER=1` (ativado pelo Electrobun), baixa `platforms["windows-x86_64"]` (`.exe`), valida Minisign e executa o NSIS com `/P /R`, mantendo compatibilidade com instalações Tauri `≤ v0.8.15`.

`scripts/release.mjs prepare` sincroniza versão e chave em `electrobun.config.ts`, `package.blood` e `src/updates/config.blood`; `sign` assina e verifica os instaladores e monta o manifesto.

## Segurança

A CSP é injetada no build pelo plugin de `apps/desktop/frontend/vite.config.ts` (`transformIndexHtml`). O `index.html` de origem não tem CSP; em desenvolvimento a proteção fica a cargo do host/Vite. O backend usa validação fail-closed de URLs, limites de mensagens/requisições e caminhos de escrita atômicos.

## Compatibilidade e verificação

Os testes de contrato do frontend e do app cobrem comandos, canais, updater, empacotamento declarativo, mídia e instância única. `make test`, `make test-app`, `make test-backend`, `make typecheck` e `make build` são a verificação local; `.github/workflows/quality.yml` valida Linux e Windows.
