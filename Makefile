SHELL := /bin/bash

.PHONY: help up down logs ps build prod-up prod-down prod-logs prod-ps prod-seed migrate revision seed backend-sync backend-lint backend-test frontend-install frontend-lint frontend-build openapi-sync e2e load-test backup-drill test lint

help: ## Show available targets
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2}'

up: ## Start full local stack via Docker Compose
	docker compose up -d --build

down: ## Stop local stack
	docker compose down

logs: ## Follow Docker Compose logs
	docker compose logs -f

ps: ## List Docker Compose services
	docker compose ps

build: ## Build Docker Compose images
	docker compose build

prod-up: ## Start production stack using .env.production
	docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build

prod-down: ## Stop production stack
	docker compose --env-file .env.production -f docker-compose.prod.yml down

prod-logs: ## Follow production stack logs
	docker compose --env-file .env.production -f docker-compose.prod.yml logs -f

prod-ps: ## List production stack services
	docker compose --env-file .env.production -f docker-compose.prod.yml ps

prod-seed: ## Seed super admin, base skills, and job categories in prod (no mock data)
	printf '%s\n' \
	  'import asyncio' \
	  'from app.core.config import get_settings' \
	  'from app.core.database import create_db_engine_and_sessionmaker' \
	  'from app.seed import seed_super_admin, seed_skills, seed_job_categories' \
	  'async def main():' \
	  '    s = get_settings()' \
	  '    e, sm = create_db_engine_and_sessionmaker(s)' \
	  '    async with sm() as db:' \
	  '        await seed_super_admin(db, s)' \
	  '        await seed_skills(db)' \
	  '        await seed_job_categories(db)' \
	  '    await e.dispose()' \
	  'asyncio.run(main())' \
	| docker compose --env-file .env.production -f docker-compose.prod.yml exec -T api python -

migrate: ## Run Alembic migrations inside backend
	cd backend && uv run alembic upgrade head

revision: ## Create a new Alembic migration (usage: make revision msg="...")
	cd backend && uv run alembic revision --autogenerate -m "$(msg)"

seed: ## Run idempotent database seed script
	cd backend && uv run python -m app.seed

backend-sync: ## Install/sync backend dependencies with uv
	cd backend && uv sync

backend-lint: ## Run ruff and mypy on backend
	cd backend && uv run ruff check . && uv run ruff format --check . && uv run mypy src

backend-test: ## Run backend pytest suite
	cd backend && uv run pytest -v

frontend-install: ## Install frontend dependencies with npm
	cd frontend && npm ci

frontend-lint: ## Run eslint and TypeScript check on frontend
	cd frontend && npm run lint && npx tsc --noEmit

frontend-build: ## Build Next.js frontend
	cd frontend && npm run build

lint: backend-lint frontend-lint ## Run all linters and type checks

test: backend-test ## Run all automated tests

openapi-sync: ## Sync OpenAPI schema to frontend TypeScript definitions
	cd frontend && npm run openapi:sync

e2e: ## Run Playwright E2E suite against running stack
	cd frontend && npm run e2e

load-test: ## Run k6 load test baseline via Docker
	docker run --rm --network host -v "$(CURDIR)/infra/load:/scripts:ro,z" grafana/k6 run /scripts/k6-baseline.js

backup-drill: ## Run PostgreSQL backup and restore verification drill
	./infra/scripts/backup-db.sh && ./infra/scripts/restore-db.sh
