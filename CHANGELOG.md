# Changelog

## [Unreleased]

## [0.11.1] - 2026-12-16

<!-- openspec-archive: 2026-12-16-fix-all-day-end-dates -->

### fix-all-day-end-dates

- The editor's **Ends** field for all-day entries shows and accepts the last day the entry covers, so 14th → 14th is a one-day entry and 14th → 15th covers two days, matching how timed entries and multi-day timed bars read; the "(exclusive)" label is dropped.
- New all-day drafts (double-click on the all-day row, the All day toggle, pointer drags, the default after clearing a task's start) open with Ends equal to Starts for a single day, and the duration kept across Starts edits counts covered days inclusively.
- Switching a timed entry to all-day sets Ends to the last date the timed entry touched, where an end exactly at midnight does not count as touching that day — the same rule the all-day row already uses for multi-day timed bars.
- An all-day Ends earlier than Starts is reported in the editor as "End date must be on or after start date." instead of being treated as an empty duration.

[Archived proposal](openspec/changes/archive/2026-12-16-fix-all-day-end-dates/proposal.md)

## [0.11.0] - 2026-12-16

<!-- openspec-archive: 2026-12-16-refactor-shell-and-speed-up-releases -->

### refactor-shell-and-speed-up-releases

- Split `AppShell.svelte` into focused components (time grid, all-day row, day headings) and rune-based state modules (entry editor, grid gestures, preferences, reminder settings, item loading), with no file over 800 lines and no change to behaviour, markup, or styling.
- Split the Google and CalDAV provider adapters into read, write, sync, and shared modules behind one `CalendarProvider` interface so the calendar service stops branching on the provider name.
- Break `QuickEntryField`, `EntryPanel`, `CalendarSidebar`, and `SourcesSettings` into sub-components along their existing visual sections.
- Run browser tests as two Playwright projects — mocked specs in parallel and Radicale-backed specs serially — and order validation so cheap checks fail first.
- Build the production image once on the native platform and copy it into both architecture images; reinstall dependencies only when the lockfile changed.
- Run the release-workflow tests only when `scripts/`, the `justfile`, or the Compose files changed since the last release tag, and move them out of the default unit run.
- Keep at most one browser test per capability requirement, backfill unit tests where a browser test was the only coverage of real logic, and delete the rest; propose the deletion list for approval before applying it.

[Archived proposal](openspec/changes/archive/2026-12-16-refactor-shell-and-speed-up-releases/proposal.md)

## [0.10.1] - 2026-12-16

<!-- openspec-archive: 2026-12-15-fix-caldav-tasks-and-mobile-navigation -->

### fix-caldav-tasks-and-mobile-navigation

- Load CalDAV tasks for the calendar grid without a server-side time range and expand recurring occurrences locally, so recurring tasks appear on the grid for every CalDAV server; share one cached task download between the grid and task views.
- Add a Startup screen preference in Settings > General so the app can open on the calendar or on the Inbox, Today, or Tomorrow task view.
- Stop iOS from magnifying the page when quick add or another field is focused and block page pinch and double-tap zoom everywhere, keeping two-finger pinch for the time grid only.
- Let touchscreen users swipe the time grid left or right to move to the previous or next range, and step the three-day view by one day instead of three.
- Add a Show raw entry data debugging preference that reveals a Raw data section in the entry editor with the provider's stored iCalendar (CalDAV) or event JSON (Google), served by a new `GET /api/items/:id/source` endpoint.

[Archived proposal](openspec/changes/archive/2026-12-15-fix-caldav-tasks-and-mobile-navigation/proposal.md)

## [0.10.0] - 2026-12-10

<!-- openspec-archive: 2026-12-09-mute-calendar-notifications -->

### mute-calendar-notifications

- Add a Choose calendars dropdown to Settings > Reminders with push notifications checked on by default for each calendar, scoped to this device.
- Persist muted calendar choices in browser preferences and device registrations so filtering works while the app is closed and survives restarts.
- Keep other calendars, devices, stored reminders, calendar visibility, and test notifications unchanged; surface synchronization failures with a retry action.

[Archived proposal](openspec/changes/archive/2026-12-09-mute-calendar-notifications/proposal.md)

## [0.9.3] - 2026-12-10

<!-- openspec-archive: 2026-12-09-compact-mobile-calendar-controls -->

### compact-mobile-calendar-controls

- Use one mobile calendar toolbar row with the sidebar toggle, date navigation, Search, and Settings; keep the full date available to assistive technology without displaying it in the toolbar.
- Raise the Calendar/Tasks pill and Add button to 32px above the browser-reported bottom safe area, updating scroll clearance and hide animation together.
- Keep task-view titles and desktop date headings visible.

[Archived proposal](openspec/changes/archive/2026-12-09-compact-mobile-calendar-controls/proposal.md)

## [0.9.2] - 2026-12-10

<!-- openspec-archive: 2026-12-09-restore-ios-viewport -->

### restore-ios-viewport

- Restore Safari's system-managed safe areas and the default Home Screen status bar to avoid the iOS viewport gap.
- Keep the readable two-row mobile toolbar, calendar pinch zoom, live document theme colour, and standalone installation.

[Archived proposal](openspec/changes/archive/2026-12-09-restore-ios-viewport/proposal.md)

## [0.9.1] - 2026-12-10

<!-- openspec-archive: 2026-12-09-fix-touch-calendar-zoom -->

### fix-touch-calendar-zoom

- Support two-finger touchscreen pinch to resize calendar hour rows around the moving finger midpoint.
- Preserve single-finger scrolling and desktop zoom, cancel conflicting long-press edits, and remember the bounded zoom level.
- Keep the Safari and Home Screen app surface filled to the viewport edges, with safe-area spacing and an uncluttered mobile toolbar.

[Archived proposal](openspec/changes/archive/2026-12-09-fix-touch-calendar-zoom/proposal.md)

## [0.9.0] - 2026-12-10

<!-- openspec-archive: 2026-12-09-add-keyboard-shortcut-settings -->

### add-keyboard-shortcut-settings

- Settings gains a **Shortcuts** section that lists every application shortcut with its current key, grouped by purpose, alongside the fixed keys (Escape, Delete, Enter, and arrow keys inside menus) that cannot change.
- Each shortcut can be rebound by pressing a new key or key combination, cleared, or reset to its default; conflicts with another shortcut or a reserved key are refused with an explanation. Bindings are saved in this browser and apply immediately.
- New shortcuts: **Q** opens quick add (the add sheet from the calendar, the quick-add field in a task view), **D** and **3** switch to the Day and 3-day views, and **S** toggles the sidebar.
- All shortcut handling goes through one binding table, so documentation, the Shortcuts page, and behaviour cannot drift.
- The Settings dialog grows to use the available window (up to 880×720px) so longer sections such as Shortcuts, Sources, and Sync are easier to work with.
- `docs/user-guide.md` documents the Shortcuts section and the full default table.

[Archived proposal](openspec/changes/archive/2026-12-09-add-keyboard-shortcut-settings/proposal.md)

<!-- openspec-archive: 2026-12-09-improve-mobile-layout-and-quick-entry -->

### improve-mobile-layout-and-quick-entry

- On narrow screens the calendar shows Day view only, fitted to the device width with no horizontal scrolling; the view dropdown and the W/3-day shortcuts are unavailable there, and the saved default view is overridden automatically while the screen is narrow and restored when it widens.
- A floating pill at the bottom of narrow screens holds the Calendar/Tasks switch and a separate **+** button; both sit above the home indicator, hide while the user scrolls down through entries or tasks and return on scroll up, and step aside for the entry sheet and drawer. The sidebar's own switch is hidden at that width.
- Quick add understands natural language. Typing `Dentist tomorrow 3pm for 45 min #Personal every year !event remind 1 hour before` creates an event in the Personal calendar, repeating yearly, with a reminder. The recognised words are highlighted in the field itself, colour-coded by what they set, and a preview under the input shows the resulting title and one chip per field. A row of small field buttons (date, time, calendar, kind, repeat, reminder) sets the same fields directly through pickers, so nothing depends on phrasing; a button-set value wins over typed text for that field. A compact legend explains each symbol, and typing `#` or `!` offers calendar and task/event suggestions inline. The same control powers the existing task-view inputs on every screen size and the mobile **+** sheet, which also offers quick add from the calendar.
- The narrow toolbar is simplified: the view dropdown is gone, controls meet a 40px touch height, and the title keeps its full text.
- Touch scrolling is hard-capped everywhere: the page itself no longer bounces or scrolls, and the sidebar drawer, task lists, all-day overflow row, entry sheet, Settings, dialogs, and menus stop at their ends exactly as the time grid already does, so a drag never overshoots or reaches the page behind it.
- Home Screen installs get safe-area padding, a status bar that follows the active theme, and manifest colours and maskable icons.
- `docs/user-guide.md` documents the mobile layout and the quick-add grammar.

[Archived proposal](openspec/changes/archive/2026-12-09-improve-mobile-layout-and-quick-entry/proposal.md)

## [0.8.0] - 2026-12-09

<!-- openspec-archive: 2026-12-09-fix-ios-push-vapid-subject -->

### fix-ios-push-vapid-subject

- Reminder notifications identify the server to push services with the configured `VAPID_SUBJECT` or, when it is not set, the app's HTTPS `ORIGIN`, so iOS and iPadOS devices receive reminders and test notifications without extra configuration; the placeholder is used only when neither is available, and the server warns that Apple devices will reject it.
- An existing `data/push-keys.json` keeps its keys and registered devices but no longer pins the placeholder subject: the subject is resolved from the configuration on every send.
- Push delivery failures are logged, and a failed test notification is reported, with the push service's stated reason (for example `403 BadJwtToken`) in addition to the status code, without exposing registration secrets.
- `docs/self-hosting.md` describes the subject default and when `VAPID_SUBJECT` is still worth setting.

[Archived proposal](openspec/changes/archive/2026-12-09-fix-ios-push-vapid-subject/proposal.md)

<!-- openspec-archive: 2026-12-09-fix-editor-task-list-and-sync -->

### fix-editor-task-list-and-sync

- The editor's Location field grows to show its whole text and offers an "Open in Google Maps" link beside it that opens the address in a new tab; on read-only entries the location text itself is the link.
- Google events the user is invited to show a "Going?" row with Yes, No, and Maybe; choosing one records the response on Google (for one occurrence or the whole series of a recurring invitation) without requiring edit rights to the event.

- The entry editor's title field is indented so its text starts on the same left edge as the Starts, Ends, and detail inputs instead of under the field icons.
- Changing an entry's start date or time moves its end by the same amount, so the entry keeps its duration; an end edit still only changes the end.
- The task editor no longer has a "No date" checkbox. Starts and Ends are always shown for tasks; clearing the Starts field makes the task undated (Ends empties and reminders and repeat become unavailable as before), and entering a start on an undated task fills Ends with the default duration. Events still require a start.
- Task-list rows centre the completion checkbox and calendar dot on the title's first line of text, on every platform and when a long title or date wraps.
- The task sidebar is its own flat list: Inbox, Today, Tomorrow, then every enabled task-capable calendar as a single list with no group headers, no collapse controls, and no "+ Add group". Calendars keep their colour, name, visibility and overflow actions, and can be dragged into a task-sidebar order that is saved and shared between browsers but separate from the calendar sidebar's groups.
- The calendar toolbar's view dropdown always shows its full label and stays in place when focused or opened, including on Windows browsers; its width is sized to its longest option so it no longer changes width when the view changes.
- Task sync ignores CANCELLED tasks and occurrences before examining their schedule, so a deleted or cancelled task that is invisible in ZKoyomi is never reported as unsupported, and each unsynced task is reported with its status, start, due and duration values, recurrence occurrence where relevant, and resource URL in the connection card and the server log, so it can be located.

[Archived proposal](openspec/changes/archive/2026-12-09-fix-editor-task-list-and-sync/proposal.md)

## [0.7.1] - 2026-12-09

<!-- openspec-archive: 2026-12-09-add-server-logging-and-grid-fixes -->

### add-server-logging-and-grid-fixes

- The server logs every operation with structured, leveled lines: each line carries an ISO timestamp, a level (DEBUG, INFO, WARN, ERROR), a subsystem scope, a message, and `key=value` details such as source and calendar identifiers, item counts, HTTP statuses, and durations. Covered operations include every API request and its response status, calendar discovery, item/task/search loads, provider cache hits and misses, CalDAV connections and fetches, Google calendar listings, event fetches (incremental or full, pages, sync-token fallbacks), mirrored task-event listings and writes, Google authorization and token refreshes, connection add/update/remove/rename and calendar selection, task-sync runs and what they reconciled, and reminder scans, deliveries, and device registrations.
- Unexpected errors behind a generic 502 are now logged with their real message, status or code, and stack trace, so a provider failure can be diagnosed from the container log instead of only the user-facing message.
- `LOG_LEVEL` controls verbosity across the whole server (`debug` by default, or `info`, `warn`, `error`); it previously only affected CalDAV discovery messages. Log lines never include credentials or tokens: CalDAV failures are reduced to a sanitized reason, OAuth callback parameters are masked, and connections appear by their IDs.
- Google Calendar ranges containing a recurring instance whose master series no longer exists (for example after a historical "this and following" split) now load; the orphaned instance is shown standalone instead of the whole range failing with "Provider request failed".
- The calendar toolbar's view dropdown (Day, 3 days, Week) is sized by its current label's rendered width with a consistent chevron, so the label is never clipped regardless of browser font metrics or native select styling.
- The time grid scrolls without a visible scrollbar, so its day columns stay exactly aligned with the fixed day headings and all-day row on browsers that draw classic, space-taking scrollbars.

[Archived proposal](openspec/changes/archive/2026-12-09-add-server-logging-and-grid-fixes/proposal.md)

## [0.7.0] - 2026-12-09

<!-- openspec-archive: 2026-12-09-refine-calendar-layout -->

### refine-calendar-layout

- The toolbar, day headings, and all-day row stay fixed and the time grid fills the remaining viewport height with its own scrollbar, leaving no blank space under the grid and never spilling past the bottom of the window.
- The sidebar scrolls independently of the toolbar and calendar when its content is taller than the viewport, on desktop as well as in the narrow-screen drawer.
- Vertical spacing between calendar groups and rows in the sidebar is removed entirely, and dragging works like the time-zone headers: a copy of the dragged row follows the pointer, a thin insertion line marks the landing spot, and nothing moves until the drop is saved; the dashed drop-zone boxes are gone.
- The minimum time-grid zoom is the level at which the full 24 hours exactly fill the grid's visible height; zooming out stops there, a remembered zoom below it is raised on load, and resizing the window re-applies the limit.
- Timed blocks too short to show a second line append the start time to the title line (for example `Standup, 9:00am`) instead of dropping the time; blocks with room keep the title plus full range layout.
- Drag previews look exactly like the entry being dragged (calendar colour, title, times, checkbox, repeat indicator) instead of a dashed accent-coloured ghost; editor drafts keep their dashed outline.
- The repeat indicator on task rows is vertically centred with the title and sits flush at the row's right edge instead of hugging the top with extra right padding.
- Task calendar sync issues name each affected task: the connection card lists every unsynced task with its title, UID (or resource URL), and the reason it was skipped, the API returns the same details, and the server log records each task when it first becomes unsynced and when it clears.
- Task calendar sync is change-driven: scheduled runs only contact Google when a task changed in CalDAV or when a configurable full-reconciliation interval (Settings -> Sync, default 15 minutes) has elapsed, calendar identities are resolved once per configuration, and Sync now always reconciles fully; a quiet connection drops from about 2,900 to about 100 Google reads per day.
- **BREAKING** Cancelled tasks are no longer mirrored with an ❌ prefix; cancelling a task deletes its Google event and reopening it recreates the event.
- Grid entries (timed blocks, all-day bars, drag copies, and editor drafts) use a 3px corner radius instead of 6px, so they read as crisper rectangles while staying visibly rounded.
- Grid entries sit tighter in their columns: the left-hand gutter and the vertical gap between stacked blocks and all-day bars shrink to 2px, the day column's left border goes away, and only the right-hand 6px creation gutter and each entry's coloured stripe remain.
- The remove button on CalDAV and Google connection cards uses a trash-can icon instead of an x.
- New drafts open with the entry type (event or task) the user last chose for a draft in that browser, falling back to event when no writable task list exists.
- Google Calendar events now load for every navigated range. The provider's incremental sync token was shared across time windows, so once the reminder worker had fetched a few days around now, requests for other weeks only ever saw that window; tokens are now kept per window, and event listings follow Google's pagination instead of stopping after the first page.
- **BREAKING** Timed events and tasks whose displayed span touches three or more display-zone dates move from the timed columns to the all-day row as a single multi-day bar showing the start time at its left edge and the end time at its right edge. Overnight entries touching only two dates keep the existing two-segment timed rendering. Dragging such a bar moves it by whole days and dragging its right edge changes its end date, both keeping the clock times; the bar never becomes an all-day entry through those gestures.

[Archived proposal](openspec/changes/archive/2026-12-09-refine-calendar-layout/proposal.md)

<!-- openspec-archive: 2026-12-09-mirror-task-reminders-from-start -->

### mirror-task-reminders-from-start

- **BREAKING** Task reminders count back from the task's start instead of its due time; due-only tasks keep counting back from the due time. New CalDAV task alarms are written relative to `DTSTART`, with `RELATED=END` used only for due-only tasks. Push notifications, the editor's reminder summary, and month-based custom offsets follow the new anchor.
- Existing due-relative task alarms keep their trigger instant when it is not after the task start; alarms whose trigger falls after the start are left untouched and unmanaged until the reminder is saved again, when they are replaced.
- Task calendar sync mirrors each task's reminders onto its Google events as the managed reminder set: same lead time before the mirrored event's start, popup and email methods preserved, reminders beyond Google's 4-week limit clamped, and tasks without reminders producing events without reminders. Reminder edits made in Google are overwritten on the next sync like other managed fields; colour and other Google-only fields are still preserved.

[Archived proposal](openspec/changes/archive/2026-12-09-mirror-task-reminders-from-start/proposal.md)

## [0.6.0] - 2026-12-09

<!-- openspec-archive: 2026-12-08-add-entry-search -->

### add-entry-search

- Add a search button beside the date navigation in the Calendar toolbar, also opened with the `/` shortcut, that shows a search dialog with a title-matching, autocompleting results list.
- Show events with their calendar-colored dot and tasks with a calendar-colored checkbox that completes or reopens the task in place; completed tasks appear struck through.
- Navigate from a result to the calendar range containing the entry, or to the Inbox task view for undated tasks, with the entry brought into view.
- Add a server search endpoint that queries every enabled calendar for matching titles across all time.
- Restyle task-list completion checkboxes to use the calendar-colored checkbox already used on the grid so grid, task lists, and search results look consistent.

Out of scope: matching on description or location, a search button in task views, per-occurrence results for recurring series, and saved or recent searches.

[Archived proposal](openspec/changes/archive/2026-12-08-add-entry-search/proposal.md)

<!-- openspec-archive: 2026-12-08-add-reminder-notifications -->

### add-reminder-notifications

- Replace the current reminder dropdown with a reminder field in the entry editor that opens a separate menu offering No reminder, At time of event/task, 5, 10, and 30 minutes before, 1 hour before, 1 day before, and Custom. Custom opens a centered dialog with a number field and a unit dropdown (minutes, hours, days, or months before).
- Tidy the editor rows: the reminder row sits first in the details group above Location, the All day checkbox becomes an icon toggle beside Starts, the duplicate recurrence summary row is dropped when the Repeat menu is shown, and field icons and controls share one aligned column.
- Persist reminders on CalDAV events and tasks as calendar alarms in addition to Google events, preserving provider alarms the editor does not manage. Reminders are unavailable for undated tasks and read-only entries.
- Add a Reminders settings section with a default event reminder and a default task reminder, applied to newly drafted entries and editable before saving.
- Add a Reminders setting for the time of day all-day reminders are sent, defaulting to 8:00 AM; all-day reminder offsets count back from that time on the entry's date.
- Add opt-in push notifications per browser or installed app: a Reminders setting that requests permission, registers this device, offers a test notification, and delivers each reminder at its trigger time even when ZKoyomi is not open. Notifications open the app at the entry.
- Add a server-side reminder scheduler and push delivery with durable device registrations, duplicate suppression across restarts, and automatic removal of expired registrations.
- Correct user documentation that states ZKoyomi never sends push notifications and document the HTTPS, data persistence, and installed-app requirements.

[Archived proposal](openspec/changes/archive/2026-12-08-add-reminder-notifications/proposal.md)

<!-- openspec-archive: 2026-12-08-add-multi-timezone-grid -->

### add-multi-timezone-grid

- Add secondary time-zone columns to the hour axis of the week, three-day, and day views. Each column shows the hour labels for its zone aligned to the same grid rows; the display time zone from General settings is always the right-most column, adjacent to the day columns.
- Add a compact header above the hour axis with evenly spaced short labels (abbreviations or short names), without gutter icons. Clicking the primary label or pressing Z toggles secondary columns.
- Settings > Time zones provides a searchable list of all IANA time zones, each showing its GMT offset, zone name, and representative city; a suggested group for the user's region is listed first. Choosing a zone appends it as a secondary column.
- Remove secondary zones in Settings > Time zones. The display time zone cannot be removed from the grid (it is changed in General settings).
- Secondary zone labels can be reordered by drag and drop; the display time zone is excluded from reordering and stays right-most.
- Click the primary time-zone header, press Z in the calendar, or use Settings > Time zones to hide or restore secondary columns. Collapsed state and the ordered secondary zone list persist per browser alongside existing preferences.
- Secondary columns are reference-only: events, tasks, day headings, today, the current-time indicator, creation, moving, resizing, and snapping continue to use the display time zone exclusively.
- Add a **Time format** control to Settings → General with 12-hour and 24-hour options (default 12-hour, preserving current behavior). It applies immediately, persists per browser with the other General preferences, and is validated like them.
- Apply the chosen format to every app-rendered time label: hour-axis labels in all axis columns, timed entry ranges (`9:00am - 1:20pm` vs `09:00 - 13:20`), task-list times in Inbox/Today/Tomorrow, and any other formatted clock time. Replace hard-coded and locale-dependent 12-hour formatting with one shared formatter.
- Out of scope: per-entry time-zone editing (already covered), changing the display time zone from the grid header, showing secondary-zone dates on day headings, and the browser-native date/time pickers in the entry editor, whose clock format is controlled by the browser/OS locale.

[Archived proposal](openspec/changes/archive/2026-12-08-add-multi-timezone-grid/proposal.md)

<!-- openspec-archive: 2026-12-08-add-catppuccin-themes -->

### add-catppuccin-themes

- Add the four Catppuccin flavours (Latte, Frappé, Macchiato, Mocha) as selectable themes that restyle every surface, text, border, accent, and error colour in the app.
- Extend the single **Theme** select in Settings → General from System/Light/Dark to also offer Catppuccin Latte, Catppuccin Frappé, Catppuccin Macchiato, and Catppuccin Mocha. Existing saved themes keep working; System continues to switch between the ZKoyomi light and dark themes.
- Extend the shared calendar colour palette from 8 to 14 named swatches matching Catppuccin's accents (adding Rosewater, Flamingo, Maroon, Sky, Sapphire, and Lavender). Every swatch has a value for each theme, so a shared choice renders correctly in browsers using different themes, and existing saved choices keep working unchanged.
- Replace remaining hard-coded accent and error colours in components with theme tokens so Catppuccin applies consistently.

Out of scope: an operating-system-following Catppuccin option (Latte/dark flavour auto-switch), user-defined custom themes, per-calendar arbitrary hex colours, changing provider-side calendar colours, and additional third-party palettes.

[Archived proposal](openspec/changes/archive/2026-12-08-add-catppuccin-themes/proposal.md)

## [0.5.0] - 2026-12-09

<!-- openspec-archive: 2026-12-08-sync-caldav-tasks-google-calendar -->

### sync-caldav-tasks-google-calendar

- Add a Settings section for multiple task-to-Google-calendar sync connections, each displayed in a separate card, with each Google calendar or normalized CalDAV calendar URL used by at most one connection.
- Mirror scheduled CalDAV tasks to Google events in the server background. CalDAV is the source of truth: edits, deletions, and recreations made to mirrored events in Google are overwritten on the next sync.
- Represent task states in Google event titles with the prefixes ⬜, 🔄, ✅, and ❌, and add a note to each mirrored event's description saying it is managed by ZKoyomi and should be edited as a task.
- Expand recurring tasks into individual Google events for the next 7 occurrences; keep occurrences already in Google after they pass.
- Leave Google events not created by the sync untouched. Leave undated tasks unsynced and report them.
- Persist connection health, expose per-connection status and actionable failures, and leave remote data intact when removing a connection.

[Archived proposal](openspec/changes/archive/2026-12-08-sync-caldav-tasks-google-calendar/proposal.md)

<!-- openspec-archive: 2026-12-08-sidebar-mini-calendar -->

### sidebar-mini-calendar

- Add a month calendar card above calendar groups in Calendar view.
- Allow independent month browsing, date selection, and a header date picker for quick jumps.
- Allow dragging editable grid events and tasks onto dates in the card while preserving their schedules.

Out of scope: a full month grid view or mini calendar in Tasks.

[Archived proposal](openspec/changes/archive/2026-12-08-sidebar-mini-calendar/proposal.md)

<!-- openspec-archive: 2026-12-08-overhaul-calendar-sidebar -->

### overhaul-calendar-sidebar

- Replace connection headings with a headingless ungrouped area followed by user-created, collapsible groups and an Add group button at the bottom of the sidebar.
- Allow reordering groups and calendars and dragging calendars freely between groups and the ungrouped area, including across connections.
- Replace visibility checkboxes with right-aligned eye controls revealed on hover or focus; use crossed-out eyes for hidden calendars and fully hidden groups, and fade hidden calendar names and dots.
- Give group headers a bulk visibility control: hide all members when any is visible, otherwise show all. Collapsing a group does not change visibility.
- Add a right-aligned group overflow button next to its eye control, opening a menu to the right with Rename and Delete; save group names app-wide without changing membership, ordering, visibility, or collapsed state.
- Delete groups without deleting calendars: append their members to the headingless ungrouped area in their existing order, preserving calendar visibility and customisations.
- Add a right-aligned calendar overflow button whose menu opens to its right, offering Rename and Change colour and showing the owning connection as non-interactive text.
- Open a theme-matched swatch picker from Change colour, identify the selected colour, and apply selections throughout the app.
- Share groups, membership, ordering, display names, and colour choices across ZKoyomi browsers without modifying providers; retain browser-local visibility and collapsed state.
- Use the same organisation and customisation in Tasks while preserving calendar-link navigation and keeping grid-hidden calendars available in task views.

[Archived proposal](openspec/changes/archive/2026-12-08-overhaul-calendar-sidebar/proposal.md)

## [0.4.0] - 2026-12-08

<!-- openspec-archive: 2026-12-08-overhaul-source-settings -->

### overhaul-source-settings

- Show CalDAV and Google Calendar provider buttons in Sources and reveal only the selected provider's settings.
- Separate connections visually and replace the Edit button with a small accessible rename icon. Existing CalDAV connection details are changed by removing and re-adding the connection; Google reconnect remains available.
- Add a multi-select dropdown per connection for enabling or disabling its calendars app-wide. The same dropdown includes disabled calendars for re-enabling, and newly discovered calendars are enabled by default.
- Exclude disabled calendars and their items from calendar and task views, selectors, and normal item operations without deleting remote data. Preserve the existing per-browser grid visibility controls for enabled calendars.
- Persist selections safely, reconcile active views, report discovery and save failures, and retain existing source and calendar visibility preferences.

[Archived proposal](openspec/changes/archive/2026-12-08-overhaul-source-settings/proposal.md)

## [0.3.0] - 2026-12-08

<!-- openspec-archive: 2026-12-07-add-caldav-recurrence-and-indicators -->

### add-caldav-recurrence-and-indicators

- Show a consistent, accessible recurring indicator for events and tasks in timed grid blocks, all-day bars, overflow entries, task rows, and the entry editor, including read-only and completed entries.
- Enable daily, weekly, monthly, and yearly repeat creation and editing for writable CalDAV VEVENT and VTODO entries, plus an explicit non-repeating choice.
- Round-trip recurrence through CalDAV writes and subsequent reads, retaining date-only and timed scheduling semantics and existing occurrence identities.
- Preserve custom recurrence patterns, exceptions, exclusions, and unrelated provider data when recurrence is unchanged; disclose and confirm destructive explicit replacements.
- Ask whether recurring moves, resizes, and editor saves affect this occurrence or all occurrences; require an explicit scope choice instead of a modifier-based default.
- Offer recurring deletion scopes of this occurrence, all occurrences, or this and future occurrences for both events and tasks. The future-deletion option preserves earlier occurrences and completed-task history.
- Preserve prompt-free occurrence-only task completion, task-list grouping, optimistic rollback, and ETag conflict protection.
- Out of scope: an arbitrary RRULE builder, new interval/end-date controls, "this and following" editing or series splitting, completion-relative repeats, Google Tasks, and unrelated CalDAV capabilities.

[Archived proposal](openspec/changes/archive/2026-12-07-add-caldav-recurrence-and-indicators/proposal.md)

<!-- openspec-archive: 2026-12-07-add-task-views -->

### add-task-views

- Enable the sidebar Calendar/Tasks switch. Tasks replaces the sidebar content below the switch with Inbox, Today, and Tomorrow buttons, a divider, and links to every calendar that supports tasks; Calendar restores the calendar sidebar and grid.
- Add URL-addressable task views at `/tasks/inbox`, `/tasks/today`, `/tasks/tomorrow`, and `/tasks/calendar/<id>`, with working browser back/forward navigation.
- Inbox lists open tasks with no dates from all task-capable calendars.
- Today lists a collapsible Overdue section, then open tasks due today (or starting today when they have no due date) in chronological order. Timed tasks become overdue once their due time passes; date-only tasks become overdue after their date ends.
- Tomorrow lists tomorrow's tasks using the same rule without an Overdue section.
- Each calendar's task list shows its open tasks grouped by date with undated tasks first.
- Today, Tomorrow, and calendar lists end with a collapsed Completed section. Calendar lists initially include the last 30 days of completed tasks and load older ones as the user scrolls.
- Show open-task count badges on Inbox, Today (including overdue), and Tomorrow.
- Add quick-add task entry at the top of each task view, and a default task calendar preference in General settings.
- Expand recurring tasks into occurrences on the calendar grid and in task views; Overdue shows only the most recent missed occurrence of each series.
- Retain undated CalDAV tasks instead of discarding them, and allow tasks to be created or edited without dates. Undated tasks still do not appear on the calendar grid.
- Hide date navigation and the view dropdown in the toolbar while a task view is shown.
- Calendar visibility remains a calendar-grid setting only; task views always include every task-capable calendar.

[Archived proposal](openspec/changes/archive/2026-12-07-add-task-views/proposal.md)

<!-- openspec-archive: 2026-12-07-redesign-sidebar-navigation -->

### redesign-sidebar-navigation

- Extend the desktop sidebar to the top of the application and move the ZKoyomi home title into it, with the toolbar and calendar beside it.
- Set the browser page and tab title to `ZKoyomi` instead of including the visible date range.
- Add one persistent sidebar toggle immediately to the left of the toolbar date heading. It hides or reopens the desktop sidebar and opens or closes a narrow-screen overlay drawer.
- Replace the sidebar Create button with a joined Calendar/Tasks placeholder control, showing Calendar as the current view without implementing either action or a task-list view.
- Remove the redundant Calendars heading while retaining source names, calendar visibility controls, and their existing behavior.
- Keep entry creation through the calendar grid and the C shortcut; do not add a replacement Create button.

[Archived proposal](openspec/changes/archive/2026-12-07-redesign-sidebar-navigation/proposal.md)

<!-- openspec-archive: 2026-12-07-refine-calendar-grid -->

### refine-calendar-grid

- Keep calendar color dots circular and non-shrinking, including Google calendars with long names.
- Give calendar toolbar controls and the sidebar Create button a shared Today-style rounded-box treatment, replacing the Create button's pill shape.
- Add a three-day view and replace the separate view buttons with one accessible dropdown offering Day, 3 days, and Week.
- Move date navigation to the toolbar's right side as a joined rounded control with previous/next chevrons around Today, matching the supplied reference without the shortcut badge.
- Move Settings from the sidebar to the top-right toolbar on all screen sizes, ordered left-to-right as date navigation, view dropdown, then Settings.
- Reserve a right-hand creation gutter in each timed day column, even when events or tasks occupy the entire time range.
- Round event and task blocks more noticeably so consecutive entries remain visually distinct.
- Enlarge grid entry titles and show a secondary, display-time-zone-aware time range beneath timed entry titles, such as `9:00am - 1:20pm`.
- Preserve usable compact blocks, task checkboxes, and existing editing, moving, resizing, and keyboard interactions.

[Archived proposal](openspec/changes/archive/2026-12-07-refine-calendar-grid/proposal.md)

## [0.2.0] - 2026-12-07

<!-- openspec-archive: 2026-12-07-improve-entry-editor -->

### improve-entry-editor

- Replace the side panel with an editor positioned near the selected entry for both creation and editing; keep a distinguishable unsaved block on the grid while a draft is open.
- Match the reference's compact floating card, header, icon-led field rows, grouped sections, and outlined draft block as closely as practical while respecting the app's themes and accessible controls.
- Place the calendar or task-list selector at the upper left and the entry type at the upper right, with event- and task-relevant fields and compatible destinations.
- Add provider-supported time zone, common recurrence, location, participants, description, availability, visibility, and reminder controls where relevant to the entry type. Keep task completion available for tasks.
- Preserve unsupported or more complex existing data without silently changing it, and obtain confirmation before sending participant invitations or updates.
- Preserve existing drag, all-day, read-only, save error, recurrence, time-zone, and provider behaviors; handle keyboard creation and small viewports accessibly.
- Out of scope: Google Tasks integration, arbitrary recurrence-rule editing, provider-independent storage, and unrelated calendar features.

[Archived proposal](openspec/changes/archive/2026-12-07-improve-entry-editor/proposal.md)

## [0.1.0] - 2026-12-07

<!-- openspec-archive: 2026-12-07-add-changelog-release-workflow -->

### add-changelog-release-workflow

- Add `CHANGELOG.md` with an Unreleased section populated from completed OpenSpec changes.
- Add `just archive <change-name>` to preserve normal OpenSpec archive/spec synchronization and update the changelog exactly once per archived change. Direct archive CLI calls are outside the supported project workflow.
- Add `just release patch|minor|major`, using the existing package version as the source of truth and synchronizing the lockfile.
- Finalize dated release notes, commit only release metadata, create an annotated `vX.Y.Z` Git tag, and push the release commit and tag to `origin`.
- Build production images locally with Docker Buildx for `linux/amd64` and `linux/arm64`, and publish `zhihanl43/zkoyomi:X.Y.Z` plus `zhihanl43/zkoyomi:latest` pointing to the same verified image digest.
- Add explicit preflight checks, immutable-version checks, and resumable partial-failure handling without silently bumping again or overwriting an existing release.
- Document archive, authentication, release, and recovery commands through Just in the README and OpenSpec configuration.
- Keep existing development and local production commands, runtime credentials, and application behavior unchanged. Do not add a `dev` tag, CI publishing, prerelease channels, or GitHub Release pages.

[Archived proposal](openspec/changes/archive/2026-12-07-add-changelog-release-workflow/proposal.md)

<!-- openspec-archive: 2026-12-07-refactor-calendar-organization -->

### refactor-calendar-organization

- Extract the calendar toolbar, sidebar, and entry panel into focused Svelte components while retaining shared state and gesture coordination in the calendar view.
- Co-locate components used only by the calendar page with that route; keep reusable calendar code in `src/lib` and provider code in server-only modules.
- Organize CalDAV and Google server code by provider and separate iCalendar parsing from writing.
- Unify calendar item creation, updates, and deletion behind a consistent client API/store boundary.
- Move unit, integration, and browser tests and their fixtures into a dedicated `tests/` directory, updating test tooling and imports.
- Preserve existing calendar interactions, provider semantics, HTTP contracts, and persisted preferences, with targeted regression tests and Docker validation.

[Archived proposal](openspec/changes/archive/2026-12-07-refactor-calendar-organization/proposal.md)

<!-- openspec-archive: 2026-12-07-add-calendar-week-view -->

### add-calendar-week-view

- Add a custom-built week view (with day / N-day variants) as the main Calendar tab, styled flat and behaving like Mitra's week view.
- Render timed events and timed CalDAV tasks (VTODO) as blocks side by side in day columns, with overlapping items sharing the column.
- Add a FullCalendar-style all-day row at the top: multi-day bars spanning columns, stacked rows, and a "+N more" overflow.
- Support pointer interactions: drag to create, drag to move, drag edges to resize, snap-to step, and dragging between the all-day row and the time grid to toggle all-day.
- Support Ctrl/Cmd + wheel (and trackpad pinch) zoom that keeps the time under the cursor fixed.
- Support task completion from the grid (checkbox on task blocks).
- Support editing a single occurrence of a recurring series (hold Ctrl/Cmd while dropping).
- Show a current-time line, a calendar list with per-calendar color and show/hide, and an entry panel to open, edit, and delete items.
- Add core keyboard shortcuts: T (today), Left/Right (navigate), W (week), C (create), Esc (cancel/close), Delete (delete open entry).
- Apply edits optimistically and roll back when the backing provider (Google Calendar or CalDAV) rejects the write.

Out of scope for this change: month/year/timeline/table views, the Tasks tab, extra time-zone columns, availability shading, dependency/subtask lines, command palette, Alt-drop duplicate, Google Tasks, and the provider account setup flows themselves (OAuth, CalDAV credentials).

[Archived proposal](openspec/changes/archive/2026-12-07-add-calendar-week-view/proposal.md)

<!-- openspec-archive: 2026-12-07-add-calendar-settings -->

### add-calendar-settings

- Add a small cog button at the bottom-right of the left calendar sidebar that opens a popup dialog with two navigation items: General and Sources. Provide an equivalent entry point when the sidebar is hidden on mobile.
- Add General controls for first day of week, System/Light/Dark theme, display time zone, and time snap interval; persist these per browser and apply them without altering existing calendar items.
- Add CalDAV and Google Calendar sections under Sources, each supporting multiple connections, connection names, editing, and local removal.
- Add CalDAV connection configuration and explicit connection testing.
- Add Sign in with Google through server-managed OAuth, including reconnecting accounts and persisted refresh credentials.
- Persist source changes server-side, retain existing source configuration compatibility, and refresh calendars and items after changes.
- Keep secrets out of source-list responses and browser storage. Rely on an authenticated reverse proxy protecting the entire app, as agreed; do not add application sign-in.
- Preserve existing calendar visibility and zoom preferences, remote calendar data, provider write semantics, and item API contracts.

[Archived proposal](openspec/changes/archive/2026-12-07-add-calendar-settings/proposal.md)
