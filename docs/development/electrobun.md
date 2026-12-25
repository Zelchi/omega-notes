# Bridge desktop Electrobun e empacotamento próprio

Esta é a bridge unificada descrita no `plan2.md`, criada em paralelo às bridges
legadas (`bridge/electron` e `bridge/tauri`) e sem remover nenhuma delas ainda —
o cutover/remoção do legado (Fase 7) depende de uma release estável validada em
produção no Linux e no Windows.

## Componentes

- `apps/desktop/bridge/electrobun/` — bridge TypeScript/Bun:
  - `src/bun/backend.ts`: processo `omega-notes-backend` via `Bun.spawn`, JSON-lines,
    limites de 256 MiB/128 requisições/15 min, startup de 30 s e parada graciosa
    (`stdin.end()` + kill após 5 s).
  - `src/bun/media-assets.ts`: servidor loopback `127.0.0.1:0` com token UUIDv7,
    `GET /image/<token>/<vaultId>/<imageId>` e `POST /stage-drop/<token>`.
  - `src/bun/single-instance.ts`: Unix socket (`$XDG_RUNTIME_DIR` ou `/tmp`) no
    Linux; arquivo de lock + TCP loopback autenticado no Windows.
  - `src/bun/storage-migration.ts`: leitura de LevelDB legado (Electron Linux e
    WebView2 Tauri Windows, log/WriteBatch + tabelas `.ldb`/Snappy) com validação
    `validateStorageSnapshot`, backup `0600` e marcador idempotente
    `migrated-storage-v1.json`; mantém `--import-settings`. O teste
    `storage-migration.test.mjs` inclui um arquivo `.log` real produzido pelo
    Electron 45 (`test/fixtures/electron-leveldb/000003.log`).
  - `src/bun/tray.ts`: 4 ícones/labels dinâmicos e ações `omega-tray-action`.
  - `src/bun/index.ts`: janela frameless/transparente, RPC `Electroview.defineRPC`,
    19 comandos de host (+ `get_image_base_url`), allowlist compartilhada
    `bridge/backend-commands.json`, updater unificado e limpeza de instaladores.
- `apps/desktop/bridge/backend-commands.json` — allowlist compartilhada (81 comandos).
- `apps/desktop/frontend/src/shared/lib/desktop-electrobun.ts` — adaptador
  `window.omegaDesktop` sobre `electrobun/view` (RPC + staging de drag-drop).
- `apps/desktop/packaging/linux/nfpm.yaml` + `.desktop` — `.deb`/`.rpm` declarativos.
- `apps/desktop/packaging/windows/installer.nsi` — NSIS compatível com `/P /S /R
  /UPDATE /D=`, upgrade in-place do Tauri e chave Uninstall reutilizada.

## Comandos

```sh
cd apps/desktop/bridge/electrobun && bun install --frozen-lockfile && bun x electrobun prepare
node scripts/desktop-electrobun.mjs dev     # Vite HMR + Electrobun dev
node scripts/desktop-electrobun.mjs build   # compila backend Blood + frontend + bundle
node scripts/desktop-package.mjs linux      # nfpm -> release/*.deb + *.rpm
node scripts/desktop-package.mjs windows    # makensis -> release/Omega.Notes_*_x64-setup.exe
bun test apps/desktop/bridge/electrobun/test/
```

`VITE_DESKTOP_RUNTIME=electrobun` usa CSP `img-src ... http://127.0.0.1:*`,
assets PDF.js relativos (`./pdfjs/...`) e URLs de imagem `imageBaseUrl/token`.
`OMEGA_BACKEND=rust` no script de build compila o backend Rust pelo Cargo; o
padrão compila Blood.

## Empacotamento e compatibilidade de upgrade

- Linux: `nfpm` mantém `name: omega-notes`, instala o bundle extraído em
  `/opt/omega-notes/`, cria `/opt/omega-notes/omega-notes` (wrapper para
  `bin/launcher`), `/usr/bin/omega-notes` e o symlink de compatibilidade
  `/opt/Ômega Notes/omega-notes` para o `app.relaunch()` do Electron ≤ v0.8.15.
- Windows: o NSIS instala em `%LOCALAPPDATA%\Ômega Notes`, reutiliza a chave
  `Uninstall\Ômega Notes`, aguarda até 10 s pelos processos antigos, remove
  binários Tauri órfãos sem tocar em `Documentos`, verifica WebView2 e relança o
  novo launcher em `/P`/`/R`.
- Updater: `updates.blood`/`updates.rs` aceitam `platforms["windows-x86_64"]`
  (`.exe` Minisign + NSIS `/P /R`); no Windows via bridge Electrobun o backend
  recebe `OMEGA_WINDOWS_UPDATER=1` (evitando conflito com o Tauri legado), e
  `installed_format()` retorna `exe`. No Linux continua `deb`/`rpm` via
  `pkexec apt-get|dnf`; o updater do backend ainda verifica Minisign/TLS pelo
  caminho auditado documentado em `blood-cutover.md`.
- `scripts/desktop-release.mjs`: `prepare` sincroniza versão/chave em Electron,
  Tauri, Electrobun, `package.blood` e `updater_config.blood`; `sign` assina
  `.deb`, `.rpm` e `.exe` com `cargo packager signer sign`, verifica com
  `omega-notes-backend --verify-update` e gera o mesmo `native-latest.json`.

## CI

- `.github/workflows/quality.yml`: job `blood-windows` (Blood `.exe` real +
  sidecar Tauri) e job `desktop-electrobun` em `[ubuntu-22.04, windows-2022]`
  (bun 1.4.5, Blood 0.0.22, testes da bridge, build frontend/bundle, nfpm/inspeção
  `.deb`/`.rpm` + smoke `xvfb`, NSIS + instalação silenciosa/desinstalação).
- `.github/workflows/release.yml`: build/empacotamento Electrobun por SO e
  assinatura/publicação unificada `.deb`/`.rpm`/`.exe` com aliases estáveis.

## Pendências externas (não executáveis neste ambiente Linux)

- Execução verde observada dos jobs `windows-2022` (`blood-windows` e
  `desktop-electrobun`) e dos testes E2E de upgrade real `v0.8.15` → Electrobun
  em VMs limpas Ubuntu/Fedora/Windows, incluindo assinatura/notarização.
- Cutover/remoção de `bridge/electron` e `bridge/tauri` (Fase 7) após uma
  release oficial Electrobun estável.
