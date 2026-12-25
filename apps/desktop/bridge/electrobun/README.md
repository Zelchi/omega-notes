# Bridge Electrobun do Ômega Notes

Bridge única TypeScript/Bun do desktop (Linux CEF, Windows WebView2) que fala o
protocolo JSON-lines do backend `omega-notes-backend` (Blood por padrão, Rust
como alternativa via `OMEGA_BACKEND=rust`).

```sh
cd apps/desktop/bridge/electrobun
bun install --frozen-lockfile
bun x electrobun prepare
bun test test/
cd ../../../..
node scripts/desktop-electrobun.mjs build
node scripts/desktop-package.mjs linux   # ou windows
```

Detalhes de arquitetura, compatibilidade de upgrade e CI em
`docs/development/electrobun.md`. As bridges Electron e Tauri permanecem em
`../electron` e `../tauri` até o gate de cutover da Fase 7.
