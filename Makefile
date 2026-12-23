# Takmirin — semua perintah lewat Docker. Host hanya butuh `docker` + `make` (+ bash untuk scripts/tasks.sh).
SHELL := /bin/bash
export HOST_UID := $(shell id -u)
export HOST_GID := $(shell id -g)

COMPOSE := docker compose
TOOLS   := $(COMPOSE) --profile tools run --rm tools
GEN_PATHS := apps/api/internal/spec/openapi.yaml apps/api/internal/db/gen apps/web/src/lib/api-generated "apps/api/internal/modules/*/api"

.DEFAULT_GOAL := help
.PHONY: help dev up down logs psql generate generate-check migrate migrate-down migrate-new seed reset-db \
        test test-api test-web test-landing lint check check-rules spec-lint spec-check e2e build verify \
        tasks tasks-next tasks-check shot tools-image image image-smoke

.env:
	cp .env.example .env
	@echo ".env dibuat dari .env.example"

help:
	@echo "dev up down logs psql | generate generate-check | migrate migrate-down migrate-new name=x seed reset-db"
	@echo "test test-api test-web test-landing | lint check spec-lint spec-check | build verify e2e | image image-smoke"
	@echo "tasks tasks-next tasks-check | shot ID=<id> PATHS=/a,/b [ROLE=admin] [VIEWPORTS=360x640,1280x800] [THEMES=light,dark]"

## ---- siklus hidup
dev: .env
	$(COMPOSE) up -d db
	$(MAKE) migrate
	$(COMPOSE) up api web

up: .env
	$(COMPOSE) up -d

down:
	$(COMPOSE) down

logs:
	$(COMPOSE) logs -f --tail=100

psql: .env
	$(COMPOSE) up -d db
	$(COMPOSE) exec db sh -c 'psql -U "$$POSTGRES_USER" "$$POSTGRES_DB"'

tools-image: .env
	$(COMPOSE) --profile tools build tools

## ---- generate
generate: .env
	$(TOOLS) sh -c '\
	  scripts/gen-spec-copy.sh && \
	  scripts/gen-oapi.sh && \
	  (cd packages/db && sqlc generate) && \
	  pnpm install --prefer-offline && \
	  pnpm --filter web generate && \
	  gofmt -w apps/api/internal && \
	  pnpm --filter web exec prettier --write src/lib/api-generated >/dev/null'

generate-check: generate
	@$(TOOLS) sh -c '\
	  git -c safe.directory=/workspace diff --exit-code -- $(GEN_PATHS) && \
	  test -z "$$(git -c safe.directory=/workspace ls-files --others --exclude-standard -- $(GEN_PATHS))"' \
	  && echo "generate-check: ok (diff nol)" \
	  || { echo "generate-check: GAGAL — hasil generate berbeda dari yang di-commit; jalankan 'make generate' lalu commit"; exit 1; }

## ---- database
migrate: .env
	$(TOOLS) scripts/migrate.sh DATABASE_URL up

migrate-down: .env
	$(TOOLS) scripts/migrate.sh DATABASE_URL down 1

migrate-new:
	@test -n "$(name)" || { echo "pakai: make migrate-new name=nama_migrasi"; exit 1; }
	$(TOOLS) migrate create -ext sql -dir packages/db/migrations -seq -digits 6 $(name)

seed: .env
	$(COMPOSE) run --rm api go run ./cmd/seed

reset-db: .env
	$(COMPOSE) up -d db
	$(TOOLS) sh -c 'psql "$$DATABASE_URL" -v ON_ERROR_STOP=1 -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public; CREATE EXTENSION IF NOT EXISTS citext; CREATE EXTENSION IF NOT EXISTS btree_gist; CREATE EXTENSION IF NOT EXISTS pgcrypto;"'
	$(MAKE) migrate
	@# api yang sedang jalan menyimpan cache tipe/statement pgx dari skema lama: restart agar tidak 500 setelah reset
	@if [ -n "$$($(COMPOSE) ps -q api)" ]; then $(COMPOSE) restart api; fi
	$(MAKE) seed

## ---- test & lint
test: test-api test-web test-landing

test-api: .env
	$(TOOLS) scripts/migrate.sh TEST_DATABASE_URL up
	$(COMPOSE) run --rm api /workspace/scripts/go-test.sh

test-web: .env
	$(TOOLS) sh -c 'pnpm install --prefer-offline && pnpm --filter web test'

test-landing: .env
	$(TOOLS) sh -c 'pnpm install --prefer-offline && pnpm --filter landing test'

lint: .env
	$(TOOLS) sh -c '\
	  cd apps/api && go vet ./... && golangci-lint run ./... && cd ../.. && \
	  pnpm install --prefer-offline && pnpm --filter web lint && pnpm --filter web typecheck && \
	  pnpm --filter landing lint && pnpm --filter landing typecheck'

check-rules: .env
	$(TOOLS) scripts/check-rules.sh

check: check-rules tasks-check lint

spec-lint: .env
	$(TOOLS) redocly lint packages/openapi/openapi.yaml

spec-check: .env
	$(TOOLS) scripts/check-spec.sh

# E2E (Playwright, service `e2e`): menaikkan stack, mereset DB dev + seed, memuat fixture org kedua, membangun web
# produksi untuk uji PWA (e2e/.dist/v1), menjalankan suite, lalu memeriksa teks PDF artefak (pdftotext).
# Argumen tambahan: make e2e E2E_ARGS="--project=desktop tests/pwa.spec.ts" (pemeriksaan PDF dilewati).
e2e: .env
	$(COMPOSE) up -d db api web
	$(MAKE) reset-db
	$(COMPOSE) exec -T db sh -c 'psql -U "$$POSTGRES_USER" "$$POSTGRES_DB" -v ON_ERROR_STOP=1 -q' < e2e/fixtures/org-b.sql
	rm -rf e2e/artifacts e2e/test-results
	$(TOOLS) sh -c 'pnpm install --prefer-offline && pnpm --filter web exec vite build --outDir /workspace/e2e/.dist/v1 --emptyOutDir'
	$(COMPOSE) --profile e2e run --rm e2e npx playwright test -c e2e/playwright.config.ts $(E2E_ARGS)
	$(if $(E2E_ARGS),,$(TOOLS) e2e/check-pdfs.sh)

# Image tunggal (API + web + Chromium; tanpa DB). VERSION diisi ke health `version` dan label OCI.
IMAGE   ?= takmirin:local
VERSION ?= dev
REVISION ?= $(shell git rev-parse --short HEAD 2>/dev/null || echo unknown)
image:
	docker build -t $(IMAGE) --build-arg VERSION=$(VERSION) --build-arg REVISION=$(REVISION) .

# Menjalankan image + Postgres dari docker-compose.prod.yml, lalu memeriksa health, SPA, header cache, bootstrap.
image-smoke: image
	scripts/smoke-image.sh $(IMAGE)

build: image

verify: check spec-check generate-check test e2e

## ---- antrean tugas & bukti visual
tasks:
	@scripts/tasks.sh list

tasks-next:
	@scripts/tasks.sh next $(EXECUTOR)

tasks-check:
	@scripts/tasks.sh check

# make shot ID=05-ui PATHS=/login,/ [ROLE=admin] [VIEWPORTS=360x640,1280x800] [THEMES=light,dark]
shot: .env
	@test -n "$(ID)" -a -n "$(PATHS)" || { echo "pakai: make shot ID=<id-tugas> PATHS=/a,/b [ROLE=admin] [VIEWPORTS=...] [THEMES=...]"; exit 1; }
	$(COMPOSE) up -d db api web
	$(COMPOSE) --profile e2e run --rm \
	  -e SHOT_ID='$(ID)' -e SHOT_PATHS='$(PATHS)' -e SHOT_ROLE='$(ROLE)' \
	  -e SHOT_VIEWPORTS='$(VIEWPORTS)' -e SHOT_THEMES='$(THEMES)' \
	  e2e node scripts/shot.mjs
