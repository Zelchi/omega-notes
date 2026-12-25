# Publicação e atualização desktop

O desktop compartilha SolidJS e o backend em Blood (`apps/desktop/backend`). Linux x64 e Windows x64 usam **Electron** (`apps/desktop/app/electron`): no Linux publica `.deb`/`.rpm` via `electron-builder`; no Windows publica o instalador NSIS `.exe` também via `electron-builder`. macOS e AppImage não fazem parte do produto.

## Desenvolvimento e builds

`make dev` e `make build-desktop` usam Electron nos dois sistemas (`bun scripts/desktop.mjs dev|build`). `make package-linux` gera `.deb`/`.rpm` e `make package-windows` gera o instalador NSIS `.exe` em `apps/desktop/release`. No Windows, `scripts/desktop.mjs` copia `VCRUNTIME140.dll` para junto do backend Blood antes do empacotamento e o `electron-builder` o inclui em `resources/bin` ao lado de `omega-notes-backend.exe`.

## Atualizações

Os dois sistemas consultam o mesmo `native-latest.json` com a mesma chave Minisign (`apps/desktop/app/key.txt`), preservando atualização direta de instalações anteriores (`≤ v0.8.15`):

- Linux (Electron): o backend baixa `.deb` ou `.rpm` (`packages.linux-x86_64`), valida a assinatura Minisign e instala via APT/DNF com Polkit; o Electron chama `app.relaunch()` e encerra.
- Windows (Electron): o backend recebe `OMEGA_WINDOWS_UPDATER=1`; baixa `platforms["windows-x86_64"]` (`.exe`), valida a assinatura Minisign e executa o instalador NSIS silencioso com `/S --updated --force-run`. O Electron encerra em seguida (sem relançar antes da troca de arquivos) e o instalador relança o novo executável. O NSIS reutiliza `%LOCALAPPDATA%\Ômega Notes`, as chaves `Software\Ômega Notes` e `Uninstall\Ômega Notes`, remove binários/recursos legados e evita entradas duplicadas em Aplicativos. Na primeira abertura no Windows, `storage.ts` migra automaticamente as chaves `omega-*` do LevelDB do WebView2 legado, sem perda de preferências.

## CI e publicação

Ao enviar uma tag `vX.Y.Z`, o GitHub Actions compila Electron + Blood no Linux (`.deb`/`.rpm`) e no Windows (NSIS `.exe`), assina os 3 instaladores, verifica todas as assinaturas com `omega-notes-backend --verify-update`, gera `native-latest.json` e publica a release.

Atualize a versão em `apps/desktop/package.json`; `make release-prepare` (ou `bun scripts/release.mjs prepare`) sincroniza `backend/package.blood` e `backend/src/updates/config.blood`. Acrescente `## vX.Y.Z` em `changelog.md` e envie a tag. O workflow:

1. Compila e empacota Electron + Blood no Linux (`electron-builder` → `.deb`/`.rpm`) e no Windows (`electron-builder` → `Omega.Notes_<ver>_x64-setup.exe`).
2. Instala o `minisign` 0.12 verificado por SHA-256, assina `.deb`, `.rpm` e `.exe` decodificando `UPDATER_PRIVATE_KEY` para uma chave Minisign temporária (`0600`) e passando `UPDATER_PRIVATE_PASSWORD` por stdin; a assinatura é gravada em base64 em `.sig` e verificada com o binário Blood (`--verify-update`).
3. Gera `native-latest.json` com `packages.linux-x86_64` e `platforms.windows-x86_64` (já contendo as assinaturas Minisign).
4. Cria uma release em rascunho, envia os 3 instaladores (`.deb`, `.rpm`, `.exe`) e `native-latest.json`, e publica ao final.

No GitHub Actions, configure os secrets `UPDATER_PRIVATE_KEY` e `UPDATER_PRIVATE_PASSWORD`, correspondentes à chave pública em `apps/desktop/app/key.txt`. Nenhuma chave privada entra nos pacotes.

Uma release publicada não deve receber pacotes novos. Crie uma versão maior; o workflow permite repetir uma release que ainda esteja em rascunho.

## Checklist manual opcional

Este checklist fica fora do workflow de publicação. Se quiser validar a experiência manualmente, confira edição e salvamento, seleção de vault, importação/drag-drop/clipboard de imagens e GIFs, estudos e IA, terminal e cancelamento, timer, bandeja, janela, teclado, mudança de monitor, escala e retomada de suspensão. Também valide atualização com Polkit no Fedora/Ubuntu e com o updater no Windows, incluindo cancelamento de senha e falha de salvamento.
