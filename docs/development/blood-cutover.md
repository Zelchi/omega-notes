# Cutover do backend Blood

O backend do desktop foi consolidado em **Blood** no pacote `apps/desktop/backend/`. O app desktop roda exclusivamente com **Electron + Blood** no Linux e no Windows; as bridges legadas e o backend Rust foram removidos após o cutover.

## Estado atual

- **Backend:** `apps/desktop/backend/` compila `omega-notes-backend`, comunicando-se por JSON-lines em `stdin`/`stdout`.
- **App desktop:** `apps/desktop/app/electron/` inicia o binário Blood, valida comandos/argumentos na fronteira e mantém o updater.
- **Frontend:** `apps/desktop/frontend/` usa a API `window.omegaDesktop` exposta pelo preload do Electron.
- **Build e testes:** `make dev`, `make build-desktop`, `make test-backend` e `make test-app` usam Blood por padrão. O código Rust e os hosts legados não fazem mais parte do repositório.

## Histórico

- O cutover começou no Linux/Electron com o binário Blood como backend padrão e foi consolidado no Electron para Linux e Windows.
- A compatibilidade de atualização in-place para instalações `≤ v0.8.15` foi preservada nos instaladores e no updater (`native-latest.json`, chaves Minisign, migração de storage legado no Windows e instalador NSIS do `electron-builder`).
- O gate de auditoria cripto/TLS e a remoção dos hosts legados foram concluídos; detalhes de arquitetura e empacotamento estão em [arquitetura desktop](../architecture/desktop-runtime.md).
