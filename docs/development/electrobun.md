# Apps desktop: Electron (Linux) e Electrobun (Windows)

O desktop usa **Electron** no Linux (`apps/desktop/app/electron`, empacotado com `electron-builder` em `.deb`/`.rpm`) e **Electrobun** no Windows (`apps/desktop/app/electrobun`, Edge WebView2 nativo + instalador NSIS em `apps/desktop/app/electrobun/packaging/installer.nsi`), ambos falando com o mesmo backend **Blood** (`apps/desktop/backend/`). A compatibilidade de atualização in-place para instalações `≤ v0.8.15` (Electron Linux e Tauri Windows) é mantida integralmente.

## Componentes

- `apps/desktop/app/electrobun/` — aplicativo TypeScript/Bun:
  - `src/bun/backend.ts`: processo `omega-notes-backend` via `Bun.spawn`, JSON-lines, limites de 256 MiB/128 requisições/15 min, startup de 30 s e parada graciosa (`stdin.end()` + kill após 5 s).
  - `src/bun/media-assets.ts`: servidor loopback `127.0.0.1:0` com token UUIDv7, `GET /image/<token>/<vaultId>/<imageId>` e `POST /stage-drop/<token>`.
  - `src/bun/single-instance.ts`: Unix socket (`$XDG_RUNTIME_DIR` ou `/tmp`) no Linux; arquivo de lock + TCP loopback autenticado no Windows.
  - `src/bun/storage-migration.ts`: leitura de LevelDB legado (Electron Linux e WebView2 Tauri Windows, log/WriteBatch + tabelas `.ldb`/Snappy) com validação `validateStorageSnapshot`, backup `0600` e marcador idempotente `migrated-storage-v1.json`; mantém `--import-settings`. O teste `storage-migration.test.mjs` inclui um arquivo `.log` real produzido pelo Electron 45 (`test/fixtures/electron-leveldb/000003.log`).
  - `src/bun/tray.ts`: 4 ícones/labels dinâmicos e ações `omega-tray-action`.
  - `src/bun/index.ts`: janela frameless/transparente, RPC `Electroview.defineRPC`, 19 comandos de host (+ `get_image_base_url`), allowlist compartilhada `app/commands.json`, updater unificado e limpeza de instaladores.
- `apps/desktop/app/commands.json` — allowlist compartilhada dos comandos.
- `apps/desktop/frontend/src/shared/lib/desktop-electrobun.ts` — adaptador `window.omegaDesktop` sobre `electrobun/view` (RPC + staging de drag-drop).
- `apps/desktop/backend/` — backend em Blood, compilado para `omega-notes-backend`.
- `apps/desktop/app/electron/` — host Electron (Linux) e `electron-builder.yml` (`.deb`/`.rpm`).
- `apps/desktop/app/electrobun/packaging/installer.nsi` — NSIS compatível com `/P /S /R /UPDATE /D=`, upgrade in-place do Tauri e chave Uninstall reutilizada.

## Comandos

```sh
make install
make dev                                    # Blood + Vite HMR (Electron Linux / Electrobun Windows)
make build-desktop                          # Electron .deb/.rpm no Linux; bundle Electrobun no Windows
make package-linux                          # electron-builder -> release/*.deb + *.rpm
make package-windows                        # makensis -> release/Omega.Notes_*_x64-setup.exe
make test-app                               # testes das bridges Electron e Electrobun
```

Equivalem aos scripts `bun scripts/desktop.mjs [electron|electrobun] dev|build` e `bun scripts/package.mjs linux|windows`. O `OMEGA_BACKEND=/caminho/omega-notes-backend` permite usar um binário Blood já compilado.

`VITE_DESKTOP_RUNTIME=electron` usa `omega-image://` para imagens e PDF.js; `VITE_DESKTOP_RUNTIME=electrobun` usa CSP `img-src ... http://127.0.0.1:*`, assets PDF.js relativos (`./pdfjs/...`) e URLs de imagem `imageBaseUrl/token`.

## Empacotamento e compatibilidade de upgrade

- Linux: `electron-builder` mantém `packageName: omega-notes`, `executableName: omega-notes` e `com.omegastudy.app.desktop`, preservando upgrade nativo direto a partir das versões `≤ v0.8.15`.
- Windows: o NSIS instala em `%LOCALAPPDATA%\Ômega Notes`, reutiliza a chave `Uninstall\Ômega Notes`, aguarda até 10 s pelos processos antigos, remove binários Tauri órfãos sem tocar em `Documentos`, verifica WebView2 e relança o novo launcher em `/P`/`/R`. O build embute `VCRUNTIME140.dll` ao lado do backend Blood, necessário em instalações limpas do Windows sem o runtime Visual C++.
- Updater: `updates.blood` aceita `platforms["windows-x86_64"]` (`.exe` Minisign + NSIS `/P /R`); no Windows o backend recebe `OMEGA_WINDOWS_UPDATER=1`, e `installed_format()` retorna `exe`. No Linux continua `deb`/`rpm` via `pkexec apt-get|dnf`.
- `scripts/release.mjs`: `prepare` sincroniza versão/chave em Electrobun, `package.blood` e `updater_config.blood`; `sign` assina `.deb`, `.rpm` e `.exe` com `minisign` (a partir de `UPDATER_PRIVATE_KEY`/`UPDATER_PRIVATE_PASSWORD`), verifica com o binário Blood (`omega-notes-backend --verify-update`) e gera `native-latest.json`.

## CI

- `.github/workflows/quality.yml`: jobs `frontend-and-web`, `blood-linux`, `blood-windows`, `desktop-linux` (Electron + Blood + smoke `xvfb` + `.deb`/`.rpm`) e `desktop-windows` (Electrobun + Blood + NSIS instalação/desinstalação silenciosa).
- `.github/workflows/release.yml`: build/empacotamento Electron no Linux e Electrobun + NSIS no Windows, com assinatura/publicação unificada `.deb`/`.rpm`/`.exe` e aliases estáveis.
- `.github/workflows/pages.yml`: build e publicação do site Astro com Bun.

## Pendências externas (não executáveis neste ambiente Linux)

- Execução verde observada dos jobs `windows-2022` e dos testes E2E de upgrade real `v0.8.15` → Electrobun em VMs limpas Ubuntu/Fedora/Windows, incluindo assinatura/notarização.
