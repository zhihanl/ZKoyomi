# Design

## Context

See the proposal for motivation. `CalendarView.svelte` owns view state, editor state, pointer and zoom coordination, rendering, and styles. Provider logic and iCalendar mapping live in large files under `$lib/server`. Item creation is handled by the view, whereas updates and deletes use the client store.

The existing `calendar-view` specification and API contracts remain authoritative. Tests run in the Docker development environment.
The [SvelteKit project structure documentation](https://svelte.dev/docs/kit/project-structure) describes `src/routes` for routes and route-only components, `src/lib` for library code, and `server` directories for server-only code. Its project tree is a typical layout, not a requirement to create every optional directory.

## Goals / Non-Goals

**Goals:**

- Make UI and provider responsibilities easier to locate and test without changing observable behavior.
- Preserve existing user data, local-storage keys, route contracts, provider error and conflict handling, and accessibility.
- Deliver small, independently verifiable refactoring steps.

**Non-Goals:**

- Add features, change the layout or interaction model, or redesign providers and caching.
- Change recurrence, time zone, optimistic update, or provider write semantics.
- Verify a real Google account, add dependencies, or migrate persisted data.

## Decisions

### Extract cohesive UI components, retaining orchestration

Move the page-specific `CalendarView.svelte` and its extracted toolbar, sidebar, and entry panel into `src/routes/_components/`, alongside the page that uses them. Use explicit props and callbacks. Keep the parent responsible for shared calendar state, pointer capture, drag previews, zoom, lifecycle, and data loading. Move each component's scoped styles with its markup, accounting for selectors and CSS custom properties crossing component boundaries.

Keep reusable calendar types, grid logic, interaction helpers, and the client store in `src/lib/calendar`; use the project's existing `#lib` import convention where appropriate. This route-local split follows SvelteKit's guidance for components used by a single route, rather than treating every component as a shared library. It also avoids a broad component rewrite or new global state system. Preserve keyboard shortcuts, focus behavior, accessibility labels, and read-only controls.

### Keep SvelteKit boundaries and organize server code by provider

Keep HTTP handlers under `src/routes/api` and provider implementation under `$lib/server`, with CalDAV and Google code grouped in provider-specific directories. Separate iCalendar reading/mapping from serialization and writes, extracting only shared helpers genuinely needed by both. Group the corresponding tests and fixtures by responsibility under `tests/`, and update imports as modules move.

Keep `calendar-service` as the coordination boundary. Its current explicit dispatch is acceptable; introduce a typed provider interface only if it reduces actual duplication without obscuring provider-specific behavior. This avoids imposing a speculative layered architecture or unnecessary wrappers.

### Respect SvelteKit project conventions without unnecessary moves

Keep route files and API handlers under `src/routes`, and reusable components and utilities under `src/lib`. Keep credentials and provider implementations in `src/lib/server` so SvelteKit enforces the server-only import boundary. Keep `src/app.html` as the application template and leave the existing TypeScript configuration extending SvelteKit's generated configuration. Do not create optional hooks, service workers, or other framework files solely to mirror an example tree.

Place tests outside `src` in a dedicated `tests/` tree:

```text
tests/
  unit/           # Vitest unit tests, grouped by source feature
  integration/    # Vitest provider integration tests
  e2e/            # Playwright browser tests
  fixtures/       # Test-only fixtures, grouped by feature
```

Move the existing tests and test-only fixtures, update relative imports and fixture paths, and configure Vitest and Playwright to discover their respective directories. Update TypeScript inclusion and lint/format targets so moved tests remain checked, plus any Docker or documentation references to old paths. Preserve the existing test cases and Radicale integration setup. The SvelteKit documentation describes co-located unit tests as a common convention; this dedicated tree is a deliberate project preference, not a framework requirement. Continue importing assets through Vite where appropriate; reserve `static` for files needing unchanged public names.

### Centralize client item operations

Move the create request and response parsing out of the view into the client item store or a narrowly scoped API helper used by it. The view requests creation and displays errors; the boundary owns transport and normalized item handling alongside update and delete. Preserve existing create and edit semantics, notifications, rollback, and conflict refresh; do not silently change which errors reach the user.

### Protect behavior with focused regression tests

Before moving code, identify gaps in coverage of the specific behavior being extracted and add focused tests where needed. Keep the existing unit and browser tests and run relevant Docker tests after each stage. The final integration pass checks the full Docker unit, type-check, lint, and browser suites. No new specification delta is needed because behavior is unchanged.

## Risks / Trade-offs

- **Reactive ownership or event propagation changes** → Extract one component at a time; test editor save/cancel, keyboard shortcuts, accessibility and pointer interactions.
- **Svelte scoped styles or layout change** → Move styles alongside markup and verify week/day layout, all-day row, zoom and editor in the browser.
- **Provider imports or state change** → Move code with tests and fixtures, preserve cache and client lifetimes, and run Google mock and Radicale integration tests.
- **Moved tests are skipped or no longer checked** → Compare test discovery and counts with the baseline; update Vitest, Playwright, TypeScript, lint, fixture paths, and Docker references before refactoring implementation.
- **Create/update error handling diverges or optimistic behavior changes** → Cover success and error paths, conflict rollback, and backdated creation with focused store and browser tests.
- **Moves produce a large review surface** → Group work into small stages and avoid unrelated fixes or broad renaming.

## Migration Plan

Refactor the UI, provider modules, and client API in separately validated stages; update documentation only where developer-facing structure or commands change. Deploy the application normally: no data migration is required. Roll back the relevant refactoring commits or deployment if a regression is found.
