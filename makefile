SHELL := /bin/sh
BUN ?= bun

DESKTOP := apps/desktop
WEB := apps/web
APP := $(DESKTOP)/app
ELECTRON := $(APP)/electron

.DEFAULT_GOAL := help
.PHONY: help install install-desktop install-web install-electron \
	dev dev-electron dev-frontend dev-web preview-web \
	typecheck typecheck-desktop typecheck-electron check-web \
	test test-coverage test-backend test-electron test-app \
	build build-desktop build-web \
	package-linux package-windows release-prepare

help:
	@printf '%s\n' \
		'Uso: make <alvo>' \
		'' \
		'Instalação:' \
		'  install              Instala desktop, web e o app Electron' \
		'  install-desktop      Instala dependências de apps/desktop' \
		'  install-web          Instala dependências de apps/web' \
		'  install-electron     Instala dependências do app Electron (Linux e Windows)' \
		'' \
		'Desenvolvimento:' \
		'  dev                  Dev completo (Electron no Linux e Windows)' \
		'  dev-electron         Dev com Electron (Linux e Windows)' \
		'  dev-frontend         Vite do frontend no navegador' \
		'  dev-web              Site Astro em modo dev' \
		'  preview-web          Prévia do build do site' \
		'' \
		'Qualidade:' \
		'  typecheck            Tipos do frontend e do Electron' \
		'  check-web            Conferência do site Astro' \
		'  test                 Testes do frontend desktop' \
		'  test-coverage        Testes do frontend com cobertura' \
		'  test-backend         Testes e smokes do backend Blood' \
		'  test-electron        Testes da bridge Electron (Linux e Windows)' \
		'  test-app             Roda test-electron' \
		'' \
		'Build e empacotamento:' \
		'  build                Build do frontend (TypeScript + Vite)' \
		'  build-desktop        Build desktop Electron (.deb/.rpm no Linux; instalador NSIS no Windows)' \
		'  build-web            Build do site Astro' \
		'  package-linux        Empacota .deb/.rpm via Electron Builder' \
		'  package-windows      Empacota instalador NSIS .exe via Electron Builder' \
		'  release-prepare      Sincroniza versão e configuração de updater'

install: install-desktop install-web install-electron

install-desktop:
	cd $(DESKTOP) && $(BUN) install --frozen-lockfile

install-web:
	cd $(WEB) && $(BUN) install --frozen-lockfile

install-electron:
	cd $(ELECTRON) && $(BUN) install --frozen-lockfile

dev:
	$(BUN) scripts/desktop.mjs dev

dev-electron:
	$(BUN) scripts/desktop.mjs dev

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

typecheck: typecheck-desktop typecheck-electron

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

test-app: test-electron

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
