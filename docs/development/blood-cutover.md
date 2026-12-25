# Cutover do backend Blood

O backend do desktop foi consolidado em **Blood** no pacote `apps/desktop/backend/`. O app desktop roda exclusivamente com **Electrobun + Blood**; as bridges Electron/Tauri e o backend Rust foram removidos após o cutover.

## Estado atual

- **Backend:** `apps/desktop/backend/` compila `omega-notes-backend`, comunicando-se por JSON-lines em `stdin`/`stdout`.
- **App desktop:** `apps/desktop/app/electrobun/` inicia o binário Blood, valida comandos/argumentos na fronteira e mantém o mesmo Updater/limpeza de instaladores.
- **Frontend:** `apps/desktop/frontend/` usa `VITE_DESKTOP_RUNTIME=electrobun` e o adaptador `desktop-electrobun.ts`.
- **Build e testes:** `make dev`, `make build-desktop`, `make test-backend` e `make test-app` usam Blood por padrão. O código Rust e os hosts legados não fazem mais parte do repositório.

## Histórico

- O cutover começou no Linux/Electron com o binário Blood como backend padrão e seguiu para o app Electrobun unificado (WebKitGTK nativo no Linux, Edge WebView2 nativo no Windows).
- A compatibilidade de atualização in-place para instalações `≤ v0.8.15` foi preservada nos instaladores e no updater (`storage-migration.ts`, `native-latest.json`, chaves Minisign e `/P /S /R /UPDATE /D=` no NSIS).
- O gate de auditoria cripto/TLS e a remoção dos hosts legados foram concluídos com a consolidação do Electrobun; detalhes de arquitetura e empacotamento estão em [app Electrobun](electrobun.md).
