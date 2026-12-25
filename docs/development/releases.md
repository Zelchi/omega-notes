# Publicação e atualização desktop

O desktop compartilha SolidJS e o backend em Blood (`apps/desktop/backend`). Linux x64 usa **Electron** (`apps/desktop/app/electron`) e publica `.deb`/`.rpm` via `electron-builder`; Windows x64 usa **Electrobun** (`apps/desktop/app/electrobun`, Edge WebView2 nativo) e publica o instalador NSIS `.exe` via `makensis`. macOS e AppImage não fazem parte do produto.

## Desenvolvimento e builds

`make dev` e `make build-desktop` selecionam automaticamente **Electron no Linux** e **Electrobun no Windows** (`bun scripts/desktop.mjs [electron|electrobun] dev|build`). `make package-linux` gera `.deb`/`.rpm` via `electron-builder` e `make package-windows` gera o instalador NSIS `.exe` em `apps/desktop/release`.

## Atualizações

Ambos os sistemas consultam o mesmo `native-latest.json` com a mesma chave Minisign (`apps/desktop/app/key.txt`), mantendo 100% de compatibilidade com usuários já instalados (`≤ v0.8.15`):

- Linux (Electron): o backend baixa `.deb` ou `.rpm` (`packages.linux-x86_64`), valida a assinatura Minisign e instala via APT/DNF com Polkit, reiniciando via `app.relaunch()`.
- Windows (Electrobun): o instalador NSIS aceita `/P /S /R /UPDATE /D=`, reutiliza a chave `Uninstall\Ômega Notes` do Tauri e é compatível tanto com o `tauri-plugin-updater` da `v0.8.15` quanto com o updater Windows do backend Blood (`platforms.windows-x86_64`). Na primeira abertura no Windows, `storage-migration.ts` migra automaticamente as chaves `omega-*` do LevelDB do WebView2 Tauri sem perda de preferências.

## CI e publicação

Ao enviar uma tag `vX.Y.Z`, o GitHub Actions compila Electron + Blood no Linux (`.deb`/`.rpm`) e Electrobun + Blood no Windows (NSIS `.exe`), assina os 3 instaladores, verifica todas as assinaturas com `omega-notes-backend --verify-update`, gera `native-latest.json` e publica a release.

Atualize a versão em `apps/desktop/package.json`; `make release-prepare` (ou `bun scripts/release.mjs prepare`) sincroniza `app/electrobun/electrobun.config.ts`, `backend/package.blood` e `backend/src/updates/config.blood`. Acrescente `## vX.Y.Z` em `changelog.md` e envie a tag. O workflow:

1. Compila e empacota Electron + Blood no Linux (`electron-builder` → `.deb`/`.rpm`) e Electrobun + Blood no Windows (`makensis` → `Omega.Notes_<ver>_x64-setup.exe`).
2. Instala o `minisign` 0.12 verificado por SHA-256, assina `.deb`, `.rpm` e `.exe` decodificando `UPDATER_PRIVATE_KEY` para uma chave Minisign temporária (`0600`) e passando `UPDATER_PRIVATE_PASSWORD` por stdin; a assinatura é gravada em base64 em `.sig` e verificada com o binário Blood (`--verify-update`).
3. Gera `native-latest.json` com `packages.linux-x86_64` e `platforms.windows-x86_64` (já contendo as assinaturas Minisign).
4. Cria uma release em rascunho, envia os 3 instaladores (`.deb`, `.rpm`, `.exe`) e `native-latest.json`, e publica ao final.

No GitHub Actions, configure os secrets `UPDATER_PRIVATE_KEY` e `UPDATER_PRIVATE_PASSWORD`, correspondentes à chave pública em `apps/desktop/app/key.txt`. Nenhuma chave privada entra nos pacotes.

Uma release publicada não deve receber pacotes novos. Crie uma versão maior; o workflow permite repetir uma release que ainda esteja em rascunho.

## Checklist manual opcional

Este checklist fica fora do workflow de publicação. Se quiser validar a experiência manualmente, confira edição e salvamento, seleção de vault, importação/drag-drop/clipboard de imagens e GIFs, estudos e IA, terminal e cancelamento, timer, bandeja, janela, teclado, mudança de monitor, escala e retomada de suspensão. Também valide atualização com Polkit no Fedora/Ubuntu e com o updater no Windows, incluindo cancelamento de senha e falha de salvamento.
