# App desktop Electrobun e empacotamento próprio

O desktop roda exclusivamente sobre **Electrobun + Blood**, com o app em `apps/desktop/app/electrobun/`, o backend em `apps/desktop/backend/` e empacotamento próprio em `apps/desktop/packaging/`. As bridges legadas Electron/Tauri e o backend Rust foram removidos; a compatibilidade de atualização in-place para instalações `≤ v0.8.15` é mantida pelo updater e pelos instaladores.

## Componentes

- `apps/desktop/app/electrobun/` — aplicativo TypeScript/Bun:
  - `src/bun/backend.ts`: processo `omega-notes-backend` via `Bun.spawn`, JSON-lines, limites de 256 MiB/128 requisições/15 min, startup de 30 s e parada graciosa (`stdin.end()` + kill após 5 s).
  - `src/bun/media-assets.ts`: servidor loopback `127.0.0.1:0` com token UUIDv7, `GET /image/<token>/<vaultId>/<imageId>` e `POST /stage-drop/<token>`.
  - `src/bun/single-instance.ts`: Unix socket (`$XDG_RUNTIME_DIR` ou `/tmp`) no Linux; arquivo de lock + TCP loopback autenticado no Windows.
  - `src/bun/storage-migration.ts`: leitura de LevelDB legado (Electron Linux e WebView2 Tauri Windows, log/WriteBatch + tabelas `.ldb`/Snappy) com validação `validateStorageSnapshot`, backup `0600` e marcador idempotente `migrated-storage-v1.json`; mantém `--import-settings`. O teste `storage-migration.test.mjs` inclui um arquivo `.log` real produzido pelo Electron 45 (`test/fixtures/electron-leveldb/000003.log`).
  - `src/bun/tray.ts`: 4 ícones/labels dinâmicos e ações `omega-tray-action`.
  - `src/bun/index.ts`: janela frameless/transparente, RPC `Electroview.defineRPC`, 19 comandos de host (+ `get_image_base_url`), allowlist compartilhada `app/backend-commands.json`, updater unificado e limpeza de instaladores.
- `apps/desktop/app/backend-commands.json` — allowlist compartilhada dos comandos.
- `apps/desktop/frontend/src/shared/lib/desktop-electrobun.ts` — adaptador `window.omegaDesktop` sobre `electrobun/view` (RPC + staging de drag-drop).
- `apps/desktop/backend/` — backend em Blood, compilado para `omega-notes-backend`.
- `apps/desktop/packaging/linux/nfpm.yaml` + `.desktop` — `.deb`/`.rpm` declarativos.
- `apps/desktop/packaging/windows/installer.nsi` — NSIS compatível com `/P /S /R /UPDATE /D=`, upgrade in-place do Tauri e chave Uninstall reutilizada.

## Comandos

```sh
make install
make dev                                    # Blood + Vite HMR + Electrobun dev
make build-desktop                          # Blood + frontend + bundle Electrobun
make package-linux                          # nfpm -> release/*.deb + *.rpm
make package-windows                        # makensis -> release/Omega.Notes_*_x64-setup.exe
make test-app                        # testes do app Electrobun + Blood
```

Equivalem aos scripts `bun scripts/desktop.mjs dev|build` e `bun scripts/package.mjs linux|windows`. O `OMEGA_BACKEND=/caminho/omega-notes-backend` permite usar um binário Blood já compilado.

`VITE_DESKTOP_RUNTIME=electrobun` usa CSP `img-src ... http://127.0.0.1:*`, assets PDF.js relativos (`./pdfjs/...`) e URLs de imagem `imageBaseUrl/token`.

## Empacotamento e compatibilidade de upgrade

- Linux: `nfpm` mantém `name: omega-notes`, instala o bundle extraído em `/opt/omega-notes/`, cria `/opt/omega-notes/omega-notes` (wrapper para `bin/launcher`), `/usr/bin/omega-notes` e o symlink de compatibilidade `/opt/Ômega Notes/omega-notes` para o `app.relaunch()` do Electron ≤ v0.8.15.
- Windows: o NSIS instala em `%LOCALAPPDATA%\Ômega Notes`, reutiliza a chave `Uninstall\Ômega Notes`, aguarda até 10 s pelos processos antigos, remove binários Tauri órfãos sem tocar em `Documentos`, verifica WebView2 e relança o novo launcher em `/P`/`/R`.
- Updater: `updates.blood` aceita `platforms["windows-x86_64"]` (`.exe` Minisign + NSIS `/P /R`); no Windows o backend recebe `OMEGA_WINDOWS_UPDATER=1`, e `installed_format()` retorna `exe`. No Linux continua `deb`/`rpm` via `pkexec apt-get|dnf`.
- `scripts/release.mjs`: `prepare` sincroniza versão/chave em Electrobun, `package.blood` e `updater_config.blood`; `sign` assina `.deb`, `.rpm` e `.exe` com `cargo packager signer sign`, verifica com o binário Blood (`omega-notes-backend --verify-update`) e gera `native-latest.json`.

## CI

- `.github/workflows/quality.yml`: jobs `frontend-and-web`, `blood-linux`, `blood-windows` e `desktop-electrobun` em `[ubuntu-22.04, windows-2022]` (Bun 1.4.5, Blood 0.0.22, testes do app, build frontend/bundle, nfpm/inspeção `.deb`/`.rpm` + smoke `xvfb`, NSIS + instalação silenciosa/desinstalação).
- `.github/workflows/release.yml`: build/empacotamento Electrobun por SO e assinatura/publicação unificada `.deb`/`.rpm`/`.exe` com aliases estáveis.
- `.github/workflows/pages.yml`: build e publicação do site Astro com Bun.

## Pendências externas (não executáveis neste ambiente Linux)

- Execução verde observada dos jobs `windows-2022` e dos testes E2E de upgrade real `v0.8.15` → Electrobun em VMs limpas Ubuntu/Fedora/Windows, incluindo assinatura/notarização.
