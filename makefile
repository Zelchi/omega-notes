.PHONY: install dev dev\:linux dev\:blood dev\:win typecheck test test-backend test-blood test-electron build build-desktop

WINE ?= wine
WINEPREFIX ?= $(HOME)/.local/share/omega-notes-wine64

install:
	yarn install --frozen-lockfile

dev:
	yarn dev:desktop

dev\:linux:
	yarn dev:desktop:electron

dev\:blood:
	PATH="$(HOME)/.blood/bin:$$PATH" yarn dev:desktop:blood

dev\:win:
	@command -v "$(WINE)" >/dev/null 2>&1 || { printf '%s\n' 'Wine não encontrado; instale-o ou defina WINE=/caminho/para/wine.'; exit 1; }
	@command -v cargo-xwin >/dev/null 2>&1 || { printf '%s\n' 'Falta cargo-xwin. Instale com: cargo install --locked cargo-xwin'; exit 1; }
	@rustup target list --installed | grep -Fxq 'x86_64-pc-windows-msvc' || { printf '%s\n' 'Falta o target Rust Windows. Instale com: rustup target add x86_64-pc-windows-msvc'; exit 1; }
	@cd apps/desktop/bridge/tauri && WINEPREFIX="$(WINEPREFIX)" CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_RUNNER="$(WINE)" cargo tauri dev --runner cargo-xwin --target x86_64-pc-windows-msvc

typecheck:
	yarn typecheck

test:
	yarn test:desktop

test-backend:
	yarn test:backend

test-blood:
	cd apps/desktop/backend-blood && PATH="$(HOME)/.blood/bin:$$PATH" blood check
	cd apps/desktop/backend-blood && PATH="$(HOME)/.blood/bin:$$PATH" blood test
	cd apps/desktop/backend-blood && PATH="$(HOME)/.blood/bin:$$PATH" blood build -o ./omega-notes-backend
	cd apps/desktop/backend-blood && python3 scripts/ai_codex_smoke.py
	cd apps/desktop/backend-blood && python3 scripts/mcp_smoke.py
	cd apps/desktop/backend-blood && python3 scripts/cli_smoke.py
	cd apps/desktop/backend-blood && python3 scripts/opencode_smoke.py
	cd apps/desktop/backend-blood && python3 scripts/parity.py

test-electron:
	yarn test:electron

build:
	yarn build

build-desktop:
	yarn build:desktop
