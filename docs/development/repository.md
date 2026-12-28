# Organização do repositório

```text
makefile                     Único ponto de entrada para scripts na raiz
apps/desktop/
  frontend/                  SolidJS, componentes, recursos, assets e traduções
  backend/                   Backend em Blood (protocolo, armazenamento, mídia, IA e updater)
  app/
    electron/                Aplicativo Electron (Linux e Windows, electron-builder)
    icons/                   Ícones compartilhados (app, tray e hicolor)
    commands.json            Allowlist compartilhada dos comandos de backend
    key.txt                  Chave pública Minisign do updater
apps/web/                    Site Astro independente
scripts/                     Desenvolvimento, build, empacotamento e releases
docs/                        Documentação do produto e desenvolvimento
```

O projeto usa **Bun 1.4.5** como runtime, gerenciador de pacotes e executor de testes, mais o **Blood 0.0.26** para o backend. O frontend fica em SolidJS; o host desktop usa **Electron no Linux e no Windows**, compartilhando o mesmo backend **Blood** (`apps/desktop/backend`).

Para compilar o backend, deixe o Blood 0.0.26 ativo (o `make dev` também procura essa versão em `~/.blood/toolchains/v0.0.26`):

```sh
blood toolchain install 0.0.26
blood toolchain default 0.0.26
blood --version
```

Não há `package.json` nem lockfile na raiz. Cada pacote mantém o próprio `bun.lock`: `apps/desktop/bun.lock`, `apps/web/bun.lock` e `apps/desktop/app/electron/bun.lock`. Use os alvos do `makefile` na raiz:

```sh
make install
make dev
```

`make dev` compila o backend Blood, sobe o Vite com HMR e abre o Electron. `make dev-frontend` abre somente o frontend no navegador, com os fallbacks existentes. Em desenvolvimento e nos pacotes, o processo do client aparece como `omega-client` e o processo do backend como `omega-core`.

| Comando | Função |
| --- | --- |
| `make install` | Instala dependências do desktop, do site e do Electron |
| `make dev` | Dev completo com Blood + Vite HMR no Electron |
| `make dev-frontend` | Vite do frontend no navegador |
| `make dev-web` | Site Astro em modo dev |
| `make typecheck` | Tipos do frontend e do app Electron |
| `make check-web` | Validação do site Astro |
| `make test` | Testes do frontend desktop com `bun test` |
| `make test-coverage` | Testes do frontend com cobertura |
| `make test-backend` | `blood check`, `blood lint`, `blood test`, build e smokes Blood |
| `make test-app` | Testes da bridge Electron contra o backend Blood |
| `make build` | Build do frontend |
| `make build-desktop` | Build desktop Electron (`.deb`/`.rpm` no Linux; instalador NSIS no Windows) |
| `make build-web` | Build do site Astro |
| `make package-linux` | Empacota `.deb`/`.rpm` via `electron-builder` |
| `make package-windows` | Empacota instalador NSIS `.exe` via `electron-builder` |
| `make release-prepare` | Sincroniza versão e configuração de updater |

### Testar o app com o backend Blood

`make dev` compila `apps/desktop/backend` e usa o binário Blood no Electron. Para testar sem tocar nos dados reais, use diretórios isolados:

```sh
OMEGA_DEV_DOCUMENTS=/tmp/omega-notes-test \
OMEGA_DEV_PROFILE=/tmp/omega-notes-profile \
make dev
```

Também é possível compilar o backend manualmente e apontar um binário existente:

```sh
cd apps/desktop/backend && blood build -o ./omega-core && cd ../../..
OMEGA_BACKEND="$PWD/apps/desktop/backend/omega-core" make dev
```

Os testes automatizados do pacote Blood ficam em `apps/desktop/backend`:

```sh
cd apps/desktop/backend
blood check && blood test && blood build -o ./omega-core
python3 test/smoke/ai_codex_smoke.py
python3 test/smoke/mcp_smoke.py
python3 test/smoke/cli_smoke.py
python3 test/smoke/opencode_smoke.py
```

Os instaladores ficam em `apps/desktop/release`: `.deb`/`.rpm` no Linux e `Omega.Notes_<versão>_x64-setup.exe` no Windows. A versão precisa coincidir em `apps/desktop/package.json` e `apps/desktop/backend/package.blood`; `make release-prepare` sincroniza os manifestos e gera `backend/src/updates/config.blood`.

O site Astro mantém seus comandos em `apps/web/package.json` e pode ser executado pelos alvos `make dev-web`, `make check-web`, `make build-web` e `make preview-web`. Sua publicação pelo workflow Pages é independente do desktop.

O fallback executado por `make dev-frontend` usa implementações de navegador para dados que, no desktop, ficam no backend. Seus formatos antigos conhecidos, limites e restrições de armazenamento estão catalogados em [compatibilidade de dados](data-compatibility.md).

O histórico do cutover para Blood está em [cutover do backend Blood](blood-cutover.md). O mapa das fronteiras internas da aplicação, do editor, do leitor de PDF e do backend está em [arquitetura desktop](../architecture/desktop-runtime.md). Veja também o processo de [releases](releases.md).
