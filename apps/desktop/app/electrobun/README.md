# App Electrobun do Ômega Notes

Aplicativo desktop TypeScript/Bun do Ômega Notes (Linux CEF, Windows WebView2) que fala o protocolo JSON-lines do backend `omega-notes-backend` em Blood.

```sh
# na raiz do repositório
make install
make dev
make build-desktop
make package-linux    # ou make package-windows
make test-app
```

Equivalente direto:

```sh
cd apps/desktop/app/electrobun
bun install --frozen-lockfile
bun test test/
```

Detalhes de arquitetura, compatibilidade de upgrade e CI em
`docs/development/electrobun.md`.
