# Organização do repositório

```text
makefile                     Único ponto de entrada para scripts na raiz
apps/desktop/
  frontend/                  SolidJS, componentes, recursos, assets e traduções
  backend/                   Backend em Blood (protocolo, armazenamento, mídia, IA e updater)
  app/
    electron/                Aplicativo Electron (Linux, .deb/.rpm via electron-builder)
    electrobun/              Aplicativo Electrobun (Windows, Edge WebView2 nativo)
    icons/                   Ícones compartilhados (app, tray e hicolor)
    backend-commands.json    Allowlist compartilhada dos comandos de backend
    key.txt                  Chave pública Minisign do updater
    updater.json             Endpoint e chave pública para geração de updater_config.blood
  packaging/
    windows/                 Instalador NSIS do Windows (compatível com upgrades ≤ v0.8.15)
apps/web/                    Site Astro independente
scripts/                     Desenvolvimento, build, empacotamento e releases
docs/                        Documentação do produto e desenvolvimento
```

O projeto usa **Bun 1.4.5** como runtime, gerenciador de pacotes e executor de testes, mais o **Blood 0.0.22** para o backend. O frontend fica em SolidJS; o host desktop usa **Electron no Linux** e **Electrobun (Edge WebView2) no Windows**, compartilhando o mesmo backend **Blood** (`apps/desktop/backend`).

Não há `package.json` nem lockfile na raiz. Cada pacote mantém o próprio `bun.lock`: `apps/desktop/bun.lock`, `apps/web/bun.lock`, `apps/desktop/app/electron/bun.lock` e `apps/desktop/app/electrobun/bun.lock`. Use os alvos do `makefile` na raiz:

```sh
make install
make dev
```

`make dev` compila o backend Blood, sobe o Vite com HMR e abre o Electrobun. `make dev-frontend` abre somente o frontend no navegador, com os fallbacks existentes.

| Comando | Função |
| --- | --- |
| `make install` | Instala dependências do desktop, do site, do Electron (Linux) e do Electrobun (Windows) |
| `make dev` | Dev completo com Blood + Vite HMR (Electron no Linux, Electrobun no Windows) |
| `make dev-frontend` | Vite do frontend no navegador |
| `make dev-web` | Site Astro em modo dev |
| `make typecheck` | Tipos do frontend e do app Electrobun |
| `make check-web` | Validação do site Astro |
| `make test` | Testes do frontend desktop com `bun test` |
| `make test-coverage` | Testes do frontend com cobertura |
| `make test-backend` | `blood check`, `blood lint`, `blood test`, build e smokes Blood |
| `make test-app` | Testes das bridges Electron e Electrobun contra o backend Blood |
| `make build` | Build do frontend |
| `make build-desktop` | Build desktop (Electron `.deb`/`.rpm` no Linux; bundle Electrobun no Windows) |
| `make build-web` | Build do site Astro |
| `make package-linux` | Empacota `.deb`/`.rpm` via `electron-builder` |
| `make package-windows` | Empacota instalador NSIS `.exe` |
| `make release-prepare` | Sincroniza versão e configuração de updater |

### Testar o app com o backend Blood

`make dev` compila `apps/desktop/backend` e usa o binário Blood no Electrobun. Para testar sem tocar nos dados reais, use diretórios isolados:

```sh
OMEGA_DEV_DOCUMENTS=/tmp/omega-notes-test \
OMEGA_DEV_PROFILE=/tmp/omega-notes-profile \
make dev
```

Também é possível compilar o backend manualmente e apontar um binário existente:

```sh
cd apps/desktop/backend && blood build -o ./omega-notes-backend && cd ../../..
OMEGA_BACKEND="$PWD/apps/desktop/backend/omega-notes-backend" make dev
```

Os testes automatizados do pacote Blood ficam em `apps/desktop/backend`:

```sh
cd apps/desktop/backend
blood check && blood test && blood build -o ./omega-notes-backend
python3 scripts/ai_codex_smoke.py
python3 scripts/mcp_smoke.py
python3 scripts/cli_smoke.py
python3 scripts/opencode_smoke.py
```

Os instaladores ficam em `apps/desktop/release`: `.deb`/`.rpm` no Linux e `Omega.Notes_<versão>_x64-setup.exe` no Windows. A versão precisa coincidir em `apps/desktop/package.json`, `apps/desktop/app/electrobun/electrobun.config.ts` e `apps/desktop/backend/package.blood`; `make release-prepare` sincroniza os manifestos e gera `backend/src/updater_config.blood`.

O site Astro mantém seus comandos em `apps/web/package.json` e pode ser executado pelos alvos `make dev-web`, `make check-web`, `make build-web` e `make preview-web`. Sua publicação pelo workflow Pages é independente do desktop.

O fallback executado por `make dev-frontend` usa implementações de navegador para dados que, no desktop, ficam no backend. Seus formatos antigos conhecidos, limites e restrições de armazenamento estão catalogados em [compatibilidade de dados](data-compatibility.md).

O app Electrobun, o empacotamento próprio e o roteiro de migração estão em [app Electrobun](electrobun.md). O histórico do cutover para Blood está em [cutover do backend Blood](blood-cutover.md). O mapa das fronteiras internas da aplicação, do editor, do leitor de PDF e do backend está em [arquitetura desktop](../architecture/desktop-runtime.md). Veja também o processo de [releases](releases.md).
