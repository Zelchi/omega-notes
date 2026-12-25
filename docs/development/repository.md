# Organização do repositório

```text
apps/desktop/
  frontend/                  SolidJS, componentes, recursos, assets e traduções
  backend/                   Serviços Rust, protocolo, armazenamento e atualizador
  bridge/
    electron/                Main, preload, transporte, ícones e chave pública
    tauri/                   Host Windows Tauri e configuração do updater
apps/web/                    Site Astro independente
scripts/                     Desenvolvimento, build e preparação de releases
docs/                        Documentação do produto e desenvolvimento
```

Use Node.js 22.12+, Yarn 1, Rust 1.95+ e Tauri CLI 2.12.3. O frontend continua em SolidJS; não existe backend Node para os dados do usuário. Linux usa Electron e um processo backend Rust; Windows usa Tauri e o mesmo crate Rust em processo.

```sh
yarn install --frozen-lockfile
yarn dev:desktop
```

`yarn dev:desktop` escolhe Electron no Linux e Tauri no Windows. Os comandos `dev:desktop:electron` e `dev:desktop:tauri` selecionam um host explicitamente. A interface tem HMR; alterações Rust exigem reiniciar o host. `yarn dev:frontend` abre somente o frontend no navegador, com os fallbacks existentes.

| Comando | Função |
| --- | --- |
| `yarn typecheck` | Tipos do frontend |
| `yarn test:desktop` | Testes Solid/TypeScript |
| `yarn test:backend` | Testes dos serviços Rust |
| `yarn test:electron` | Build Rust e testes reais de RPC/bridge |
| `yarn build` | Build do frontend |
| `yarn build:desktop` | Seleciona o host e empacota para o sistema atual |
| `yarn build:desktop:electron --dir` | Empacota Electron sem instalador |
| `yarn build:desktop:tauri --no-bundle` | Compila o host Tauri sem instalador |

### Testar o app com o backend Blood

No Linux/Electron em desenvolvimento, o backend Blood é o padrão. `make dev`,
`make dev:linux` e `make dev:blood` compilam `apps/desktop/backend-blood` e usam o
binário Blood no Electron:

```sh
export PATH="$HOME/.blood/bin:$PATH"
make dev:blood
```

Para testar sem tocar nos dados reais, use diretórios isolados:

```sh
OMEGA_DEV_DOCUMENTS=/tmp/omega-notes-test \
OMEGA_DEV_PROFILE=/tmp/omega-notes-profile \
make dev:blood
```

O backend Blood grava em `Ômega Notes` (o Rust de debug usa `Ômega Notes Dev`), por
isso o diretório temporário evita misturar os dados. Também é possível rodar o
Electron manualmente após compilar:

```sh
cd apps/desktop/backend-blood && blood build -o ./omega-notes-backend && cd ../../..
OMEGA_BACKEND="$PWD/apps/desktop/backend-blood/omega-notes-backend" \
OMEGA_DEV_DOCUMENTS=/tmp/omega-notes-test \
OMEGA_DEV_PROFILE=/tmp/omega-notes-profile \
yarn dev:desktop:electron
```

Os testes automatizados do pacote Blood ficam em `apps/desktop/backend-blood`:

```sh
cd apps/desktop/backend-blood
blood check && blood test && blood build -o ./omega-notes-backend
python3 scripts/ai_codex_smoke.py
python3 scripts/mcp_smoke.py
python3 scripts/cli_smoke.py
python3 scripts/opencode_smoke.py
python3 scripts/parity.py
```

As saídas Electron ficam em `apps/desktop/release` e incluem .deb/.rpm. O Tauri gera NSIS .exe e artefatos de atualização em `apps/desktop/bridge/tauri/target/release/bundle/nsis`. A versão precisa coincidir em `apps/desktop/package.json`, nos dois `Cargo.toml` e em `bridge/tauri/tauri.conf.json`; cada crate Rust mantém seu lock Cargo e o lock Yarn é único na raiz.

O site Astro mantém seus comandos `yarn dev:web`, `check:web`, `build:web` e `preview:web`. Sua publicação pelo workflow Pages é independente do desktop.

O fallback executado por `yarn dev:frontend` usa implementações de navegador para dados que, no desktop, ficam no backend. Seus formatos antigos conhecidos, limites e restrições de armazenamento estão catalogados em [compatibilidade de dados](data-compatibility.md).

A nova bridge unificada em Electrobun, o empacotamento declarativo (nFPM/NSIS) e o roteiro de migração estão em [bridge Electrobun](electrobun.md); o gate PoC em [PoC Electrobun](electrobun-poc.md). O cutover do backend Blood no Windows/Tauri (sidecar opt-in via `OMEGA_BACKEND=blood`, scripts `*:tauri:blood`) e o gate formal de auditoria cripto/TLS estão em [cutover do backend Blood](blood-cutover.md). O mapa das fronteiras internas da aplicação, do editor, do leitor de PDF e dos serviços Rust está em [arquitetura desktop](../architecture/desktop-runtime.md). Veja também o processo de [releases](releases.md).
