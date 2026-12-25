# Publicação e atualização desktop

O desktop compartilha SolidJS, o app Electrobun (`apps/desktop/app/electrobun`) e o backend em Blood (`apps/desktop/backend`). Linux x64 usa WebKitGTK nativo e publica `.deb`/`.rpm` via `nFPM`; Windows x64 usa Edge WebView2 nativo e publica o instalador NSIS `.exe` via `makensis`. macOS e AppImage não fazem parte do produto.

## Desenvolvimento e builds

`make dev` e `make build-desktop` compilam o backend Blood, o frontend (`VITE_DESKTOP_RUNTIME=electrobun`) e o bundle Electrobun. `make package-linux` (`nFPM`) e `make package-windows` (`NSIS`) geram os instaladores em `apps/desktop/release`.

## Atualizações

Ambos os sistemas consultam o mesmo `native-latest.json` com a mesma chave Minisign (`apps/desktop/app/key.txt`), mantendo 100% de compatibilidade com usuários já instalados (`≤ v0.8.15` em Electron/Linux ou Tauri/Windows):

- Linux: o backend baixa `.deb` ou `.rpm` (`packages.linux-x86_64`), valida a assinatura Minisign e instala via APT/DNF com Polkit. O `.deb`/`.rpm` mantém `name: omega-notes` e cria o symlink `/opt/Ômega Notes/omega-notes` para o `app.relaunch()` do Electron antigo.
- Windows: o instalador NSIS aceita `/P /S /R /UPDATE /D=`, reutiliza a chave `Uninstall\Ômega Notes` do Tauri e é compatível tanto com o `tauri-plugin-updater` da `v0.8.15` quanto com o updater Windows do backend Blood (`platforms.windows-x86_64`).
- Na primeira abertura do Electrobun, `storage-migration.ts` migra automaticamente as chaves `omega-*` do LevelDB legado (Electron Linux ou WebView2 Tauri Windows) sem perda de preferências.

## CI e publicação

Ao enviar uma tag `vX.Y.Z`, o GitHub Actions compila os pacotes Linux e Windows com Electrobun + Blood, assina os 3 instaladores, verifica todas as assinaturas com `omega-notes-backend --verify-update`, gera `native-latest.json` e publica a release.

Atualize a versão em `apps/desktop/package.json`; `make release-prepare` (ou `bun scripts/release.mjs prepare`) sincroniza `app/electrobun/electrobun.config.ts`, `backend/package.blood` e `backend/src/updater_config.blood`. Acrescente `## vX.Y.Z` em `changelog.md` e envie a tag. O workflow:

1. Compila o bundle Electrobun + backend Blood no Linux (`nFPM` → `.deb`/`.rpm`) e no Windows (`makensis` → `Omega.Notes_<ver>_x64-setup.exe`).
2. Assina `.deb`, `.rpm` e `.exe` com `cargo packager signer sign` (usando `UPDATER_PRIVATE_KEY` / `UPDATER_PRIVATE_PASSWORD`) e verifica as 3 assinaturas com o binário Blood (`--verify-update`).
3. Gera `native-latest.json` com `packages.linux-x86_64` e `platforms.windows-x86_64`, além dos aliases estáveis (`omega-notes-windows-x64.exe`, `omega-notes-ubuntu-x64.deb`, `omega-notes-fedora-x64.rpm`).
4. Cria uma release em rascunho, envia os instaladores, assinaturas e manifesto, e publica ao final.

No GitHub Actions, configure os secrets `UPDATER_PRIVATE_KEY` e `UPDATER_PRIVATE_PASSWORD`, correspondentes à chave pública em `apps/desktop/app/key.txt`. Nenhuma chave privada entra nos pacotes.

Uma release publicada não deve receber pacotes novos. Crie uma versão maior; o workflow permite repetir uma release que ainda esteja em rascunho.

## Checklist manual opcional

Este checklist fica fora do workflow de publicação. Se quiser validar a experiência manualmente, confira edição e salvamento, seleção de vault, importação/drag-drop/clipboard de imagens e GIFs, estudos e IA, terminal e cancelamento, timer, bandeja, janela, teclado, mudança de monitor, escala e retomada de suspensão. Também valide atualização com Polkit no Fedora/Ubuntu e com o updater no Windows, incluindo cancelamento de senha e falha de salvamento.
