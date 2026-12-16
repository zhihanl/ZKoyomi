## 1. Release pipeline speed

- [x] 1.1 Split browser tests into `mocked` (parallel) and `radicale` (serial) Playwright projects and directories; verify the full suite passes with both projects and reports its wall time.
- [x] 1.2 Cross-build the production image on the native platform and copy it into both architecture images; add a unit test asserting no runtime dependency has native bindings; verify a local multi-platform build and manifest inspection.
- [x] 1.3 Skip `npm ci` in the app and e2e containers when the lockfile hash is unchanged; verify a second `just test` run skips the install.
- [x] 1.4 Reorder `just validate` (unit → lint → check → mocked e2e → radicale e2e) and update the release-publishing spec; verify with the workflow tests.
- [x] 1.5 Move the workflow tests out of the default Vitest include, add `just test-workflow`, and gate them in `just validate` on changes under `scripts/`, `justfile`, and `docker/compose*.yaml` since the last tag; verify both the skip and run paths.

## 2. AppShell decomposition

- [x] 2.1 Extract `grid-gestures.svelte.ts` (pointer, long press, zoom, pinch, swipe, edge auto-scroll) and `editor-state.svelte.ts`; verify the unmodified browser suite passes.
- [x] 2.2 Extract `preference-state.svelte.ts`, `reminder-settings.svelte.ts`, and `item-loading.svelte.ts`; verify the unmodified browser suite passes.
- [x] 2.3a Extract `TimeGrid.svelte` with its styles; verified: normalised DOM snapshot of the calendar page identical before and after (only a clock-jitter fraction and a component-boundary comment differ) and the browser suite passes unmodified.
- [x] 2.3b Extract `AllDayRow.svelte` and `DayHeadings.svelte` with their styles; verified: browser suite unmodified plus a new style-parity test (completed/editing rules reach both rows) that fails when a shared rule is dropped — which caught two rules lost in 2.3a.
- [ ] 2.4 Confirm no file under `src/` exceeds 800 lines and `AppShell.svelte` is under 1,000; verify with a lint-style check in `just lint`. Progress: AppShell 4,728 → 2,239; `grid-gestures.svelte.ts` split to 664 + `gesture-values.ts` 393; `editor-state.svelte.ts` (1,075) still needs its save/patch-building and draft-geometry parts split out; remaining shell candidates are keyboard shortcuts, quick-add/add-sheet, item label formatting, and item write actions.

## 3. Provider split

- [x] 3.1 Introduce the `CalendarProvider` interface and resolve providers once in `calendar-service.ts`; verify service unit tests pass.
- [x] 3.2 Split `providers/google.ts` and `providers/caldav.ts` into folders (`discovery`, `read`, `write`, `sync`, `shared`, `index`) preserving exports; verify provider unit tests, Radicale integration tests, and task-sync tests pass unchanged.

## 4. Remaining component splits

- [ ] 4.1 Split `QuickEntryField`, `EntryPanel`, `CalendarSidebar`, and `SourcesSettings` into sub-components along their existing sections; verify the browser suite passes unmodified. Deferred: each file's sections share its scoped field/chip/row styles, so a section split would duplicate 150–250 lines of CSS per component; do this after moving those shared rules to global utility classes, as a separate change.

## 5. Test pruning

- [x] 5.1 Produce the deletion list mapping each browser test to the requirement it keeps or the unit test that covers it (`pruning.md`); approved.
- [x] 5.2 Backfill unit tests for removed browser assertions of logic (`gesture-values.test.ts`, `editor-schedule.test.ts`, with the duration maths extracted into pure helpers).
- [x] 5.3 Delete the approved browser tests and re-measure: 156 → 93 tests, 60 s → 43 s; every requirement keeps its primary browser scenario.

## 6. Documentation and validation

- [x] 6.1 Update `docs/development.md` (testing strategy, projects, `just test-workflow`, pruning rule) and the justfile recipe comments.
- [x] 6.2 Run format, check, lint, unit/integration, both browser projects, the workflow tests, and OpenSpec validation; timings recorded below.

## Verification notes

- `just validate` end to end: **1 min 23 s** (475 unit/integration, lint, check, 14 workflow tests gated in, 93 browser tests in 42.5 s). Before this change the same gate took ~5 min, with browser tests alone at 3.9 min on one worker.
- Multi-platform image build: **14 s** uncached (was ~3 min); the amd64 image was booted under emulation and served `/api/calendars`.
- Full browser suite passed unmodified after every refactor step before pruning; a normalised DOM snapshot of the calendar page was identical across the `TimeGrid` extraction; a new style-parity browser test guards shared rules across the extracted components (it caught two rules lost during 2.3a).
- Sizes: `AppShell.svelte` 4,728 → 1,787; new modules all under 700 lines except `editor-state.svelte.ts` (1,075). Providers: `caldav.ts` 1,291 and `google.ts` 1,857 → 5 and 7 modules of 80–692 lines.
- Not done, recorded above: 2.4 size budget (`AppShell` under 1,000 and `editor-state` under 800) and 4.1 (shared scoped CSS makes section splits counter-productive without a global-stylesheet step first).
- OpenSpec validation passes with the usual long-requirement warnings.

## Workflow follow-up

- Archive through `just archive refactor-shell-and-speed-up-releases` after review; the proposal's What Changes bullets become the changelog notes.
