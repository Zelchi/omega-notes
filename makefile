.PHONY: install dev dev\:linux dev\:blood dev\:win typecheck test test-backend test-blood test-electron build build-desktop

WINE ?= wine
WINEPREFIX ?= $(HOME)/.local/share/omega-notes-wine64

BLOOD_PATH = PATH="$(HOME)/.blood/bin:$$PATH"
NODE ?= node

install:
	corepack yarn install --frozen-lockfile

dev:
	$(BLOOD_PATH) $(NODE) scripts/desktop.mjs dev

dev\:linux:
	$(BLOOD_PATH) $(NODE) scripts/desktop-electron.mjs dev

dev\:blood:
	$(BLOOD_PATH) $(NODE) scripts/desktop-electron.mjs dev

dev\:win:
	@command -v "$(WINE)" >/dev/null 2>&1 || { printf '%s\n' 'Wine não encontrado; instale-o ou defina WINE=/caminho/para/wine.'; exit 1; }
	@command -v cargo-xwin >/dev/null 2>&1 || { printf '%s\n' 'Falta cargo-xwin. Instale com: cargo install --locked cargo-xwin'; exit 1; }
	@rustup target list --installed | grep -Fxq 'x86_64-pc-windows-msvc' || { printf '%s\n' 'Falta o target Rust Windows. Instale com: rustup target add x86_64-pc-windows-msvc'; exit 1; }
	@cd apps/desktop/bridge/tauri && WINEPREFIX="$(WINEPREFIX)" CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_RUNNER="$(WINE)" cargo tauri dev --runner cargo-xwin --target x86_64-pc-windows-msvc

typecheck:
	$(NODE) node_modules/typescript/bin/tsc --project apps/desktop/frontend/tsconfig.json --noEmit

test:
	cd apps/desktop && $(NODE) --conditions=browser --import ./frontend/test/register.mjs --experimental-strip-types --test frontend/test/*.test.mjs

test-backend:
	$(BLOOD_PATH) $(NODE) scripts/test-backend-blood.mjs

test-blood:
	$(BLOOD_PATH) $(NODE) scripts/test-backend-blood.mjs

test-electron:
	$(BLOOD_PATH) $(NODE) scripts/test-electron.mjs

build:
	$(NODE) scripts/frontend-build.mjs

build-desktop:
	$(BLOOD_PATH) $(NODE) scripts/desktop.mjs build
