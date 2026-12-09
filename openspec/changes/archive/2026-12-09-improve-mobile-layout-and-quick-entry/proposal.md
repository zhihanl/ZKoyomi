# Proposal

## Why

On a phone, ZKoyomi is a desktop layout squeezed into a narrow window. Every calendar view scrolls sideways — including Day view, whose single column is rendered 520px wide in a 390px panel — the Calendar/Tasks switch is hidden two taps away inside the drawer, the toolbar's seven controls are 26–28px tall and truncate the title to "Decemb…", and adding anything means finding the right task view first and then typing only a title. Installed on an iOS Home Screen the app also ignores the safe areas and keeps a white status bar on dark themes.

## What Changes

- On narrow screens the calendar shows Day view only, fitted to the device width with no horizontal scrolling; the view dropdown and the W/3-day shortcuts are unavailable there, and the saved default view is overridden automatically while the screen is narrow and restored when it widens.
- A floating pill at the bottom of narrow screens holds the Calendar/Tasks switch and a separate **+** button; both sit above the home indicator, hide while the user scrolls down through entries or tasks and return on scroll up, and step aside for the entry sheet and drawer. The sidebar's own switch is hidden at that width.
- Quick add understands natural language. Typing `Dentist tomorrow 3pm for 45 min #Personal every year !event remind 1 hour before` creates an event in the Personal calendar, repeating yearly, with a reminder. The recognised words are highlighted in the field itself, colour-coded by what they set, and a preview under the input shows the resulting title and one chip per field. A row of small field buttons (date, time, calendar, kind, repeat, reminder) sets the same fields directly through pickers, so nothing depends on phrasing; a button-set value wins over typed text for that field. A compact legend explains each symbol, and typing `#` or `!` offers calendar and task/event suggestions inline. The same control powers the existing task-view inputs on every screen size and the mobile **+** sheet, which also offers quick add from the calendar.
- The narrow toolbar is simplified: the view dropdown is gone, controls meet a 40px touch height, and the title keeps its full text.
- Touch scrolling is hard-capped everywhere: the page itself no longer bounces or scrolls, and the sidebar drawer, task lists, all-day overflow row, entry sheet, Settings, dialogs, and menus stop at their ends exactly as the time grid already does, so a drag never overshoots or reaches the page behind it.
- Home Screen installs get safe-area padding, a status bar that follows the active theme, and manifest colours and maskable icons.
- `docs/user-guide.md` documents the mobile layout and the quick-add grammar.

## Capabilities

### New Capabilities

- `quick-entry`: natural-language quick add that parses date, time, duration or end, calendar, kind, repeat, and reminder from one line, highlights the recognised tokens in place, previews the result as chips, and offers field buttons that set each field without the parser; shared by task views and the mobile add sheet.

### Modified Capabilities

- `calendar-view`: narrow-screen Day-only, width-fitted grid; automatic default-view override; floating view switch and add button with scroll auto-hide; simplified narrow toolbar; overscroll containment on every scroller and the page.
- `task-views`: quick-add input delegates to `quick-entry` and may create dated, timed, repeating tasks and events, not only titles.
- `app-theming`: browser and Home Screen chrome follow the active theme; safe-area insets are respected.

## Impact

- `src/routes/_components/AppShell.svelte`: `narrowScreen` drives a forced `day` view and remembers the wide-screen mode; grid CSS below 760px drops `min-width: 520px` and uses `minmax(0, 1fr)`; new `MobileDock.svelte` (pill + add) with scroll-direction auto-hide; add sheet; quick-add request accepts a parsed draft.
- `src/routes/_components/CalendarToolbar.svelte` and `CalendarSidebar.svelte`: hide the view dropdown and sidebar switch on narrow screens; taller narrow controls.
- New `src/lib/calendar/quick-entry/` parser (tokenizer, date/time/duration/recurrence/reminder/calendar rules, preview model with token ranges) with unit tests; a `QuickEntryField.svelte` with in-place token highlighting, chips, and field buttons reusing `RepeatMenu`, `ReminderMenu`, the editor's calendar select, and native date/time inputs; `src/lib/calendar/tasks/context.ts` `QuickAddRequest` becomes a parsed draft; `TaskListView.svelte` uses the field.
- `src/app.html`, `static/manifest.webmanifest`, `src/app.css`, and the theme application code: `viewport-fit=cover`, `env(safe-area-inset-*)`, `theme-color` meta synced to the theme, manifest `theme_color`/`background_color`, 192/512px maskable icons; `html`/`body` fixed to the viewport with `overscroll-behavior: none`, and `overscroll-behavior: none` on `.sidebar-shell`, `.calendar-panel`, `.all-day-grid`, `.entry-panel`, and the Settings, dialog, and menu scrollers.
- Browser tests at 390×844 for the fitted grid, the pill, auto-hide, the add sheet, and parsed quick add; unit tests for the parser; `docs/user-guide.md`.
