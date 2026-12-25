# Arquitetura do desktop

O desktop combina o frontend SolidJS (`apps/desktop/frontend`), o host **Electron** (`apps/desktop/app/electron`, empacotado com `electron-builder` em `.deb`/`.rpm` no Linux e instalador NSIS `.exe` no Windows) e o backend unificado em **Blood** (`apps/desktop/backend`).

## Interface e fronteiras

O frontend consome uma API comum em `apps/desktop/frontend/src/shared/lib/desktop.ts`:
- `apps/desktop/app/electron/src/preload.ts` injeta `window.omegaDesktop` via `contextBridge`/IPC; `main.ts` valida comandos contra `apps/desktop/app/commands.json` e serve imagens e assets PDF.js via `omega-image://`.
- No navegador (dev/web), as implementações `browser-*.repository.ts` mantêm fallbacks locais.

O host Electron valida comandos, argumentos e URLs, e conversa com o backend Blood por `stdin`/`stdout` JSON-lines. O renderer não recebe acesso Node (`contextIsolation`, `sandbox` e `nodeIntegration: false`). Navegação externa, seletores de arquivo, comandos de janela e bandeja ficam no processo principal.

Os canais de `stream_note_summaries` e `read_studies` podem continuar emitindo eventos depois da resposta RPC; `shared/lib/desktop.ts` os mantém registrados até o evento `exit`.

## Backend Blood

`apps/desktop/backend` implementa o protocolo JSON-lines (`ready`, `id`/`result`/`error`, `protocolError`) em `src/protocol/`, o dispatch dos comandos (`src/protocol/dispatch.blood`), armazenamento local (`src/storage/`), vaults (`src/vaults/`), mídia (`src/media/`), IA (`src/ai/`), estudos e updater (`src/updates/`). Os nomes e campos de argumentos são conferidos entre os consumidores do frontend, `backend/src/protocol/{dispatch,long_commands,server}.blood` e `app/commands.json` pelos testes de contrato `desktop-command-contract.test.mjs` e `desktop-channel-contract.test.mjs`.

## Mídia e drag-and-drop

`apps/desktop/app/electron/src/image-protocol.ts` registra o protocolo privilegiado `omega-image://`, servindo imagens do vault ativo via `resolve_note_image_path` e os assets estáticos do PDF.js (`omega-image://static/pdfjs/<pasta>/...`) do pacote ou do `pdfjs-dist` em desenvolvimento. O backend serve áudio, vídeo e PDFs por rotas tokenizadas próprias em `127.0.0.1` com suporte a ranges e CORS.

O drag-and-drop de arquivos usa `webUtils.getPathForFile` exposto pelo preload (`window.omegaDesktop.pathForFile`); não há servidor loopback de staging no host.

## Janela, instância, bandeja e dados

- `apps/desktop/app/electron/src/main.ts`: `app.requestSingleInstanceLock()`, janela frameless/transparente, bandeja com ícones e labels dinâmicos, permissões e diálogos.
- `apps/desktop/app/electron/src/tray-menu.ts`: labels dinâmicos, variante de ícone e menu da bandeja.
- `apps/desktop/app/electron/src/storage.ts`: importação explícita `--import-settings` e, no Windows, migração automática das chaves `omega-*` do LevelDB legado do WebView2 de versões anteriores (`≤ v0.8.15` Tauri e builds Windows pré-Electron) com validação, backup `0600` e marcador idempotente `migrated-storage-v1.json`. No Linux a persistência existente do Electron é mantida sem reimportação.
- No Windows, `main.ts` define `OMEGA_WINDOWS_UPDATER=1` antes de iniciar o backend.

## Updater

Linux e Windows compartilham o updater em `apps/desktop/backend/src/updates/` (`service.blood`, `minisign.blood`, `semver.blood`, `config.blood`), consultando `native-latest.json` com assinatura Minisign (`apps/desktop/app/key.txt`):

- Linux: baixa `.deb`/`.rpm` (`packages.linux-x86_64`), valida Minisign e instala via APT/DNF com Polkit; o Electron reinicia via `app.relaunch()`.
- Windows: com `OMEGA_WINDOWS_UPDATER=1`, baixa `platforms["windows-x86_64"]` (`.exe`), valida Minisign e executa o instalador NSIS silencioso com `/S --updated --force-run`; o Electron encerra para o instalador substituir os arquivos e relançar o app. O NSIS reutiliza a pasta `%LOCALAPPDATA%\Ômega Notes`, as chaves `Software\Ômega Notes` e `Uninstall\Ômega Notes` e limpa binários legados de instalações anteriores (Tauri `≤ v0.8.15` e builds Windows pré-Electron), evitando entradas duplicadas.

`scripts/release.mjs prepare` sincroniza versão e chave em `backend/package.blood` e `backend/src/updates/config.blood`; `sign` assina e verifica os instaladores e monta o manifesto.

## Segurança

A CSP é injetada no build pelo plugin de `apps/desktop/frontend/vite.config.ts` (`transformIndexHtml`) com `img-src ... omega-image:` e `connect-src ... omega-image:`. O `index.html` de origem não tem CSP; em desenvolvimento a proteção fica a cargo do Vite. O backend usa validação fail-closed de URLs, limites de mensagens/requisições e caminhos de escrita atômicos.

## Compatibilidade e verificação

Os testes de contrato do frontend e do app cobrem comandos, canais, updater, empacotamento declarativo, migração de dados, mídia e instância única. `make test`, `make test-app`, `make test-backend`, `make typecheck` e `make build` são a verificação local; `.github/workflows/quality.yml` valida Linux e Windows.
