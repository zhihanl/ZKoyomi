# Tasks

## 1. Baseline

- [x] 1.1 Run the existing Docker type check, unit/integration tests, lint, and serial browser suite; record any pre-existing failures before refactoring.
- [x] 1.2 Move unit and integration tests and their test-only fixtures into `tests/unit`, `tests/integration`, and `tests/fixtures`; update imports, fixture paths, Vitest discovery, TypeScript inclusion, and lint/format targets, then verify Docker test discovery and results against the baseline.
- [x] 1.3 Move browser tests into `tests/e2e`, update Playwright configuration and any Docker or documentation references, and verify the full serial Docker browser suite discovers and runs the same tests.

Baseline: type checking and lint passed; 92 unit tests passed when the CalDAV integration tests were disabled. The initial isolated integration run could not resolve `radicale` (4 failures), and the initial parallel browser run could not load its expected calendar content (7 failures). These were resolved by running integration tests with their Docker dependency and configuring Playwright for one worker; the standard Docker commands now pass all 98 unit/integration tests and all 10 browser tests.

## 2. Calendar UI

- [x] 2.1 Move the page-only calendar view under `src/routes/_components/` and update its imports while keeping reusable code under `src/lib`; verify the page renders and type checking passes in Docker.
- [x] 2.2 Extract the toolbar with its scoped styles and explicit navigation/view callbacks; verify week/day navigation, keyboard shortcuts, labels, and layout with focused browser tests.
- [x] 2.3 Extract the sidebar with its scoped styles and visibility/create callbacks; verify calendar toggles, persisted preferences, and the create action with focused browser tests.
- [x] 2.4 Extract the entry panel with explicit editor state and callbacks; verify create/edit/delete, validation errors, read-only controls, task completion, focus and Escape behavior with focused browser tests.
- [x] 2.5 Verify the remaining parent still owns pointer capture, drag previews, zoom, lifecycle, and data loading; run interaction unit tests and focused browser tests for drag, resize, zoom, and all-day rendering.

## 3. Provider organization

- [x] 3.1 Group CalDAV implementation under the server-only provider area and update implementation and test imports; run the CalDAV integration tests against Docker Radicale.
- [x] 3.2 Separate iCalendar parsing/mapping from writing, sharing only necessary helpers; run the iCalendar fixture tests and CalDAV integration tests for recurrence, tasks, conflicts, and preserved properties.
- [x] 3.3 Group Google implementation under the server-only provider area and update implementation and test imports; run Google mock tests and server type checking, preserving provider state and request behavior.

## 4. Client item boundary

- [x] 4.1 Move item creation transport and response parsing from the calendar view into the client item store or a helper it uses; add focused tests for successful creation and API errors and run the store tests.
- [x] 4.2 Verify the unified create/update/delete flow retains error notices, optimistic rollback, conflict refresh, and backdated creation using focused store and browser tests.

## 5. Integration

- [x] 5.1 Run the Docker `npm run check`, `npm test`, `npm run lint`, and full serial Playwright suite; compare against the baseline and resolve regressions caused by the refactor.
- [x] 5.2 Verify route-only components, reusable library code, server-only providers, and the dedicated `tests/` tree match the design; confirm API routes, payload formats, local-storage keys, and `calendar-view` requirements remain unchanged, and update directly affected developer documentation if needed.
