.PHONY: help install dev build preview typecheck validate licenses test smoke watch clean

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

install: ## Install dependencies
	npm install

dev: ## Start the dev server (http://localhost:5177 — check output if taken)
	npm run dev

build: ## Type-check, build for production (dist/) and run the license gate
	npm run build

preview: ## Serve the production build locally
	npm run preview

typecheck: ## Run the TypeScript compiler without emitting
	npm run typecheck

validate: ## Replay all 15 levels at every ease step (solvable with parts, unsolvable without)
	npm run validate

licenses: ## Assert every dependency is free/open-source and that zero asset files ship
	npm run check:licenses

test: ## Run the Vitest suite (physics, levels, shelf, save, strings)
	npm test

smoke: ## Drive real mouse events in headless Chrome — dock drag, hit zones, no wedged drags
	npm run smoke:input

watch: ## Run the Vitest suite in watch mode
	npm run test:watch

clean: ## Remove build output and dependencies
	rm -rf dist node_modules
