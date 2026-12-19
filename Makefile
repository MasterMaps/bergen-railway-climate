.DEFAULT_GOAL := help

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-15s %s\n", $$1, $$2}'

install: ## Install dependencies with uv
	uv sync

run: ## Start the app with uvicorn
	set -a && . ./.env && set +a && \
		uv run uvicorn open_geo_service.main:service --reload --reload-include "*.yaml" --reload-include "*.yml" --port 8002

install-app: ## Install the app's dependencies (Node.js 22)
	cd app && npm install

dev-app: ## Start the app with live reload, against the instance on :8002
	cd app && npm run dev

build-app: ## Build the app into app/dist
	cd app && npm run lint && npm run build

app-api-types: ## Regenerate the app's API types from the running instance
	cd app && npm run api-types

station-tables: ## Store seNorge's values at each station, for the station profile (instance on :8002)
	uv run --no-sync python scripts/station_tables.py
