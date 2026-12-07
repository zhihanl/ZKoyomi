# Proposal

## Why

The calendar screen and provider implementations combine several responsibilities in large files, making changes difficult to isolate and verify. Organizing them around cohesive features and boundaries will make future work easier without changing application behavior.

## What Changes

- Extract the calendar toolbar, sidebar, and entry panel into focused Svelte components while retaining shared state and gesture coordination in the calendar view.
- Co-locate components used only by the calendar page with that route; keep reusable calendar code in `src/lib` and provider code in server-only modules.
- Organize CalDAV and Google server code by provider and separate iCalendar parsing from writing.
- Unify calendar item creation, updates, and deletion behind a consistent client API/store boundary.
- Move unit, integration, and browser tests and their fixtures into a dedicated `tests/` directory, updating test tooling and imports.
- Preserve existing calendar interactions, provider semantics, HTTP contracts, and persisted preferences, with targeted regression tests and Docker validation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. This is a behavior-preserving refactor; the existing `calendar-view` requirements remain unchanged.

## Impact

- Affected areas: `src/routes`, `src/lib/calendar`, `src/lib/server`, `tests/`, test configuration, and directly dependent imports.
- Follow the [SvelteKit project structure](https://svelte.dev/docs/kit/project-structure): routes and route-only components live under `src/routes`, shared library code under `src/lib`, and private provider code under a `server` directory. Public endpoints and data formats do not change.
- Keep all tests in `tests/`, grouped by test type and feature; Vitest and Playwright will discover them there.
- No new dependencies, features, migration of stored data, or Google account verification are planned.
