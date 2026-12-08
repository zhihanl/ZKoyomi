# Tasks

## 1. Shared presentation persistence

- [x] 1.1 Add typed, versioned presentation data for ordered groups, headingless ungrouped placement, exclusive calendar membership, display names, and semantic colour tokens; verify focused unit tests reject duplicate membership, invalid IDs/tokens, blank names, and unknown group targets.
- [x] 1.2 Implement serialized revision-checked atomic persistence in the existing data directory, preserving absent/disabled calendar metadata; verify repository tests cover first-run defaults, round trips, concurrent saves, malformed data, and write failures without overwriting committed state.
- [x] 1.3 Add the safe calendar-presentation read/mutation API using the existing settings-origin guard; verify API tests cover stale revisions, invalid mutations, rejected origins, and responses without credentials or provider writes.
- [x] 1.4 Document the presentation API in `docs/api.md` and the additional backed-up data file in `docs/self-hosting.md`; verify documented request/response shapes and persistence paths match the tested implementation.

## 2. Presentation reconciliation and themes

- [x] 2.1 Derive effective names and flattened sidebar order centrally from discovered calendars and shared presentation; verify focused tests cover new calendars, absent/disabled IDs, cross-connection membership, task-only projections, and eligible default-task fallback without losing an explicit default.
- [x] 2.2 Load and reconcile presentation on startup, committed mutations, and existing focus/poll refreshes; verify tests cover cross-client refresh, stale in-flight responses, conflicts, failed loads/saves, and preservation of local visibility.
- [x] 2.3 Define paired light/dark palette tokens and resolve selected semantic colours against the effective theme for all calendar consumers; verify tests cover explicit themes, System changes, inherited provider colours, and selected-token stability across themes.

## 3. Custom group sidebar

- [x] 3.1 Replace connection sections with headingless ungrouped rows, ordered custom groups, and the bottom Add group flow in Calendar and Tasks; verify browser tests cover empty initial organisation, group creation/validation, mixed connections, task filtering, and task-name navigation.
- [x] 3.2 Add independent accessible group disclosures with browser-local persisted collapse state; verify browser tests cover reload, shared state between modes, unchanged grid visibility, and collapsed keyboard focus behaviour.
- [x] 3.3 Implement insertion indicators, calendar moves across all valid targets, and group reordering using shared mutations; verify browser tests cover ungrouped return, empty/collapsed groups, task-only moves preserving unseen calendars, cancellation, and failed-save recovery.
- [x] 3.4 Add keyboard reordering, move announcements, stable focus, and touch-compatible dragging that preserves sidebar scrolling; verify keyboard commit/cancel and touch reorder cases without accidental navigation or visibility changes.
- [x] 3.5 Update sidebar organisation instructions in `docs/user-guide.md`; verify they describe headingless placement, shared groups, group renaming/deletion through the overflow menu, deletion moving calendars to ungrouped without deleting provider data, drag/keyboard ordering, and local collapse independently of visibility.
- [x] 3.6 Add the right-aligned group overflow button beside the eye and its right-opening Rename and Delete menu, reusing calendar menu/edit behaviour; verify API and browser tests cover Enter/blur rename save, Escape cancel, blank-name rejection, conflicts/failures, shared refresh, empty/collapsed groups, and renaming without changing identity, membership, order, visibility, or collapse.
- [x] 3.7 Implement atomic group deletion that appends all saved members to ungrouped in member order; verify repository/API and browser tests cover populated/empty/collapsed groups, deletion from Tasks preserving filtered/disabled/unavailable members, existing ungrouped and other-group order, preserved visibility/customisations, no provider writes, conflict/write-failure atomicity, cross-client refresh, obsolete collapse cleanup, and focus returning to Add group.
- [x] 3.8 Remove empty ungrouped spacing, drag handles, and disclosure chevrons; enable row-wide dragging outside action/edit controls, name-focused keyboard moves, and hold-to-drag touch gestures. Verify no layout shifts, accidental collapse/navigation, or blocked swipe scrolling, and isolate browser tests from saved sidebar customisations.

## 4. Eye visibility controls

- [x] 4.1 Replace calendar visibility checkboxes with right-aligned eye and overflow action positions; verify browser tests cover hover/focus/touch reachability, crossed-out hidden eyes, faded names/dots, unfaded controls, long names, and names that do not toggle visibility.
- [x] 4.2 Implement group bulk eyes as one browser-local visibility update, with disabled empty-group controls; verify tests cover mixed-to-hidden, hidden-to-all-visible, collapsed groups, non-task members from Tasks, storage failures, and moves that preserve member visibility.
- [x] 4.3 Preserve the existing visibility storage and task inclusion semantics; verify reload and disable/re-enable regressions plus Tasks navigation and list contents after individual and group visibility changes.
- [x] 4.4 Update visibility instructions in `docs/user-guide.md`; verify eye states, bulk semantics, and the distinction from app-wide source enablement match the tested behaviour.

## 5. Overflow menu and display customisation

- [x] 5.1 Add a top-layer menu anchored to the right of the rightmost overflow button with Rename, Change colour, and safe non-interactive connection attribution; verify browser tests measure right-side placement when space permits, sidebar unclipping, viewport fallback, and unchanged navigation/visibility.
- [x] 5.2 Implement display-name editing with Enter/blur save, Escape cancel, validation, and explicit save/conflict errors; verify browser tests cover read-only calendars, shared refresh, and consistent names in task titles and calendar selectors.
- [x] 5.3 Add the theme-matched named-swatch picker with inherited/current-state indication and immediate shared save; verify browser tests cover selected state, keyboard operation, save errors, real rendered colours in both themes, and grid/task/selector updates.
- [x] 5.4 Integrate popup focus restoration, nested Escape handling, touch access, and grid-shortcut suspension; verify browser tests cover Calendar, Tasks, and the narrow-screen drawer without accidental drawer dismissal, navigation, or entry creation.
- [x] 5.5 Document overflow actions, shared display-only names/colours, connection attribution, and theme behaviour in `docs/user-guide.md`; verify examples match the implemented controls and do not imply remote provider changes.
- [x] 5.6 Add Use provider colour to clear a shared colour override without clearing custom names; verify mutation parsing, empty-override cleanup, provider colour updates, selected state, keyboard activation, persistence, theme independence, Tasks presentation, and failed-save recovery.

## 6. Integration verification

- [x] 6.1 Format changed implementation files with `just format <paths>`, run `just check`, and run focused unit/integration selectors with `just test <selectors>`; verify all checks pass and any failures are resolved without weakening assertions.
- [x] 6.2 Run `just test-e2e` and review desktop/narrow layouts in both themes; verify the combined grouping, drag, visibility, menu, picker, Tasks, and existing editing/navigation flows pass.
- [x] 6.3 Run `openspec validate overhaul-calendar-sidebar --strict --no-interactive`; verify the completed implementation still matches every agreed requirement before requesting archive.
