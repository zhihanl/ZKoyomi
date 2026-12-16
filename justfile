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
	docker compose --project-directory . -f docker/compose.dev.yaml run --build --rm app sh -c 'sh scripts/install-deps.sh && npm run check'

# Run unit and Radicale integration tests in Docker.
test *args:
	docker compose --project-directory . -f docker/compose.dev.yaml run --build --rm app sh -c 'sh scripts/install-deps.sh && npm test -- {{args}}'

# Format changed files with the project's Prettier configuration.
format +paths:
	docker compose --project-directory . -f docker/compose.dev.yaml run --build --rm app sh -c 'sh scripts/install-deps.sh && npm exec -- prettier --write {{paths}}'

# Run lint and formatting checks in Docker.
lint:
	docker compose --project-directory . -f docker/compose.dev.yaml run --build --rm app sh -c 'sh scripts/install-deps.sh && npm run lint'

# Run the Playwright suites in their Docker image: mocked specs in parallel, then Radicale-backed specs serially.
test-e2e *args:
	docker compose --project-directory . -f docker/compose.dev.yaml --profile test run --rm e2e sh -c 'sh scripts/install-deps.sh && npm run test:e2e -- {{args}}'

# Run the release-workflow tests (slow; they spawn git and tool shims).
test-workflow:
	docker compose --project-directory . -f docker/compose.dev.yaml run --build --rm app sh -c 'sh scripts/install-deps.sh && npm run test:workflow'

# Run the release-workflow tests only when the release machinery changed since the last release tag.
test-workflow-if-changed:
	#!/usr/bin/env sh
	set -eu
	last=$(git describe --tags --abbrev=0 2>/dev/null || true)
	if [ -z "$last" ] || [ -n "$(git diff --name-only "$last" -- scripts justfile docker/compose.dev.yaml docker/compose.prod.yaml vitest.workflow.config.ts tests/workflow tests/fixtures/workflow)" ]; then
		just test-workflow
	else
		echo "Release machinery unchanged since $last; skipping workflow tests."
	fi

# Run all project checks and test suites, cheapest first.
validate:
	docker compose --project-directory . -f docker/compose.dev.yaml run --build --rm app sh -c 'sh scripts/install-deps.sh && npm test && npm run lint && npm run check'
	just test-workflow-if-changed
	docker compose --project-directory . -f docker/compose.dev.yaml --profile test run --rm e2e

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
