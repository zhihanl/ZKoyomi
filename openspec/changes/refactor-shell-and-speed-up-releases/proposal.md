## Why

Every feature now lands in one 4,700-line `AppShell.svelte` that owns data loading, preferences, reminders, the entry editor, grid geometry, pointer editing, zoom, swipe, and navigation at once, with the two provider adapters and several Svelte components not far behind; changes are slow to review and easy to break. At the same time a release takes about eight minutes and a late browser-test failure costs a full retry, because 155 Playwright tests run on one worker after everything else, the production image is built twice under emulation, dependencies are reinstalled twice, and 15 of the 17 seconds of unit tests exercise the release script itself.

## What Changes

- Split `AppShell.svelte` into focused components (time grid, all-day row, day headings) and rune-based state modules (entry editor, grid gestures, preferences, reminder settings, item loading), with no file over 800 lines and no change to behaviour, markup, or styling.
- Split the Google and CalDAV provider adapters into read, write, sync, and shared modules behind one `CalendarProvider` interface so the calendar service stops branching on the provider name.
- Break `QuickEntryField`, `EntryPanel`, `CalendarSidebar`, and `SourcesSettings` into sub-components along their existing visual sections.
- Run browser tests as two Playwright projects — mocked specs in parallel and Radicale-backed specs serially — and order validation so cheap checks fail first.
- Build the production image once on the native platform and copy it into both architecture images; reinstall dependencies only when the lockfile changed.
- Run the release-workflow tests only when `scripts/`, the `justfile`, or the Compose files changed since the last release tag, and move them out of the default unit run.
- Keep at most one browser test per capability requirement, backfill unit tests where a browser test was the only coverage of real logic, and delete the rest; propose the deletion list for approval before applying it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `release-publishing`: validation runs browser tests in parallel projects, cross-builds the image, and gates release-workflow tests on script changes while keeping the same preflight, verification, and failure guarantees.

## Impact

`src/routes/_components/*` and new `src/lib/calendar/*.svelte.ts` state modules, `src/lib/server/providers/{google,caldav}/` folders and `calendar-service.ts`, `playwright.config.ts`, `vitest.config.ts`, `Dockerfile`, `docker/compose.dev.yaml`, `justfile`, `scripts/workflow.sh`, `tests/e2e/*` (pruned and reorganised), `tests/unit/*` (backfilled), and `docs/development.md`. No user-visible behaviour, API, data, or spec requirement other than release validation changes. No new dependencies.
