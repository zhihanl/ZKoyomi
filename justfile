default:
	@just --list

# Start the development app and seeded Radicale server.
dev:
	docker compose -f compose.dev.yaml up

# Stop development services and keep their named volumes.
dev-down:
	docker compose -f compose.dev.yaml down

# Stop development services and remove their named volumes and seeded data.
dev-reset:
	docker compose -f compose.dev.yaml down --volumes

# Run the Svelte/TypeScript checks in Docker.
check:
	docker compose -f compose.dev.yaml run --rm app sh -c 'npm ci && npm run check'

# Run unit and Radicale integration tests in Docker.
test *args:
	docker compose -f compose.dev.yaml run --rm app sh -c 'npm ci && npm test -- {{args}}'

# Format changed files with the project's Prettier configuration.
format +paths:
	docker compose -f compose.dev.yaml run --rm app sh -c 'npm ci && npm exec -- prettier --write {{paths}}'

# Run lint and formatting checks in Docker.
lint:
	docker compose -f compose.dev.yaml run --rm app sh -c 'npm ci && npm run lint'

# Run the serial Playwright suite in its Docker image.
test-e2e:
	docker compose -f compose.dev.yaml --profile test run --rm e2e

# Run all project checks and test suites.
validate:
	docker compose -f compose.dev.yaml run --rm app sh -c 'npm ci && npm run check && npm test && npm run lint'
	docker compose -f compose.dev.yaml --profile test run --rm e2e

# Build the production Docker image.
prod-build:
	docker compose -f compose.yaml build app

# Build and start the production service.
prod-up: prod-build
	docker compose -f compose.yaml up -d

# Stop the production service.
prod-down:
	docker compose -f compose.yaml down

# Follow production service logs.
prod-logs:
	docker compose -f compose.yaml logs -f app
