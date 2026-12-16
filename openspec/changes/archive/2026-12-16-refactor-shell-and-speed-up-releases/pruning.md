# Browser test pruning proposal (task 5.1)

Rule from design.md: each `### Requirement` keeps at most one browser test
covering its primary scenario; every other browser test is deleted when a unit
test already covers the logic, otherwise its logic is extracted into a unit
test first. Per-mode loops keep one mode. Approved and applied; see the outcome line below.

Result as applied: **156 → 93** browser tests (49 whole-test or loop removals plus 9 loop narrowings). The seven small tests marked “merge” below were kept standalone instead of being folded into larger tests, and the two error-path tests that would need a Svelte Vitest environment to backfill (time-zone save failure, visibility/colour save failures) were kept.

## Keep (84)

### calendar.spec.ts (26)

| Test                                                                                             | Requirement kept                           |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| stops at midnight with hidden edge labels and hourly dividers                                    | calendar-time-axis                         |
| adds, reorders, collapses, removes, and restores secondary time zones                            | calendar-time-axis                         |
| collapses the desktop sidebar without changing calendar state                                    | Collapsible application sidebar            |
| opens the mobile sidebar as a dismissible drawer                                                 | Narrow-screen sidebar drawer               |
| renders the seeded calendar and switches between calendar views                                  | Week and day grid layout                   |
| three-day navigation advances by one date and Today preserves the view                           | Date navigation                            |
| keeps a creation gutter beside occupied items in **week** view (drop day, three-day)             | Drag to create                             |
| creates, edits, and deletes an entry through the calendar editor                                 | Entry panel                                |
| exposes Google event availability and visibility controls and saves them                         | Extended provider-backed entry details     |
| wraps a long location and links it to Google Maps                                                | Location opens in Google Maps              |
| responds to a Google invitation without editing the event                                        | Respond to Google invitations              |
| keeps the editor draft visible and closes it from an outside click                               | Draft remains visible while editing        |
| uses a viewport fallback when an anchored entry scrolls away                                     | Editor positioning and accessibility       |
| keeps the editor open and shows an API error when creation fails                                 | Optimistic edits with rollback             |
| keeps read-only item controls disabled and closes the editor on Escape                           | Read-only items                            |
| persists calendar visibility and zoom preferences                                                | Zoom the time grid / Calendar visibility   |
| fills the viewport and scrolls a long desktop sidebar on its own                                 | Calendar fills the viewport                |
| click and keyboard shortcuts open default-length drafts (+ merge: remembers the last draft type) | Creation without the sidebar Create button |
| short blocks append the start time in **12-hour** format (drop 24-hour)                          | Display-zone time ranges on timed entries  |
| timed entries spanning three dates live in the all-day row and drag by whole days                | All-day row                                |
| persists custom CalDAV weekdays, intervals and end conditions through the repeat popup           | Common recurrence editing                  |
| drag-creates, moves, and resizes a timed entry in **week** view (drop three-day)                 | Drag to move / Drag to resize              |
| creates a CalDAV repeating **event** and detaches a single edit (drop task)                      | Independent occurrence edits               |
| prompts for recurring grid moves and resizes even with Control, and cancel restores geometry     | Recurring item edits                       |
| right-aligns repeat indicators … in **light** theme (drop other themes)                          | Recurring entry indicators                 |
| shows a width-fitted Day view on narrow screens and restores the saved view when widened         | Narrow-screen day-only layout              |

### mini-calendar.spec.ts (3)

navigates independently and jumps to a date · moves an **event** to a sidebar date (drop task) · **rolls back failed** sidebar moves (drop read-only variant)

### mobile.spec.ts (10)

mobile layout keeps one toolbar row … · pinch resizes hour rows … · swipes between days … · locks page zoom outside the grid … · the dock switches views … · the add sheet creates an event … · the page never scrolls … · opens on the chosen task view at startup … · shows raw provider data … · completed and editing styles reach all-day chips and timed blocks alike

### reminders.spec.ts (5)

sets preset and custom reminders on a CalDAV event … · enforces the Google four-week limit and applies default reminders to drafts · chooses push calendars per device … · reports and retries failed calendar notification updates … · enables, refreshes, and disables reminder notifications (+ merge: explains blocked permission)

### search.spec.ts (4)

opens from the toolbar or the slash shortcut … (+ merge: keyboard-selected rows) · completes and reopens a task from the results … · navigates to a dated result in another year … (+ merge: undated task in Inbox) · reports partial provider failures, truncation, and errors

### settings.spec.ts (10)

shows one-way task sync cards … · uses non-default snapping … · settings persists General preferences … · settings remains usable on mobile … · changes display zone across DST … · manages multiple connections … · selects and re-enables connection calendars … · Google sign-in reports setup failures … · Google return preserves existing connections: **one notice** (drop the loop) · settings uses the available window and lists rebindable keyboard shortcuts

### sidebar.spec.ts (7)

creates, renames, collapses and deletes shared groups … · group eyes bulk-toggle … · right-opening calendar menus rename … · offers all palette swatches … · pointer moves calendars across connections … · save failures and conflicts retain committed groups … · touch-accessible menus fit the narrow drawer …

### tasks.spec.ts (17)

switches between the grid and addressable task views (+ merge: unknown routes, drawer closes) · shows the overdue count … · shows both local dates for overnight tasks … · shows Today sections, badges, and completes and reopens tasks · completes one recurring occurrence … · uses a date-based repeat menu … at **one width** · groups a calendar list and pages older completed history · quick-adds tasks in each view and recovers from a failure · edits a task from a list and moves it between dated and undated · reflects grid changes in task views and retries a failed load · prompts for recurring editor scope … · deletes **one scope** from the recurring editor (drop loop) · requires explicit confirmation before an incompatible repeat change · shows repeat context in overdue, completed, read-only and older history rows · quick-add parses natural language with highlighted tokens and chips · quick-add field buttons set fields and win over typed text · quick-add suggests calendars and types for # and ! and explains its symbols

### theme.spec.ts (2)

applies and persists each explicit Catppuccin theme (+ merge: follows the system color scheme) · keeps browser chrome and the Home Screen manifest in step with the theme

## Delete (72) — with the covering test

| Browser test                                                                                | Covered by                                                                                                             |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| shows live clocks for all configured zones                                                  | `time.test.ts` clock formatting; axis header kept above                                                                |
| uses uppercase AM and PM without locale-specific punctuation                                | `time.test.ts` `formatClockTime`                                                                                       |
| reports a time-zone save failure without changing the collapse option                       | `time-axis-preferences.test.ts` validation; `preference-state` error path (backfill, see below)                        |
| scrolls long calendar lists within the mobile drawer                                        | mobile "page never scrolls"                                                                                            |
| three-day view preserves multi-day all-day bars and overflow                                | `grid/all-day.test.ts` layout; "timed entries spanning three dates"                                                    |
| keeps long Google and CalDAV calendar names from shrinking color markers                    | cosmetic; no requirement scenario                                                                                      |
| uses a centered fallback for off-screen keyboard drafts                                     | "viewport fallback" (same requirement)                                                                                 |
| rejects a draft type when no writable destination calendar supports it                      | editor validation surfaced by "shows an API error"; `validation.test.ts` server-side                                   |
| saves entries scheduled more than a day in the past                                         | integration `caldav.test.ts` "returns newly created events scheduled more than a day in the past"                      |
| remembers the last draft type for new drafts                                                | merged into "click and keyboard shortcuts open default-length drafts"                                                  |
| completes and deletes a task through the calendar                                           | tasks "completes and reopens"; calendar "creates, edits, and deletes"                                                  |
| dragging a later all-day occurrence … converts all occurrences                              | `ical.test.ts` / `google.test.ts` "converts an all-day series to timed events from a later occurrence"                 |
| short blocks … 24-hour format                                                               | loop reduction; `time.test.ts` 24-hour formatting                                                                      |
| preserves a dragged event's/task's time when adding a description                           | integration "conditionally edits a CalDAV object without dropping DESCRIPTION"; `ical.test.ts`                         |
| drag-creates … in three-day view                                                            | loop reduction                                                                                                         |
| creates a CalDAV repeating task and detaches                                                | loop reduction; `caldav.test.ts` detachment covers both kinds                                                          |
| right-aligns repeat indicators … other themes                                               | loop reduction                                                                                                         |
| centres the Today label within its toolbar button                                           | cosmetic                                                                                                               |
| moves a task to a sidebar date                                                              | loop reduction                                                                                                         |
| cancels a recurring sidebar move without a provider write                                   | "prompts for recurring grid moves … cancel restores geometry"                                                          |
| rejects read-only sidebar moves                                                             | `pointer.test.ts` non-editable targets                                                                                 |
| keeps the narrow drawer open while dragging from the grid                                   | minor; drawer behaviour kept in "opens the mobile sidebar"                                                             |
| preserves local start and elapsed duration across a daylight-saving change                  | **backfill**: `gesture-values.test.ts` `sidebarMoveValues` across DST                                                  |
| pinch cancels long-press editing and rebaselines fingers                                    | `zoom.test.ts` rebaselining; "pinch resizes hour rows"                                                                 |
| native touch input scrolls and switches an active long press to pinch                       | Chromium-only duplicate of the two pinch tests                                                                         |
| the last task remains reachable above the raised dock                                       | "the dock … keeps the last hour reachable"                                                                             |
| counts task reminders back from the start                                                   | `reminders.test.ts`                                                                                                    |
| all-day tasks describe the all-day reminder time and disable reminders without a date       | `reminders.test.ts` all-day labels; "enforces the Google four-week limit …"                                            |
| General settings persist default reminders and the all-day reminder time                    | `preferences.test.ts`; "settings persists General preferences"                                                         |
| explains blocked notification permission                                                    | merged into "enables, refreshes, and disables"                                                                         |
| opens the date carried by a notification and cleans the address                             | "opens on the chosen task view at startup while deep links keep the calendar"                                          |
| ignores the shortcut while typing and in task views                                         | `shortcuts.test.ts` `actionForEvent`                                                                                   |
| navigates to a recurring result and keyboard-selected rows                                  | merged into "opens from the toolbar …"                                                                                 |
| navigates to an undated task in Inbox                                                       | merged into "navigates to a dated result …"                                                                            |
| reports a pending connection-save failure even after settings closes                        | `source-settings-api.test.ts`; "manages multiple connections …"                                                        |
| opening settings cancels an active gesture and an unsaved entry draft                       | `pointer.test.ts` escape transition                                                                                    |
| renames a Google connection inline on a narrow screen                                       | "manages multiple connections, preserves credentials on rename"                                                        |
| waits for a blur rename before reloading sources                                            | same                                                                                                                   |
| Google return preserves existing connections: other notices                                 | loop reduction                                                                                                         |
| keyboard shortcuts open quick add and switch views                                          | "click and keyboard shortcuts open default-length drafts"; `shortcuts.test.ts`                                         |
| restores provider colour, preserves custom names, retains overrides if resetting fails      | `presentation.test.ts`; "right-opening calendar menus …"                                                               |
| empty ungrouped placement adds no gap and row drags preserve group collapse                 | `presentation.test.ts` ordering                                                                                        |
| leaves no gap between groups and shows a drag copy with an insertion line                   | cosmetic; ordering covered above                                                                                       |
| row actions cannot start drags and Tasks drags reorder task lists                           | "group eyes bulk-toggle … Tasks lists task calendars flat"                                                             |
| reconciles another browser without sharing local visibility or collapsed state              | `presentation-repository.test.ts`; "save failures and conflicts …"                                                     |
| a stale focus refresh cannot undo a newer saved group name                                  | `presentation.test.ts` revision handling                                                                               |
| visibility storage failures and colour save failures preserve the last committed appearance | `calendar-state` visibility error path (backfill, see below)                                                           |
| keeps controls visible without hover and moves calendars by holding a row                   | "touch-accessible menus fit the narrow drawer …"                                                                       |
| ordinary swipes on rows scroll without reordering or collapsing groups                      | `pointer.test.ts` threshold                                                                                            |
| loads task routes directly and handles unknown routes                                       | merged into "switches between the grid and addressable task views"                                                     |
| updates the installed Home Screen badge only after permission is granted                    | `reminder-settings` is a thin wrapper over `navigator.setAppBadge`; no requirement scenario beyond "Task count badges" |
| applies and restores the selected time format for task ranges                               | "settings persists General preferences"; `time.test.ts`                                                                |
| uses Catppuccin surfaces and overdue highlights on a dark operating system                  | theme.spec "applies and persists each explicit Catppuccin theme"                                                       |
| combines editor completion and other edits into one independent save                        | "prompts for recurring editor scope and keeps completion occurrence-only"                                              |
| uses a date-based repeat menu … second width                                                | loop reduction                                                                                                         |
| preserves imported recurrence the custom popup cannot represent                             | `recurrence.test.ts` custom rules                                                                                      |
| quick-add applies the default task reminder only to dated tasks                             | `preferences.test.ts` `defaultReminders`                                                                               |
| keeps the duration when the start changes and aligns the title with the fields              | **backfill**: editor duration maths into a pure helper + unit test                                                     |
| keeps the completion checkbox on the title line when rows wrap                              | cosmetic                                                                                                               |
| uses and falls back from the default task list setting                                      | `preferences.test.ts` `resolveDefaultTaskCalendar`                                                                     |
| shows an empty state without task-capable calendars                                         | scenario of Task view navigation; low risk                                                                             |
| closes the narrow-screen drawer after choosing a task view                                  | merged into "switches between the grid …"                                                                              |
| deletes other scopes from the recurring editor                                              | loop reduction; `ical.test.ts` series/future deletion                                                                  |
| saves all occurrences, reconciles failed refreshes …                                        | "prompts for recurring editor scope …"                                                                                 |
| quick-add overrides the view defaults from the text                                         | `quick-entry.test.ts` precedence                                                                                       |
| uses the app icon in the sidebar, browser tab, and iOS home screen metadata                 | "keeps browser chrome and the Home Screen manifest …"                                                                  |
| shows the app and follows the system color scheme                                           | merged into "applies and persists each explicit Catppuccin theme"                                                      |

## Backfill before deleting (task 5.2)

- `tests/unit/calendar/interaction/gesture-values.test.ts`: `sidebarMoveValues` keeps local start and elapsed duration across a DST change (replaces the mini-calendar DST test).
- Extract the editor's duration-preserving start change into a pure helper and unit-test it (replaces "keeps the duration when the start changes").
- `preference-state` and `calendar-state` error paths: either a Vitest Svelte environment for `.svelte.ts` modules, or extract the pure validation/storage steps; otherwise keep the two browser tests marked above.

## Outcome

Backfilled before deleting: `tests/unit/calendar/interaction/gesture-values.test.ts` (sidebar moves across DST, all-day spans, read-only and resize refusal) and `tests/unit/calendar/editor-schedule.test.ts` (`scheduleDuration`/`endForStart`, extracted from the editor). Browser suite: 93 tests in ~43 s (from 156 in ~60 s after parallelisation, 3.9 min before).

## Expected effect (at proposal time)

Mocked project: 114 → ~62 tests; Radicale project: 42 → ~22. With the
current parallel runner the suite should drop from ~60 s to ~30–35 s; the
bigger win is review time, since each kept test is the canonical check for its
requirement.
