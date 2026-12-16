## 1. Recurring CalDAV tasks on the grid

- [x] 1.1 Fetch grid-range VTODOs without a server time range through a per-version object cache shared with task views; verify with a provider unit test that emulates master-only matching and with the Radicale integration suite.

## 2. Startup screen

- [x] 2.1 Add the `startScreen` preference with validation and a Settings > General control; verify validation and defaults with unit tests.
- [x] 2.2 Redirect once on first load from `/` to the chosen task view, skipping notification and settings deep links; verify with a browser test.

## 3. Page zoom lock and quick-add focus

- [x] 3.1 Lock the viewport scale, refuse page pinch and double-tap zoom at the document root, and keep the quick-add field at 16px on coarse pointers; verify the grid still pinch-zooms and the field no longer magnifies in browser tests.

## 4. Swipe navigation and three-day stepping

- [x] 4.1 Add `navigationStepDays` and use it for arrows, shortcuts, and swipe so three-day view moves one day; verify with unit and browser tests.
- [x] 4.2 Detect horizontal swipes on the time grid without disturbing vertical scrolling, pinch, long press, or drag edits; verify in Chromium and WebKit browser tests.

## 5. Raw entry data

- [x] 5.1 Add `GET /api/items/:id/source` backed by CalDAV and Google provider readers; verify with unit tests for both providers and an error case.
- [x] 5.2 Add the Show raw entry data preference and the entry editor Raw data disclosure with Copy; verify with a browser test.

## 6. Documentation and validation

- [x] 6.1 Update the user guide and API docs for all five changes.
- [x] 6.2 Format changed files, run Svelte/TypeScript checks, lint, focused unit/integration tests, browser tests, and validate the OpenSpec change.

## Verification notes

- Unit: provider range/source tests, preferences, swipe tracker, and navigation step pass; Radicale integration suite 17/17 after re-seeding the long-running container.
- Browser (Docker, Chromium): full e2e suite green — mobile 12/12 including swipe, zoom lock, startup screen, and raw data; calendar and settings 63/63 with the three-day step updated to one day; mini-calendar, reminders, and search 26/26.
- Svelte/TypeScript check, ESLint, and Prettier pass. OpenSpec validation passes with the usual long-requirement warnings.
- Physical iOS Safari and Home Screen behaviour (focus magnification, page pinch, swipe feel) have not been verified on a device.
- Pre-existing, unrelated: `tests/unit/workflow.test.ts` release tests time out at 5s on this machine.

## Workflow follow-up

- Archive through `just archive fix-caldav-tasks-and-mobile-navigation` after verification.
