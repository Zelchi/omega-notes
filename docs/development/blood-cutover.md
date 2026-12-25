# Cutover do backend Blood: Electron/Linux, sidecar Tauri/Windows e gate de auditoria

## Estado atual

### Sidecar implementado no host Tauri

O host Tauri agora contém `src/sidecar.rs` (`SidecarBackend`) com:
- spawn do binário Blood com `--documents-dir`, `--cache-dir` e `--dev` em debug;
- correlação JSON-lines por `id` com timeout e fila de pendências;
- encaminhamento de linhas `event`/`channel` para `omega:event`/`omega:channel`;
- encerramento limpo via fechamento de stdin + timeout/kill;
- seleção por `OMEGA_BACKEND` (`rust` padrão, `blood`/`sidecar` para opt-in ou
  caminho explícito) e `OMEGA_BACKEND_BIN`;
- `tauri.blood.conf.json` + `scripts/tauri-blood-sidecar.mjs` para empacotar o
  `.exe` em `bin/omega-notes-backend.exe`, com scripts
  `yarn dev:desktop:tauri:blood` e `yarn build:desktop:tauri:blood`;
- teste Rust do protocolo sidecar em `sidecar.rs`, executado no job Windows
  (`cargo test --manifest-path apps/desktop/bridge/tauri/Cargo.toml`) usando o
  backend Rust como fixture de processo; o CI Windows roda também o passo
  dedicado `Validar protocolo do sidecar Blood no Windows`.
- **Opt-in:** o padrão Tauri/Windows continua `HostBackend::Rust` até o gate de
  auditoria; `OMEGA_BACKEND=blood` (ou `yarn *:desktop:tauri:blood`) ativa o
  sidecar Blood.


- **Electron/Linux (dev e build):** o backend padrão já é o binário Blood
  (`apps/desktop/backend-blood/omega-notes-backend`). `make dev`, `make dev:linux`,
  `make dev:blood`, `make test-backend`, `make test-blood` e `make test-electron`
  usam Blood. O backend Rust permanece no repositório como referência de paridade.
- **Electrobun:** a nova bridge unificada `apps/desktop/bridge/electrobun` fala
  com o backend por stdin/stdout e é agnóstica ao binário (Blood ou Rust),
  permitindo cumprir este gate sem bloquear a migração da bridge; detalhes em
  [bridge Electrobun](electrobun.md).
- **Tauri/Windows:** o host `apps/desktop/bridge/tauri` ainda linka o crate Rust
  `omega-notes-backend` em processo. O binário Blood para Windows é experimental
  no toolchain `0.0.22`; não há cutover automático.
- **Dados:** em desenvolvimento o backend Blood usa `Documentos/Ômega Notes Dev`
  com `--dev`/`OMEGA_DEV=1` e não habilita o updater; produção usa
  `Documentos/Ômega Notes`.

## Decisão: sidecar Blood no Tauri/Windows

Quando o gate abaixo for aprovado, o host Tauri passa a iniciar o binário Blood
como **sidecar** (processo separado) em vez de linkar o crate Rust:

1. **Empacotamento:** incluir `omega-notes-backend.exe` em `bundle.externalBin`
   (ou `resources/bin`) no `tauri.conf.json`; o updater Tauri continua sendo o
   caminho de atualização do aplicativo empacotado.
2. **Processo:** o host inicia o sidecar com `--documents-dir <Documentos>`,
   `--cache-dir <cache do app>` e `--dev` apenas em builds de desenvolvimento.
   O protocolo é o mesmo JSON-lines do Electron: host escreve
   `{"id","command","args"}\n` em stdin e correlaciona respostas por `id` em
   stdout (com timeout e fila limitada), encaminhando linhas `event`/`channel`
   para `omega:event`/`omega:channel`.
3. **Allowlist e comandos de host:** reutilizar `backend-commands.json`; o
   comando de protocolo de imagem `resolve_note_image_path` é atendido pelo
   host como já ocorre no Electron; `updater_ready` continua respondendo `false`
   quando o updater é o plugin Tauri (evitando dois donos do updater no Windows).
4. **Ciclo de vida:** o host encerra o sidecar fechando stdin e aplica timeout
   de término com kill; crash do sidecar é reportado ao usuário sem manter
   requisições pendentes. O sidecar é reiniciado apenas em novo start do app.
5. **Seleção e rollback:** manter uma chave de configuração/ambiente de build
   (`OMEGA_BACKEND=blood|rust` ou equivalente) para permitir rollback ao host
   Rust sem alterar o frontend; o padrão Windows só muda depois do Go/No-Go.

## Gate de auditoria cripto/TLS/Minissign (obrigatório para produção)

O toolchain Blood `0.0.22` declara explicitamente que `std.crypto` e a pilha
TLS (`pkg/tls`, `pkg/http/tls`) são **pré-alpha e não auditados**. O backend
Blood implementa Minisign com BLAKE2b incremental e Ed25519, verifica Key ID,
trusted comment e assinatura global, e usa `http.ClientFetch` fail-closed por
finalidade, mas isso é cobertura de testes, não auditoria criptográfica formal.

**Decisão de release:** enquanto não houver auditoria independente (ou
substituição por FFI de biblioteca auditada) para cripto/TLS/Minissign do
Blood, o aplicativo empacotado de produção pode usar o backend Rust ou manter o
updater privilegiado (`pkexec`/assinatura) no caminho Rust/Tauri auditado. O
Blood continua validado em dev/testes e pode ser liberado como opt-in.

Critérios objetivos de Go/No-Go antes do cutover de produção:

- [ ] Auditoria formal de `std.crypto`/TLS/Minissign ou FFI auditada aprovada
      para verificação de atualização privilegiada.
- [ ] Build e suíte do host Windows (`cargo check/test` e smoke do sidecar em
      `windows-2022`) verdes com o binário Blood Windows. O crate Tauri já compila
      e passa `cargo test --locked` localmente no Linux (4 testes, incluindo o
      sidecar) e o CI tem o passo dedicado; falta a execução observada no runner
      `windows-2022` com o `.exe` Blood real.
- [ ] `make test-backend`/`blood check`/`blood lint`/`blood test`/`parity.py` e
      todos os smokes verdes no commit de cutover.
- [ ] `stress_smoke.py`: CPU idle ~0, RSS estável em streaming >200 MiB;
      `radio_registry_smoke.py` e `media_concurrency_smoke.py` verdes.
- [ ] Rollback testado e documentado (troca para o host Rust sem perda de
      dados, respeitando `Ômega Notes` vs `Ômega Notes Dev`).
- [ ] Revisão de assinatura/notarização do sidecar e do pacote Windows.

## Evidências atuais (Linux)

- `blood check`, `blood test` (42 testes), `blood lint` (0 warnings),
  `blood build` ok.
- `apps/desktop/bridge/tauri`: `cargo fmt --check` e `cargo test --locked`
  (4 testes, incluindo round-trip/eventos/erro do sidecar) verdes no Linux.
- `ai_codex_smoke`, `mcp_smoke`, `cli_smoke` (Antigravity workspace/env/token/
  cleanup/`clear_ai_chats`), `opencode_smoke`, `async_smoke`,
  `media_concurrency_smoke`, `stress_smoke` (0 ticks/1.2s, RSS estável >200 MiB),
  `radio_registry_smoke` (soak de 15s com RSS estável) e `parity.py` (todos os
  81 comandos + eventos/IA/CLI/OpenCode/MCP) verdes.
