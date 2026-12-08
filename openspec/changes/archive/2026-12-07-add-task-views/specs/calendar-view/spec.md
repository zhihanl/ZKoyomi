# Calendar View Delta

## ADDED Requirements

### Requirement: Application view switch
The sidebar SHALL show a joined Calendar/Tasks control that switches between the calendar grid and the task views and identifies the current view. Calendar SHALL show the calendar sidebar content and grid at `/`; Tasks SHALL show the task sidebar and the most recently used task view, defaulting to Today.

#### Scenario: Switch to tasks
- **WHEN** the user activates Tasks while the calendar grid is shown
- **THEN** the task sidebar and Today view replace the calendar sidebar content and grid, and Tasks is identified as current

#### Scenario: Return to the calendar
- **WHEN** the user activates Calendar from a task view
- **THEN** the calendar sidebar content and grid return with the previously displayed date, view mode, zoom, and calendar visibility unchanged

#### Scenario: Keyboard operation
- **WHEN** the user operates the view switch by keyboard
- **THEN** both segments are focusable, show visible focus, and expose which view is current

### Requirement: Calendar controls hidden in task views
While a task view is shown, the toolbar SHALL keep the sidebar toggle and Settings, SHALL show the task view's title in place of the date heading, and SHALL hide date navigation, Today, and the view dropdown. Date navigation shortcuts SHALL be inactive, and C SHALL focus the quick-add input when one is offered.

#### Scenario: Toolbar in a task view
- **WHEN** the Tomorrow task view is shown
- **THEN** the toolbar shows the sidebar toggle, the heading Tomorrow, and Settings, without date navigation or the view dropdown

#### Scenario: Shortcuts in a task view
- **WHEN** the user presses the Right arrow key or T outside an input in a task view
- **THEN** the view does not change
- **AND** pressing C focuses quick-add instead of opening a calendar draft

## MODIFIED Requirements

### Requirement: Task placement on the calendar
The system SHALL place CalDAV tasks on the calendar according to their date fields: tasks with a start date-time render as blocks, tasks with only a due date-time render as a block ending at the due time with the default task length, date-only tasks render in the all-day row, and undated tasks are not shown on the grid but remain available to task views. Recurring tasks SHALL render each occurrence in the visible range.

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

### Requirement: Type-appropriate editor fields
The editor SHALL place the calendar or task-list selector at its upper left and the entry type at its upper right. It SHALL show fields relevant to the entry type and supported by the selected provider, and SHALL preserve the entry's type when editing an existing item. Tasks SHALL be able to have no date.

#### Scenario: Switch draft type
- **WHEN** the user switches a new draft between event and task
- **THEN** relevant controls and writable compatible calendars or task lists are shown, and the selected destination is valid for the type

#### Scenario: No compatible destination
- **WHEN** no writable calendar or task list supports the selected type
- **THEN** the editor explains the problem and prevents saving

#### Scenario: Existing task
- **WHEN** the user opens a task
- **THEN** task completion is available and event-only fields are not shown

#### Scenario: Remove a task's date
- **WHEN** the user clears the date of a task in the editor and saves
- **THEN** the task is saved without start or due values, leaves the calendar grid, and appears in Inbox

#### Scenario: Schedule an undated task
- **WHEN** the user opens an undated task and sets a date
- **THEN** the task is saved with that date and appears in the matching calendar and task views

### Requirement: Application page title
Calendar and task pages SHALL use `ZKoyomi` as their browser page and tab title.

#### Scenario: Navigate the calendar
- **WHEN** the user changes the visible date range or calendar view
- **THEN** the browser page title remains exactly `ZKoyomi` and the visible date heading reflects the selected range

#### Scenario: Navigate task views
- **WHEN** the user switches between task views
- **THEN** the browser page title remains exactly `ZKoyomi`

## REMOVED Requirements

### Requirement: Placeholder application view control
**Reason**: The Calendar/Tasks control now switches between working views.
**Migration**: Covered by the Application view switch requirement in this capability and the Task view navigation requirement in `task-views`.
