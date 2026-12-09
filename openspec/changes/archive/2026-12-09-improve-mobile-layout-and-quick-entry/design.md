# Design

## Context

See proposal.md for motivation. Relevant current state, measured at 390×844:

- `AppShell.svelte` applies one `@media (max-width: 760px)` block: day columns become `minmax(90px, 1fr)`, `.calendar-panel` gets `overflow-x: auto`, and `.day-heading-grid`, `.all-day-grid`, and `.time-grid` all get `min-width: 520px` regardless of `--day-count`. Week renders 674px wide (4 of 7 days visible), 3-day 520px (third day clipped), and Day 520px with one 476px column — sideways scroll with nothing to reach.
- `narrowScreen` already mirrors `(max-width: 760px)` via `matchMedia` and controls the drawer; `viewMode` is initialised from `preferences.defaultView` (default `week`) and changed by the toolbar select and the `W` shortcut.
- The Calendar/Tasks `view-switch` is rendered only inside `CalendarSidebar.svelte`; on narrow screens the sidebar is a fixed drawer (`top: 64px`, width `min(220px, 100vw)`).
- The toolbar is 64px tall; its buttons are 26–28px tall; the title truncates.
- Quick add exists only in task views: `TaskListView.svelte` renders an input with `data-quick-add`, submits `QuickAddRequest { title, calendarId, date }`, and `AppShell.quickAdd` creates a task through `itemStore.create` (`ItemCreate` already accepts `kind`, `start`, `end`, `allDay`, `recurrenceRule`, and `reminders`). The `C` shortcut focuses it in task views.
- `.time-scroll` sets `overscroll-behavior: contain` and `overscroll-behavior-y: none`, so the grid stops dead at midnight. No other scroller does: `.sidebar-shell` (the drawer), `.calendar-panel` (task views), `.all-day-grid` (overflow row), `.entry-panel`, Settings, dialogs, and menus all rubber-band on iOS, and `body { min-height: 100vh }` lets the document itself scroll and bounce behind the shell, which is what a touch drag on the sidebar "overshooting" is.
- `app.html` uses `width=device-width, initial-scale=1`; no `env(safe-area-inset-*)` is used anywhere; the manifest has no `theme_color`/`background_color` and only a 180px icon.

## Goals / Non-Goals

**Goals:**

- No horizontal scrolling anywhere on a narrow screen; the single day column uses the full width.
- Switching Calendar/Tasks and adding an entry are one tap from anywhere on a phone, without hiding entries behind the controls.
- One quick-add grammar, deterministic and documented, that works identically in task views and the mobile sheet and shows its interpretation before submitting.
- Home Screen installs look native: safe areas, theme-matched status bar, proper icons.

**Non-Goals:**

- No Week or 3-day view on narrow screens, and no swipe-to-navigate; Prev/Next/Today remain the way to move between days.
- No location, participants, or description parsing in quick add; those stay in the editor.
- No changes to the desktop layout above 760px beyond the shared parser and preview in task-view quick add.
- No server changes: the parser runs in the browser and submits the existing `ItemCreate`.

## Decisions

### Day-only, width-fitted grid on narrow screens

While `narrowScreen` is true, `viewMode` is forced to `day`; the previous mode is kept in `wideViewMode` and restored when the query stops matching, and a `defaultView` of `week` or `three-day` is not written back. The toolbar select is not rendered and `W`/`3`-style shortcuts are ignored on narrow screens. In the narrow media block, the grids use `grid-template-columns: var(--axis-width) minmax(0, 1fr)`, `min-width` and `.calendar-panel { overflow-x }` are removed, and `--axis-width` shrinks (smaller label font, no secondary zone columns unless expanded). Alternative: keep Week with `scroll-snap`; rejected by the user in favour of a simpler Day-only phone layout.

### Floating dock

A new `MobileDock.svelte` renders, only when `narrowScreen`, a `position: fixed` container at `bottom: calc(12px + env(safe-area-inset-bottom))`, centred, containing: a segmented Calendar/Tasks control that reuses the same `href`s, `aria-current`, and overdue badge as the sidebar switch (so routing and tests are unchanged) and a round **+** button to its right (`aria-label="Add entry"`). The sidebar switch is hidden with `display: none` at the same breakpoint so there is one switch per layout. The time grid and task lists get `padding-bottom` equal to the dock height plus the inset so the last hour and last task are reachable.

Auto-hide: the dock listens to the active scroll container (`.time-scroll` in Calendar, the task list scroller in Tasks). Scrolling down by more than 8px hides it (`transform: translateY(calc(100% + 24px))`, `transition: transform 200ms`); scrolling up by more than 8px or reaching the top shows it. It is also hidden while the entry sheet or the drawer is open, and `prefers-reduced-motion` disables the transition. Focus from the keyboard always shows it. Alternative: shrink the dock to a handle instead of hiding; rejected because it still covers entries.

### Add sheet

The **+** opens a bottom sheet (`role="dialog"`, labelled "Add entry") above the dock with a single text field, the live preview, and a Save button; Escape or the backdrop closes it. In Calendar it defaults to an event on the focused date (falling back to the default writable calendar); in Tasks it defaults to the same destination and date the view's quick-add would use. Submitting creates through `quickAdd` and, for events or timed tasks in Calendar, navigates the grid to the entry's date. On wide screens the sheet is not offered; task views keep their inline input.

### Quick-entry grammar

A new browser module `src/lib/calendar/quick-entry/` exposes `parseQuickEntry(text, context) → QuickEntryDraft` where `context` provides the current date, display zone, available writable calendars with display names, the default kind, and the default calendar. The parser is a deterministic, English, right-to-left token scanner: it finds the right-most matching clause of each kind, removes it from the title, and never guesses when a clause is ambiguous. Grammar:

- Calendar: `#Name` matches a writable calendar whose display name starts with `Name` case-insensitively; `#"Two words"` for spaces. Unmatched `#…` stays in the title. The preview shows the matched calendar's colour and name.
- Kind: `!task` or `!event` overrides the context default. A timed clause on a task sets `start`/`end` (task with a start); an untimed date gives a date-only task.
- Date: `today`, `tomorrow`, `tmr`, `yesterday`, weekday names and three-letter forms (next occurrence, `next mon` skips the coming one), `next week` (same weekday next week), `in N days|weeks`, `on`-optional `Dec 12`, `12 Dec`, `2026-12-12`, `12/12` (month-first following the `en-US` locale already used for labels).
- Time: `at`-optional `3pm`, `3:30pm`, `15:00`, `noon`, `midnight`; a range `3-4pm`, `3pm to 4:30pm`, `15:00–16:00`.
- Duration: `for 45 min|m|minutes`, `for 2 h|hr|hours`, `for 1.5h`; default duration otherwise (the existing snap-step default for events, none for date-only tasks).
- Repeat: `every day|week|month|year`, `every N days|weeks|months`, `every monday`, `every mon, wed`, `every weekday`, `daily|weekly|monthly|yearly`; mapped onto `RecurrenceRule` with `byDay` where given.
- Reminder: `remind (me)? N min|hours|days before`; `remind at time` for timed entries only (offset computed from the start). Date-only entries always fire at the device's all-day reminder time (`allDayReminderTrigger` floors sub-day offsets), so an at-time reminder cannot be expressed for them and the clause is left in the title.
- Title: the remaining text with collapsed whitespace; empty titles are rejected before submission.

The preview under the input renders the parsed clauses as chips (date, time or range, duration, calendar, kind, repeat, reminder) and the resulting title, updating on each keystroke; tapping a chip removes that clause from the text. Alternative: `chrono-node` for dates; rejected because it covers only dates, adds ~200KB, and the rest of the grammar still needs a tokenizer that owns the text ranges for chips and highlighting. The grammar is documented in `docs/user-guide.md` and the parser is unit-tested table-style.

### In-place token highlighting

Native inputs cannot style part of their text, so `QuickEntryField.svelte` uses the overlay technique: a single-line `textarea` (so long text wraps on phones) with `color: transparent; caret-color: var(--text)` sits over a mirror `div` that renders the same text with each recognised clause wrapped in a `<mark data-field="date|time|duration|calendar|kind|repeat|reminder">`, tinted per field with the same colour used by that field's chip and button (calendar marks use the calendar's own colour). The mirror copies the textarea's font, padding, wrapping, and scroll position, so glyphs align exactly; it is `aria-hidden` and `pointer-events: none`, and the accessible description for screen readers is the chip list. The parser therefore returns `clauses: { field, start, end, value }[]` with character offsets into the raw text, and the preview, chips, and marks all derive from that one array. Alternative: `contenteditable`; rejected because caret and IME handling on iOS is unreliable and the text would need sanitising.

### Field buttons

Below the field (above the chips) a compact row of icon buttons — Date, Time, Calendar, Kind, Repeat, Reminder — sets each field directly without the parser. Date and Time open native `date`/`time` inputs (anchored popovers on wide screens, the native sheet on phones); Calendar reuses the editor's calendar `select` filtered to writable calendars supporting the current kind; Kind is a two-segment Task/Event toggle; Repeat and Reminder reuse `RepeatMenu` and `ReminderMenu` with the draft's resolved start as their anchor. A value set by a button is stored as a structured override and takes precedence over a parsed clause for the same field; the preview chip then shows the override, the corresponding typed clause is still highlighted but with a struck-through style and an "overridden" tooltip, and removing the chip clears the override (a second removal clears the typed clause). Buttons show an active state when their field has any value, from either source. Keyboard: the buttons are in the tab order after the field; Enter in the field still submits. The overrides reset after a successful submission along with the text.

### Legend and suggestions

Each field button's `title`/`aria-label` names its symbol or keyword (`Date · tomorrow, fri, Dec 12`, `Calendar · #name`, `Type · !task / !event`, `Repeat · every …`, `Reminder · remind …`), and a `?` toggle after the buttons expands a compact legend table (symbol, example, field) under the chips, remembered per session only. Suggestions: on each change the component finds the word containing the caret; when it starts with `#` or `!` a `role="listbox"` renders under the field with up to eight matches — writable calendars whose display name contains the typed fragment (colour dot + name), or `task` / `event`. The textarea gets `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded`, and `aria-activedescendant`; ArrowUp/Down move the active option, Enter/Tab insert it (quoting names with spaces as `#"Work tasks"`) and place the caret after a trailing space, Escape closes the list without touching the text. Enter submits only when no suggestion list is open. Alternative: a datalist; rejected because it cannot anchor to a word mid-text.

### Narrow toolbar

At ≤760px the toolbar renders the sidebar toggle, title, Prev/Today/Next, Search, and Settings; controls are 40px tall, and the title is allowed to wrap to two lines or shrink to 13px before truncating. The view dropdown is not rendered because Day is the only view.

### Overscroll containment

Pin the document: `html, body { height: 100%; overflow: hidden; overscroll-behavior: none; }` with the shell already at `100dvh`, so no touch gesture can scroll or bounce the page itself (the shell is the only element that fills the viewport, so nothing is lost). Every internal scroller — `.sidebar-shell`, `.workspace`, the all-day overflow popover, `.entry-panel`, the Settings panel, dialogs, and the reminder/repeat/action menus — gets `overscroll-behavior: none`, not `contain`: in WebKit `contain` only stops scroll chaining while `none` also removes the element's own rubber-band bounce, which is what makes the time grid (`overscroll-behavior-y: none`) stop dead. `-webkit-overflow-scrolling` is left default (momentum stays; only the overshoot is removed). A shared `.scroll-contained` utility in `app.css` carries the same declaration. Alternative: `touch-action: none` with custom scrolling; rejected as it would break native momentum and accessibility.

### Home Screen appearance

`app.html` gets `viewport-fit=cover`, `apple-mobile-web-app-capable`, and `apple-mobile-web-app-status-bar-style="black-translucent"`; the toolbar gets `padding-top: env(safe-area-inset-top)` and the dock the bottom inset. A `<meta name="theme-color">` is kept in sync with the resolved theme's `--surface` by the existing theme application code. The manifest gains `theme_color`, `background_color`, and 192/512px `maskable` icons generated from the existing icon.

## Risks / Trade-offs

- Forcing Day on narrow screens changes behaviour for phone users who chose 3-day; mitigated by restoring their choice when the screen widens and documenting it.
- Natural-language parsing is English-only by design; unrecognised text stays in the title, so nothing is lost.
- Auto-hide depends on scroll events inside the app's own scrollers, which is reliable; it does not react to iOS rubber-banding.
- `black-translucent` places content under the status bar; the top inset padding on the toolbar is required for it to look right.

## Verification

- Browser tests at 390×844: Day only with the grid's `scrollWidth === clientWidth`, no view dropdown, `W` ignored; saved `defaultView: week` yields Day at 390px and Week after resizing to 1280px; the dock is visible, hides after scrolling down and returns on scrolling up; Calendar/Tasks in the dock routes like the sidebar switch; **+** opens the sheet and `Lunch tomorrow 12:30 for 1h #Work !event` creates an event on the right date and calendar; the task-view input shows chips and creates a timed repeating task from `Standup every weekday 9am`; typing `Gym tomorrow 7am` renders `mark[data-field=date]` over `tomorrow` and `mark[data-field=time]` over `7am` at the same x-offsets as the textarea glyphs; setting Date through its button overrides a typed `tomorrow`, the chip shows the picked date, and the mark is struck through; `document.scrollingElement` has `scrollHeight === clientHeight` and every listed scroller has computed `overscroll-behavior` of `contain`.
- Unit tests for `parseQuickEntry` covering each clause, right-most precedence, unmatched `#` kept in the title, ambiguous tokens left alone, and DST-safe times through Temporal.
- Manual: add to Home Screen on iOS, confirm safe areas and status bar colour in light and Mocha themes.
