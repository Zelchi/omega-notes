SHELL := /bin/sh
BUN ?= bun

DESKTOP := apps/desktop
WEB := apps/web
APP := $(DESKTOP)/app
ELECTRON := $(APP)/electron
ELECTROBUN := $(APP)/electrobun

.DEFAULT_GOAL := help
.PHONY: help install install-desktop install-web install-electron install-electrobun \
	dev dev-electron dev-electrobun dev-frontend dev-web preview-web \
	typecheck typecheck-desktop typecheck-electron typecheck-electrobun check-web \
	test test-coverage test-backend test-electron test-electrobun test-app \
	build build-desktop build-web \
	package-linux package-windows release-prepare

help:
	@printf '%s\n' \
		'Uso: make <alvo>' \
		'' \
		'Instalação:' \
		'  install              Instala desktop, web e apps (Electron + Electrobun)' \
		'  install-desktop      Instala dependências de apps/desktop' \
		'  install-web          Instala dependências de apps/web' \
		'  install-electron     Instala dependências do app Electron (Linux)' \
		'  install-electrobun   Instala dependências do app Electrobun (Windows)' \
		'' \
		'Desenvolvimento:' \
		'  dev                  Dev completo (Electron no Linux, Electrobun no Windows)' \
		'  dev-electron         Dev com Electron (Linux)' \
		'  dev-electrobun       Dev com Electrobun (Windows)' \
		'  dev-frontend         Vite do frontend no navegador' \
		'  dev-web              Site Astro em modo dev' \
		'  preview-web          Prévia do build do site' \
		'' \
		'Qualidade:' \
		'  typecheck            Tipos do frontend, Electron e Electrobun' \
		'  check-web            Conferência do site Astro' \
		'  test                 Testes do frontend desktop' \
		'  test-coverage        Testes do frontend com cobertura' \
		'  test-backend         Testes e smokes do backend Blood' \
		'  test-electron        Testes da bridge Electron (Linux)' \
		'  test-electrobun      Testes da bridge Electrobun (Windows)' \
		'  test-app             Roda test-electron e test-electrobun' \
		'' \
		'Build e empacotamento:' \
		'  build                Build do frontend (TypeScript + Vite)' \
		'  build-desktop        Build desktop (Electron .deb/.rpm no Linux; Electrobun no Windows)' \
		'  build-web            Build do site Astro' \
		'  package-linux        Empacota .deb/.rpm via Electron Builder' \
		'  package-windows      Empacota instalador NSIS .exe (requer build Electrobun)' \
		'  release-prepare      Sincroniza versão e configuração de updater'

install: install-desktop install-web install-electron install-electrobun

install-desktop:
	cd $(DESKTOP) && $(BUN) install --frozen-lockfile

install-web:
	cd $(WEB) && $(BUN) install --frozen-lockfile

install-electron:
	cd $(ELECTRON) && $(BUN) install --frozen-lockfile

install-electrobun:
	cd $(ELECTROBUN) && $(BUN) install --frozen-lockfile

dev:
	$(BUN) scripts/desktop.mjs dev

dev-electron:
	$(BUN) scripts/desktop.mjs electron dev

dev-electrobun:
	$(BUN) scripts/desktop.mjs electrobun dev

dev-frontend:
	cd $(DESKTOP) && $(BUN) run dev

dev-web:
	cd $(WEB) && $(BUN) run dev

preview-web:
	cd $(WEB) && $(BUN) run preview

typecheck-desktop:
	cd $(DESKTOP) && $(BUN) run typecheck

typecheck-electron:
	cd $(DESKTOP) && $(BUN) x tsc --project app/electron/tsconfig.json --noEmit

typecheck-electrobun:
	cd $(DESKTOP) && $(BUN) x tsc --project app/electrobun/tsconfig.json --noEmit

typecheck: typecheck-desktop typecheck-electron typecheck-electrobun

check-web:
	cd $(WEB) && $(BUN) run check

test:
	cd $(DESKTOP) && $(BUN) run test

test-coverage:
	cd $(DESKTOP) && $(BUN) run test:coverage

test-backend:
	$(BUN) scripts/test-backend.mjs

test-electron:
	cd $(ELECTRON) && $(BUN) run test

test-electrobun:
	cd $(ELECTROBUN) && $(BUN) run test

test-app: test-electron test-electrobun

build:
	cd $(DESKTOP) && $(BUN) run build

build-desktop:
	$(BUN) scripts/desktop.mjs build

build-web:
	cd $(WEB) && $(BUN) run build

package-linux:
	$(BUN) scripts/package.mjs linux

package-windows:
	$(BUN) scripts/package.mjs windows

release-prepare:
	$(BUN) scripts/release.mjs prepare
