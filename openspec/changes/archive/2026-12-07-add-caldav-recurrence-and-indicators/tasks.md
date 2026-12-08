# Tasks

Use the repository Just recipes for formatting and application checks/tests. Mark each checkbox complete only after its stated verification passes.

## 1. Recurrence read context and safe write contracts

- [x] 1.1 Preserve series recurrence context on CalDAV moved/completed overrides and RDATE-only entries; verify focused cases in `tests/unit/server/ical.test.ts` using `just test tests/unit/server/ical.test.ts`.
- [x] 1.2 Add typed optional destructive-recurrence confirmation support and recurrence validation, retaining existing field aliases; verify valid rules, malformed rules, occurrence-scoped rule rejection, unscheduled/due-only task guards, and unconfirmed destructive edits with focused server validation tests via `just test <selectors>`.
- [x] 1.3 Implement common RRULE creation and replacement for VEVENT/VTODO in the existing iCalendar writer; verify exact occurrence dates/counts after create/read and repeat replacement for timed and date-only entries using `just test tests/unit/server/ical.test.ts`.
- [x] 1.4 Implement compatibility assessment, preservation of unchanged custom recurrence, and confirmed removal of only incompatible exceptions/exclusions/history; verify cancellation/unconfirmed writes leave data intact and removal retains the selected single entry with focused iCalendar tests.
- [x] 1.5 Preserve recurrence anchors, local times, and task timing shapes on unrelated edits and explicit series moves; verify an edit from a later occurrence does not re-anchor the master, exception IDs remain correct, and DST/date-only/start-duration cases pass focused iCalendar tests.
- [x] 1.6 Implement typed optional deletion scopes and iCalendar single/series/future deletion with an original-recurrence-position cutoff; verify moved exceptions, RRULE/RDATE/EXDATE, first-occurrence deletion, and retained completed history with focused validation/iCalendar tests.
- [x] 1.7 Document recurrence fields, omission/clear semantics, deletion scopes and backward-compatible defaults, write rejection, and confirmation/ETag behavior in `docs/api.md`; verify examples match the validated request contract and format the changed documentation with `just format docs/api.md`.

## 2. CalDAV and Google provider integration

- [x] 2.1 Enable CalDAV recurrence read-write capability with validated create/patch serialization and existing ETag/read-only enforcement; verify provider capability and rejection tests using `just test tests/integration/providers/caldav.test.ts`.
- [x] 2.2 Add Radicale round-trip cases for recurring events and tasks, timed and date-only scheduling, replacement/removal, custom-data preservation, and occurrence-only completion; verify exact returned occurrence shapes/counts after refetch via `just test tests/integration/providers/caldav.test.ts`.
- [x] 2.3 Cover destructive confirmation and stale ETag conflicts against Radicale; verify unconfirmed or stale requests preserve remote exceptions and completion history using the focused provider integration suite.
- [x] 2.4 Thread deletion scope through the items API and calendar service into CalDAV single/series/future operations; verify exact remaining occurrences and retained historical overrides after refetch via `just test tests/integration/providers/caldav.test.ts`.
- [x] 2.5 Implement Google event single/series/future deletion, including bounded master recurrence and reconciliation of future detached exceptions; verify date-only/timed cutoffs, preservation of earlier moved instances, ETag errors, and explicit partial-failure/retry behavior using `just test tests/unit/server/providers/google.test.ts`.
- [x] 2.6 Resolve and retain Google master recurrence context for expanded instances and moved exceptions, preserving the complete RRULE/RDATE/EXDATE set on unrelated edits; verify common/custom summaries and unchanged recurrence payloads using `just test tests/unit/server/providers/google.test.ts`, and verify an instance editor save does not clear the series repeat via `just test-e2e`.
- [x] 2.7 Apply Google series moves/resizes relative to the selected occurrence rather than replacing the master with that occurrence's date; verify later-occurrence and moved-exception edits, all-day dates, timed DST behavior, duration changes, and no re-anchoring on unrelated saves using `just test tests/unit/server/providers/google.test.ts`.
- [x] 2.8 Retain and validate loaded Google instance/master version context and use the ETag of the actual mutation target; never substitute a freshly fetched ETag to bypass a stale-edit conflict. Verify occurrence and series edits/deletions, a master changing after load, 412 conflict reporting, and renewed destructive confirmation using `just test tests/unit/server/providers/google.test.ts`.

## 3. Editor recurrence creation and synchronization

- [x] 3.1 Forward selected recurrence on editor creation and send only changed recurrence/schedule/status values on edits; verify CalDAV repeat creation and unrelated custom-series saves in `tests/e2e/calendar.spec.ts` and `tests/e2e/tasks.spec.ts` via `just test-e2e`.
- [x] 3.2 Add readable recurrence summaries for common/custom/read-only entries and exceptions and require an explicit task start schedule for recurrence; verify editor accessibility and request payloads in the existing browser tests.
- [x] 3.3 Add affected-data confirmation for incompatible rule replacements/removal, optional API consent, and renewed consent after conflicts; verify confirm/cancel/error behavior, retained draft values, and no destructive request on decline via `just test-e2e`.
- [x] 3.4 Add an accessible This occurrence/All occurrences/Cancel scope dialog for recurring moves, resizes, and changed editor saves, replacing modifier-based commits; verify chosen request scopes, no write before choice, cancel rollback/draft retention, keyboard focus, and Ctrl/Cmd not bypassing the prompt via `just test-e2e`.
- [x] 3.5 Keep grid/list/editor completion checkboxes prompt-free and occurrence-scoped, and restrict rule-change saves to All occurrences with an explanation; verify future tasks stay open and an unavailable occurrence-only rule edit cannot be submitted in focused browser/provider cases.
- [x] 3.6 Add This occurrence/All occurrences/This and future occurrences/Cancel deletion selection for recurring events/tasks from the shared editor and keyboard actions; verify history-loss disclosure for all-occurrence deletion, history preservation for future deletion, cancel behavior, and no controls for read-only entries via `just test-e2e`.
- [x] 3.7 Refresh grid/task series snapshots and reconcile loaded completed history after recurrence mutations and scoped deletions; surface refresh failures with retry, and verify stale occurrence removal, retained older/completed history, sidebar counts, cross-view navigation, and rollback using focused store tests and `just test-e2e`.
- [x] 3.8 Update editor and recurrence instructions in `docs/user-guide.md`, including Google and CalDAV repeat choices, custom preservation, edit/delete scope prompts, prompt-free completion, and destructive history confirmation; verify the text matches tested UI and format with `just format docs/user-guide.md`.

## 4. Consistent visual indicators

- [x] 4.1 Reuse the existing task repeat treatment in timed blocks, all-day bars, overflow entries, and editor identification; verify recurring versus non-recurring rendering, accessible names, completed/read-only entries, and preserved hit targets in existing browser tests via `just test-e2e`.
- [x] 4.2 Cover task indicators in Today/Tomorrow/calendar, Overdue, Completed, and older loaded history; verify retained recurrence context and consistent symbols without duplicate rows via `just test-e2e`.
- [x] 4.3 Verify short blocks, crowded lanes, long titles, narrow screens, and both themes keep indicators visible without changing grid geometry or covering controls; add focused browser cases and validate with `just test-e2e`.
- [x] 4.4 Document the recurring symbol across the grid, task views, and editor in `docs/user-guide.md`; verify it matches the implemented accessible wording and format changed files with `just format <paths>`.

## 5. Integrated verification

- [x] 5.1 Run `just check` and focused unit/integration selectors spanning recurrence parsing/writing, validation, providers, and stores; verify all introduced types and recurrence contracts pass.
- [x] 5.2 Run `just validate` and verify non-recurring behavior, Google recurrence preservation, explicit grid/editor scope selection, history-preserving future deletion, occurrence-only completion, and task grouping.
- [x] 5.3 Validate the completed change with `openspec validate add-caldav-recurrence-and-indicators --strict --no-interactive`; verify every implemented scenario has corresponding evidence and every tracked task has been completed and verified.

## 6. Independent occurrence edits

- [x] 6.1 Detach explicit occurrence edits into independent CalDAV resources and Google events, exclude the original position, preserve properties/schedule/completion, enforce loaded versions, and report partial failures with cleanup; verify focused iCalendar/provider tests and Radicale round trips via `just test <selectors>`.
- [x] 6.2 Explain detachment in the scope prompt and documentation, replace returned identities in both views, and keep status-only completion/reopen linked; verify second edits without prompts, series isolation, indicators, and linked completion via `just test-e2e`.
- [x] 6.3 Run `just check`, `just lint`, and strict OpenSpec validation after detachment verification.

## 7. All-day series timing conversion

- [x] 7.1 Convert all-day series to timed entries when All occurrences is chosen, preserving the selected occurrence's relative position, local timezone/DST, recurrence dates, exceptions, and task completion history; verify exact iCalendar and Google payloads and a real CalDAV grid drag via `just test <selectors>` and `just test-e2e`.

## 8. Independent task completion (supersedes linked completion in 6.2)

- [x] 8.1 Detach occurrence-scoped completion into an independent completed task, preserving schedule and completion timestamp; verify conditional writes, destination-calendar cleanup, future occurrence isolation, series deletion survival, and independent reopening via focused CalDAV unit/integration tests.
- [x] 8.2 Combine editor completion and other edits into one prompt-free occurrence save without recurrence, explain independent completion, and reconcile identities/indicators/grouping in grid and task views; verify mixed title/schedule/calendar saves, completion-only saves, and reopening via `just test-e2e`.
- [x] 8.3 Update API/user guidance and recurrence specifications, preserve imported linked history support, and pass `just check`, `just lint`, and strict OpenSpec validation.

## 9. Date-based repeat menu and custom editor

- [x] 9.1 Extend validated recurrence fields and shared CalDAV/Google serialization for weekday/ordinal-month patterns and count/inclusive-date endings; verify exact expanded dates and DST-aware UNTIL values via focused writer, validation and provider tests.
- [x] 9.2 Replace Repeat with an accessible date-based menu and compact centered Custom popup, preserving unsupported imported patterns and completion detachment; verify desktop/mobile layout, focus, cancel, validation, draft-only Done and real CalDAV persistence via `just test-e2e`.
- [x] 9.3 Update user/API guidance and specs; pass `just check`, focused tests, `just lint`, and strict OpenSpec validation.

## 10. Compact repeat controls

- [x] 10.1 Reduce repeat menu and Custom popup dimensions, unify padding and match editor typography, controls and surfaces; verify desktop/mobile geometry, padding, control-style parity and unchanged recurrence interactions via `just test-e2e`.
- [x] 10.2 Update design/specification guidance and pass `just check`, `just lint` and strict OpenSpec validation.

## 11. Compact Settings controls

- [x] 11.1 Match Settings General and Sources to the compact editor treatment, preserving modal behavior and source operations; verify desktop/mobile geometry, padding, controls and scrolling via `just test-e2e`.
- [x] 11.2 Update design guidance and pass `just check`, `just lint` and strict OpenSpec validation.

## 12. Varela Round typography

- [x] 12.1 Bundle licensed Varela Round locally, apply it app-wide and verify actual font loading and existing compact layouts via `just test-e2e`.
- [x] 12.2 Update design guidance and pass `just check`, `just lint`, production build and strict OpenSpec validation.
