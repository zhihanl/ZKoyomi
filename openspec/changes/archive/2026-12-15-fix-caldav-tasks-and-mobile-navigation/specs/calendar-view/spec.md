## ADDED Requirements

### Requirement: Swipe navigation on the time grid

On touchscreens the system SHALL move to the next range when the user swipes the time grid leftwards and to the previous range when they swipe rightwards, using the same step as the toolbar arrows. A swipe SHALL be recognised only after a short dead zone and only when horizontal travel dominates vertical travel; once recognised it SHALL NOT scroll the grid vertically and SHALL navigate exactly once. One-finger vertical scrolling, two-finger pinch zoom, an armed long press, and an active drag edit SHALL NOT trigger navigation.

#### Scenario: Swipe to the next day

- **WHEN** the user swipes one finger leftwards across the time grid in Day view
- **THEN** the grid and heading show the following day and the grid did not also scroll vertically

#### Scenario: Swipe to the previous range in week view

- **WHEN** the user swipes rightwards on a touchscreen in Week view
- **THEN** the view shows the preceding week

#### Scenario: Vertical scroll is not a swipe

- **WHEN** the user drags one finger mostly up or down with only slight sideways drift
- **THEN** the grid scrolls vertically and the focused date is unchanged

#### Scenario: One navigation per gesture

- **WHEN** a finger keeps travelling sideways after a swipe has navigated
- **THEN** no further navigation happens until the finger lifts

#### Scenario: Pinch and edits win

- **WHEN** a second finger joins, a long press has armed an edit, or a drag edit is active
- **THEN** sideways movement neither navigates nor cancels the pinch or edit

### Requirement: Page zoom is locked outside the time grid

The application page SHALL stay at scale 1: pinching or double-tapping anywhere outside the time grid SHALL NOT magnify the page, and focusing a text field SHALL NOT magnify the page on iOS. Two-finger pinch on the time grid SHALL continue to resize hour rows. Operating-system text scaling SHALL remain effective.

#### Scenario: Pinch the toolbar or a task list

- **WHEN** the user pinches on the toolbar, a task list, Settings, or the entry editor on a touchscreen
- **THEN** the visual viewport scale stays at 1

#### Scenario: Pinch the time grid

- **WHEN** the user pinches on the time grid
- **THEN** hour rows resize as before and the visual viewport scale stays at 1

#### Scenario: Focus a field in the entry editor on iOS

- **WHEN** the user focuses the title field of the entry editor in Safari or the Home Screen app
- **THEN** the page does not zoom in

### Requirement: Raw entry data

While the Show raw entry data preference is on, the entry editor SHALL offer a collapsed Raw data disclosure for every saved entry. Opening it SHALL load the provider's stored representation on demand — the complete iCalendar object for CalDAV entries or the event resource JSON for Google entries — show it verbatim in a scrollable monospace block with its content type and version tag, offer a Copy button, and report a load failure inside the disclosure. Drafts SHALL have no Raw data disclosure, and the disclosure SHALL NOT appear while the preference is off.

#### Scenario: Inspect a CalDAV task

- **WHEN** the preference is on and the user opens Raw data for a CalDAV task
- **THEN** the full VCALENDAR text including its VTODO, RRULE, and any overrides is shown exactly as stored, and Copy places that text on the clipboard

#### Scenario: Inspect a Google event

- **WHEN** the preference is on and the user opens Raw data for a Google event
- **THEN** the event's JSON resource is shown pretty-printed

#### Scenario: Preference off

- **WHEN** the preference is off or the editor shows an unsaved draft
- **THEN** no Raw data disclosure is present and no source request is made

#### Scenario: Provider unavailable

- **WHEN** loading the source fails
- **THEN** the disclosure shows the error message and the rest of the editor remains usable

## MODIFIED Requirements

### Requirement: Date navigation

The system SHALL let the user move to the previous or next range, jump to today, and switch between week, three-day, and day views using an accessible toolbar dropdown, and SHALL show a search button beside the date navigation controls that opens the entry search dialog. Existing keyboard shortcuts SHALL remain functional and `/` SHALL open search. Previous/next navigation SHALL advance by 7 calendar days in week view and by 1 calendar day in three-day and day views, so the three-day view slides one day at a time.

#### Scenario: Next week by keyboard

- **WHEN** the user presses the Right arrow key in week view
- **THEN** the view shows the following week

#### Scenario: Go to today

- **WHEN** the user presses T
- **THEN** the view shows the range containing today
- **AND** the selected view mode is preserved

#### Scenario: Shortcuts ignored while typing

- **WHEN** focus is in a text field and the user types T
- **THEN** the view does not navigate

#### Scenario: Select a view from the dropdown

- **WHEN** the user opens the Calendar view dropdown
- **THEN** it offers Day, 3 days, and Week and indicates the current selection
- **AND** choosing an option updates the grid and heading without changing the focused date
- **AND** separate Week and Day toggle buttons are no longer shown

#### Scenario: Navigate a three-day range

- **WHEN** the user activates Next range or Previous range, or the corresponding navigation shortcut, in three-day view
- **THEN** the focused date advances or retreats by one calendar day and the grid and heading show the resulting three days

#### Scenario: Today in three-day view

- **WHEN** the user activates Today in three-day view
- **THEN** the grid shows today and the next two calendar dates and the dropdown still selects 3 days

#### Scenario: Keyboard and narrow-screen view selection

- **WHEN** the user operates the view dropdown using a keyboard or on a narrow screen
- **THEN** all three options remain available, the selected option is exposed accessibly, and native selection keys do not trigger calendar navigation

#### Scenario: View dropdown fits its label

- **WHEN** the view dropdown shows Day, 3 days, or Week in any browser, operating system, font, or zoom level
- **THEN** the full current label and a consistent chevron are visible inside the control, the label is never clipped or truncated, the control keeps the 28px toolbar control height, and its width is the same for every option

#### Scenario: Focused or open dropdown stays in place

- **WHEN** the view dropdown receives focus, shows its focus ring, or is opened with the mouse or keyboard
- **THEN** the label remains inside the control at its toolbar position and is not displaced below the toolbar or separated from its chevron

#### Scenario: Search button

- **WHEN** Calendar view is shown
- **THEN** a search button with a magnifying glass icon appears beside the date navigation controls, styled like the other toolbar controls, and activating it opens the search dialog

### Requirement: Task placement on the calendar

The system SHALL place CalDAV tasks on the calendar according to their date fields: tasks with a start date-time render as blocks, tasks with only a due date-time render as a block ending at the due time with the default task length, date-only tasks render in the all-day row, and undated tasks are not shown on the grid but remain available to task views. Recurring tasks SHALL render each occurrence in the visible range regardless of how the CalDAV server evaluates time-range filters for VTODO components: occurrence expansion and range filtering for tasks SHALL happen in the app, not on the server.

#### Scenario: Task with start and due date-times

- **WHEN** a task has DTSTART 14:00 and DUE 15:00
- **THEN** it renders as a block from 14:00 to 15:00

#### Scenario: Task with start and duration

- **WHEN** a task has DTSTART 14:00 and DURATION 45 minutes
- **THEN** it renders as a block from 14:00 to 14:45

#### Scenario: Task with only a start date-time

- **WHEN** a task has DTSTART 14:00 and no DUE or DURATION
- **THEN** it renders as a block from 14:00 lasting the default task length

#### Scenario: Task with only a due date-time

- **WHEN** a task has DUE Friday 17:00 and no DTSTART, and the default task length is 30 minutes
- **THEN** it renders as a block from 16:30 to 17:00 on Friday

#### Scenario: Date-only task

- **WHEN** a task's start or due value is a date without a time
- **THEN** it renders in the all-day row on that date

#### Scenario: Undated task

- **WHEN** a task has no start or due value
- **THEN** it is not shown on the calendar
- **AND** it is retained and shown in the Inbox task view

#### Scenario: Recurring task

- **WHEN** a task repeats daily and the week view is shown
- **THEN** one occurrence renders on each day of the visible week, and completing one occurrence does not complete the others

#### Scenario: Recurring task on a server that matches only the master

- **WHEN** a weekly task started six weeks ago on a CalDAV server whose VTODO time-range filter ignores RRULE, and the current week is shown
- **THEN** this week's occurrence still renders on the grid, matching what the task views and any mirrored Google events show

### Requirement: Application view switch

The sidebar SHALL show a joined Calendar/Tasks control that switches between the calendar grid and the task views and identifies the current view, except on narrow screens where the same control is provided by the floating dock instead. Calendar SHALL show the calendar sidebar content and grid at `/`; Tasks SHALL show the task sidebar and the most recently used task view, defaulting to Today. When the Startup screen preference names a task view, opening the app at `/` without a date or settings deep link SHALL show that task view instead of the calendar, replacing the history entry so Back leaves the app rather than returning to the calendar; the Calendar segment SHALL still return to the grid afterwards.

#### Scenario: Switch to tasks

- **WHEN** the user activates Tasks while the calendar grid is shown
- **THEN** the task sidebar and Today view replace the calendar sidebar content and grid, and Tasks is identified as current

#### Scenario: Return to the calendar

- **WHEN** the user activates Calendar from a task view
- **THEN** the calendar sidebar content and grid return with the previously displayed date, view mode, zoom, and calendar visibility unchanged

#### Scenario: Keyboard operation

- **WHEN** the user operates the view switch by keyboard
- **THEN** both segments are focusable, show visible focus, and expose which view is current

#### Scenario: One switch per layout

- **WHEN** the screen is narrow
- **THEN** the sidebar drawer shows no Calendar/Tasks control and the dock shows it; at wide widths the reverse holds

#### Scenario: Open on the Today task view

- **WHEN** Startup screen is Today and the app is opened at `/`
- **THEN** the Today task view is shown with Tasks current, the address is `/tasks/today`, and activating Calendar then shows the grid

#### Scenario: Notification link overrides the startup screen

- **WHEN** Startup screen is Inbox and the app is opened from a reminder link carrying a `date` query
- **THEN** the calendar grid opens on that date
