SHELL := /bin/sh
BUN ?= bun

DESKTOP := apps/desktop
WEB := apps/web
APP := $(DESKTOP)/app
APP_CODE := $(APP)/electrobun

.DEFAULT_GOAL := help
.PHONY: help install install-desktop install-web install-app \
	dev dev-frontend dev-web preview-web \
	typecheck typecheck-desktop typecheck-app check-web \
	test test-coverage test-backend test-app \
	build build-desktop build-web \
	package-linux package-windows release-prepare

help:
	@printf '%s\n' \
		'Uso: make <alvo>' \
		'' \
		'Instalação:' \
		'  install              Instala desktop, web e app com Bun' \
		'  install-desktop      Instala dependências de apps/desktop' \
		'  install-web          Instala dependências de apps/web' \
		'  install-app          Instala dependências do app' \
		'' \
		'Desenvolvimento:' \
		'  dev                  Dev completo (Blood + Vite + app)' \
		'  dev-frontend         Vite do frontend no navegador' \
		'  dev-web              Site Astro em modo dev' \
		'  preview-web          Prévia do build do site' \
		'' \
		'Qualidade:' \
		'  typecheck            Tipos do frontend e do app' \
		'  check-web            Conferência do site Astro' \
		'  test                 Testes do frontend desktop' \
		'  test-coverage        Testes do frontend com cobertura' \
		'  test-backend         Testes do backend Blood' \
		'  test-app             Testes do app' \
		'' \
		'Build e empacotamento:' \
		'  build                Build do frontend (TypeScript + Vite)' \
		'  build-desktop        Bundle desktop completo (Blood + frontend + app)' \
		'  build-web            Build do site Astro' \
		'  package-linux        Empacota .deb/.rpm (requer build-desktop)' \
		'  package-windows      Empacota instalador NSIS .exe (requer build-desktop)' \
		'  release-prepare      Sincroniza versão e configuração de updater'

install-desktop:
	cd $(DESKTOP) && $(BUN) install --frozen-lockfile

install-web:
	cd $(WEB) && $(BUN) install --frozen-lockfile

install-app:
	cd $(APP_CODE) && $(BUN) install --frozen-lockfile

install: install-desktop install-web install-app

dev:
	$(BUN) scripts/desktop.mjs dev

dev-frontend:
	cd $(DESKTOP) && $(BUN) run dev

dev-web:
	cd $(WEB) && $(BUN) run dev

preview-web:
	cd $(WEB) && $(BUN) run preview

typecheck-desktop:
	cd $(DESKTOP) && $(BUN) run typecheck

typecheck-app:
	cd $(DESKTOP) && $(BUN) x tsc --project app/electrobun/tsconfig.json --noEmit

typecheck: typecheck-desktop typecheck-app

check-web:
	cd $(WEB) && $(BUN) run check

test:
	cd $(DESKTOP) && $(BUN) run test

test-coverage:
	cd $(DESKTOP) && $(BUN) run test:coverage

test-backend:
	$(BUN) scripts/test-backend.mjs

test-app:
	cd $(APP_CODE) && $(BUN) run test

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
