default:
	@just --list

# Start the development app and seeded Radicale server.
dev:
	docker compose --project-directory . -f docker/compose.dev.yaml up --build

# Stop development services and keep their named volumes.
dev-down:
	docker compose --project-directory . -f docker/compose.dev.yaml down

# Stop development services and remove their named volumes and seeded data.
dev-reset:
	docker compose --project-directory . -f docker/compose.dev.yaml down --volumes

# Run the Svelte/TypeScript checks in Docker.
check:
	docker compose --project-directory . -f docker/compose.dev.yaml run --build --rm app sh -c 'npm ci && npm run check'

# Run unit and Radicale integration tests in Docker.
test *args:
	docker compose --project-directory . -f docker/compose.dev.yaml run --build --rm app sh -c 'npm ci && npm test -- {{args}}'

# Format changed files with the project's Prettier configuration.
format +paths:
	docker compose --project-directory . -f docker/compose.dev.yaml run --build --rm app sh -c 'npm ci && npm exec -- prettier --write {{paths}}'

# Run lint and formatting checks in Docker.
lint:
	docker compose --project-directory . -f docker/compose.dev.yaml run --build --rm app sh -c 'npm ci && npm run lint'

# Run the serial Playwright suite in its Docker image.
test-e2e *args:
	docker compose --project-directory . -f docker/compose.dev.yaml --profile test run --rm e2e sh -c 'npm ci && npm run test:e2e -- {{args}}'

# Run all project checks and test suites.
validate:
	docker compose --project-directory . -f docker/compose.dev.yaml run --build --rm app sh -c 'npm ci && npm run check && npm test && npm run lint'
	docker compose --project-directory . -f docker/compose.dev.yaml --profile test run --rm e2e

# Build the production Docker image.
prod-build:
	docker compose --project-directory . -f docker/compose.prod.yaml build app

# Build and start the production service.
prod-up: prod-build
	docker compose --project-directory . -f docker/compose.prod.yaml up -d

# Stop the production service.
prod-down:
	docker compose --project-directory . -f docker/compose.prod.yaml down

# Follow production service logs.
prod-logs:
	docker compose --project-directory . -f docker/compose.prod.yaml logs -f app

# Initialize Unreleased history once from existing OpenSpec archives.
changelog-init:
	bash scripts/workflow.sh changelog-init

# Archive and update release notes; pass true to skip spec synchronization.
archive change skip_specs="false":
	bash scripts/workflow.sh archive {{quote(change)}} {{quote(skip_specs)}}

# Authenticate to Docker Hub using Docker's interactive credential handling.
registry-login:
	docker login --username zhihanl43

# Select a container-backed builder for multi-platform release images.
release-builder:
	docker buildx create --name zkoyomi-release --driver docker-container --use

# Validate, version, tag, and publish a production release and latest.
release bump:
	bash scripts/workflow.sh release {{quote(bump)}}

# Finish a pending release without bumping its version again.
release-resume version:
	bash scripts/workflow.sh release-resume {{quote(version)}}
