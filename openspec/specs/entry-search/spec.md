# entry-search Specification

## Purpose

TBD - created by archiving change add-entry-search. Update Purpose after archive.

## Requirements

### Requirement: Search dialog

Calendar view SHALL provide a search button beside the date navigation controls and a `/` shortcut, each opening a modal search dialog with a text field, an `esc` hint, and an Entries results list. Opening SHALL focus the field; Escape, the backdrop, or selecting a result SHALL close the dialog and return focus to the search button. The shortcut SHALL follow existing single-key shortcut rules and SHALL be inactive while typing in a field or in task views.

#### Scenario: Open from the toolbar

- **WHEN** the user activates the search button
- **THEN** the dialog opens with focus in an empty search field and no results

#### Scenario: Open by shortcut

- **WHEN** the user presses `/` outside a text field in Calendar view
- **THEN** the search dialog opens

#### Scenario: Shortcut while typing

- **WHEN** focus is in a text field and the user types `/`
- **THEN** the character is entered and the dialog does not open

#### Scenario: Close with Escape

- **WHEN** the dialog is open and the user presses Escape
- **THEN** the dialog closes and focus returns to the search button

### Requirement: Title search across calendars

The system SHALL search entry titles case-insensitively by substring across all enabled calendars and all time, including calendars hidden on the grid and undated tasks, and SHALL update results as the user types. Whitespace-only queries SHALL show no results. Each recurring series SHALL appear once. A query that fails for one calendar SHALL still show results from the others with a notice. The dialog SHALL show loading and empty states and SHALL cap the list with a hint to refine the query.

#### Scenario: Matching entries across years

- **WHEN** the user types `dental`
- **THEN** every event and task whose title contains `dental` in any letter case is listed, regardless of its date or the calendar's grid visibility

#### Scenario: Recurring series

- **WHEN** a weekly event series matches the query
- **THEN** it appears as a single row

#### Scenario: Partial provider failure

- **WHEN** one calendar's provider rejects the search
- **THEN** matching entries from the other calendars are shown with a notice that some calendars could not be searched

#### Scenario: No matches

- **WHEN** no titles match the query
- **THEN** the dialog reports that nothing matched

### Requirement: Result rows

Each row SHALL show the entry's title and, for dated entries, its date and time in the display time zone, using the next upcoming occurrence for a recurring series or its last occurrence when the series has ended. Events SHALL show a calendar-colored dot; tasks SHALL show the calendar-colored completion checkbox used on the grid and in task lists, and completed tasks SHALL be muted and struck through.

#### Scenario: Event and task rows

- **WHEN** results include an event and an open task
- **THEN** the event row shows a dot in its calendar color and the task row shows an unchecked checkbox bordered in its calendar color

#### Scenario: Recurring row date

- **WHEN** a matching daily series has future occurrences
- **THEN** its row shows the date and time of the next occurrence on or after now

#### Scenario: Completed task row

- **WHEN** a matching task is completed
- **THEN** its row shows a checked colored checkbox and a struck-through title

### Requirement: Result ordering

Undated tasks SHALL be listed first, then dated entries newest first, with ties broken by title.

#### Scenario: Mixed results

- **WHEN** results include an undated task, an event in 2027, and a task due in 2025
- **THEN** the undated task is listed first with no date, then the 2027 event, then the 2025 task

### Requirement: Complete a task from search results

Checking or unchecking a task's checkbox in the results SHALL toggle its completion through the same path as the grid and task lists, update the row in place, and keep the dialog open without navigating. Read-only tasks SHALL have a disabled checkbox.

#### Scenario: Complete from results

- **WHEN** the user checks an open task in the results
- **THEN** the task is saved as completed, the row becomes struck through, and the dialog remains open

#### Scenario: Read-only task

- **WHEN** a matching task belongs to a read-only calendar
- **THEN** its checkbox is disabled and activating the row still navigates

### Requirement: Navigate to a result

Activating a dated result SHALL close the dialog, focus the calendar on the entry's date in the current view mode with the entry scrolled into view, and open its entry editor. For a recurring series the target SHALL be the occurrence shown in the row. Activating an undated task SHALL navigate to the Inbox task view with the task in view and its editor open. Rows SHALL be navigable with arrow keys and activated with Enter.

#### Scenario: Open a dated entry

- **WHEN** the user activates an event dated in another year while in week view
- **THEN** the grid shows the week containing that event in week view, the event is visible, and its editor is open

#### Scenario: Open an undated task

- **WHEN** the user activates a task with no start or due value
- **THEN** the Inbox task view is shown with the task row visible and its editor open

#### Scenario: Keyboard selection

- **WHEN** the user presses Down then Enter in the results
- **THEN** the second row is activated as if clicked
