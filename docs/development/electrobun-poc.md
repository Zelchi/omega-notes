# Gate PoC Electrobun (Fase 0 do plan2.md)

A PoC isolada está em `apps/desktop/bridge/electrobun-poc/` (janela frameless +
transparente, canvas, suporte a clipboard/pointer lock/Worker/WASM detectável,
tray com menu) e a bridge unificada `bridge/electrobun` foi validada no Linux
com o build real e execução headless em `xvfb`.

## Resultado Linux (CEF, `bundleCEF: true`, `defaultRenderer: "cef"`)

Evidência local (Ubuntu 24.04 aarch64, `xvfb-run`):

- `bun x electrobun prepare` projetou o devkit 2.0.8 e baixou CEF.
- `node scripts/desktop-electrobun.mjs build` terminou com `status=0`
  (compressão do bundle CEF levou ~336 s), gerando
  `artifacts/stable-linux-arm64-ÔmegaNotes.tar.zst` (231 MB) e o bundle
  extraído em `build/stable-linux-arm64/ÔmegaNotes`.
- `node scripts/desktop-package.mjs linux` gerou `.deb` e `.rpm` (nFPM) e o
  smoke do `.deb` extraído abriu o Electrobun/CEF sem `OMEGA_BACKEND` manual.
- Execução headless do bundle extraído:
  - `Launcher starting on linux...`
  - `[LAUNCHER] Loaded identifier: com.omegastudy.app, name: ÔmegaNotes, channel: stable`
  - `[CEF] Using path: .../com.omegastudy.app/stable/CEF`
  - `X11: Created transparent window with 32-bit ARGB visual`
  - `CEF: OSR enabled for window 12582914, size 1000x700`
  - `CEF: Transparent window input handling enabled for window 1`
  - backend iniciado (`.pomodoro-state.json` criado em `Ômega Notes Dev`).
- O processo permaneceu vivo até o `timeout 15` do smoke; o encerramento abrupto
  do CEF sob `SIGTERM`/`timeout` emitiu `stack smashing detected` no wrapper
  nativo — registrar como ponto a validar no encerramento gracioso em release.

## Resultado Windows (WebView2, `bundleCEF: false`)

Não executável neste ambiente (sem Windows/VM). O job `desktop-electrobun` no
CI `windows-2022` cobre build, empacotamento NSIS e instalação/desinstalação
silenciosa; a validação visual manual (frameless/transparência, PDF.js +
Pointer Lock, clipboard, tray e diálogos) permanece checklist da Fase 5.
