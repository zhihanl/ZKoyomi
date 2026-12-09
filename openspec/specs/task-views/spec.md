# task-views Specification

## Purpose

Provide task-focused lists — Inbox, Today, Tomorrow, and per-calendar lists — for reviewing, completing, and adding CalDAV tasks independently of the calendar grid.

## Requirements

### Requirement: Task view navigation
Tasks SHALL show Inbox, Today, Tomorrow, a divider, then every enabled task-capable calendar as one flat list in the saved task sidebar order, without group headers, collapse controls, or Add group. Names, colors, and per-calendar actions SHALL match Calendar mode. Activating a name SHALL navigate and identify the current view, not toggle visibility. Grid visibility SHALL NOT affect task inclusion.

#### Scenario: Open the task sidebar
- **WHEN** the user activates Tasks in the sidebar view switch
- **THEN** the sidebar below the switch shows Inbox, Today, Tomorrow, a divider, and each enabled task-capable calendar with its effective color and name in one flat list
- **AND** calendars without task support, calendar visibility checkboxes, group headers, and Add group are not shown

#### Scenario: Grouped calendars listed flat
- **WHEN** task-capable calendars belong to different groups or to no group in Calendar mode
- **THEN** Tasks lists them one after another without headings, and an empty group is not represented at all

#### Scenario: Select a task view
- **WHEN** the user activates Today in the task sidebar
- **THEN** the main content shows the Today view and Today is identified as current

#### Scenario: Calendar hidden on the grid
- **WHEN** an enabled task-capable calendar is hidden in the calendar view
- **THEN** it remains available in the task sidebar with a faded name and dot and a crossed-out eye, and its tasks still appear in task views

#### Scenario: Calendar disabled in Sources
- **WHEN** a task-capable calendar is disabled in Sources
- **THEN** it is not listed in the task sidebar and its tasks do not appear in task views

#### Scenario: Select a task view in the narrow-screen drawer
- **WHEN** the user selects a task view from the open narrow-screen drawer
- **THEN** the drawer closes and the selected task view is shown

#### Scenario: No task-capable calendars
- **WHEN** no enabled connected calendar supports tasks
- **THEN** the task views explain that no task lists are available and offer no quick-add

#### Scenario: Reorder from Tasks
- **WHEN** the user moves a task calendar in Tasks
- **THEN** only the saved task sidebar order changes; Calendar mode's groups, members, and order are unchanged

#### Scenario: Separate navigation and row actions
- **WHEN** the user activates a calendar's eye or overflow button in Tasks
- **THEN** the requested visibility action or menu occurs without navigating or closing the narrow-screen drawer
- **AND** activating its name still navigates without changing grid visibility

### Requirement: Addressable task routes
Task views SHALL be addressable at `/tasks/inbox`, `/tasks/today`, `/tasks/tomorrow`, and `/tasks/calendar/<calendar id>`, and `/tasks` SHALL open Today. Selecting a view SHALL update the URL, and browser back and forward SHALL restore the corresponding view.

#### Scenario: Load a task view directly
- **WHEN** the user opens `/tasks/inbox`
- **THEN** Tasks is current in the view switch and the Inbox view is shown

#### Scenario: Browser history
- **WHEN** the user moves from Today to a calendar list and presses browser back
- **THEN** the Today view is shown and identified as current

#### Scenario: Unknown task calendar
- **WHEN** the user opens a task calendar route for a calendar that does not exist or does not support tasks
- **THEN** the view reports that the task list was not found and the task sidebar remains usable

### Requirement: Inbox view
The Inbox view SHALL list every open task without a start or due value from all enabled task-capable calendars.

#### Scenario: Undated task in Inbox
- **WHEN** an enabled task-capable calendar contains an open task with no start or due value
- **THEN** the task appears in Inbox with its calendar color

#### Scenario: Dated task excluded from Inbox
- **WHEN** an open task has a due date
- **THEN** it does not appear in Inbox

### Requirement: Today view
The Today view SHALL list open tasks scheduled for the current date in the display time zone: tasks due today, or starting today when they have no due value. Tasks already overdue SHALL appear only in the Overdue section.

#### Scenario: Task due later today
- **WHEN** an open task is due today at 16:00 and the current time is 10:00
- **THEN** it appears in the Today list

#### Scenario: Task with only a start today
- **WHEN** an open task starts today at 09:00 and has no due value
- **THEN** it is scheduled for today

#### Scenario: Task starting today but due later
- **WHEN** an open task starts today and is due on a later date
- **THEN** it does not appear in Today

### Requirement: Overdue tasks
A timed open task SHALL be overdue once its due time, or its start time when it has no due value, has passed. A date-only open task SHALL be overdue once its date has ended in the display time zone. Today SHALL show overdue tasks in a collapsible Overdue section above today's tasks, ordered oldest first, and SHALL hide the section when nothing is overdue.

#### Scenario: Timed task passes its due time
- **WHEN** an open task is due today at 14:00 and the current time reaches 14:00 while Today is shown
- **THEN** the task moves from the Today list to the Overdue section without a reload

#### Scenario: Date-only task due today
- **WHEN** an open date-only task is due today
- **THEN** it remains in the Today list until the date ends

#### Scenario: Collapse overdue tasks
- **WHEN** the user collapses the Overdue section
- **THEN** its tasks are hidden, its header still shows the overdue count, and its expanded state is exposed accessibly

#### Scenario: Task overdue from an earlier day
- **WHEN** an open task was due three days ago
- **THEN** it appears in the Overdue section with its due date shown

### Requirement: Tomorrow view
The Tomorrow view SHALL list open tasks scheduled for the next date using the same scheduling rule as Today, without an Overdue section.

#### Scenario: Task due tomorrow
- **WHEN** an open task is due tomorrow at 10:00
- **THEN** it appears in Tomorrow and not in Today

### Requirement: Chronological task ordering
Today and Tomorrow SHALL list date-only tasks first, then timed tasks by scheduled time, breaking ties by title. Timed tasks SHALL show their time in the display time zone.

#### Scenario: Mixed task order
- **WHEN** today has a date-only task, a task due at 16:00, and a task due at 09:30
- **THEN** the list shows the date-only task, then the 09:30 task, then the 16:00 task

### Requirement: Calendar task list
A calendar's task view SHALL list that calendar's open tasks in sections: undated tasks first, then one section per scheduled date in ascending order. Overdue tasks SHALL be marked as overdue.

#### Scenario: Grouped calendar list
- **WHEN** a calendar has an undated task and tasks due today and next Monday
- **THEN** the view shows the undated section first, followed by today's and next Monday's sections

### Requirement: Completed tasks section
Today, Tomorrow, and calendar task views SHALL end with a Completed section that is collapsed by default and shows its count. Today and Tomorrow SHALL include completed tasks scheduled for that date. Calendar views SHALL include that calendar's tasks completed in the last 30 days, newest first.

#### Scenario: Expand completed tasks
- **WHEN** the user expands the Completed section in Today
- **THEN** today's completed tasks appear muted and struck through with checked completion controls

#### Scenario: Complete a task in a list
- **WHEN** the user checks an open task in a task view
- **THEN** the task moves into the Completed section immediately and the count updates

#### Scenario: Reopen a completed task
- **WHEN** the user unchecks a task in the Completed section
- **THEN** the task returns to its open section

### Requirement: Older completed history
In a calendar task view, when the user scrolls to the end of an expanded Completed section, the system SHALL load the next older page of completed tasks until none remain. A failed page load SHALL show an inline retry without removing loaded tasks.

#### Scenario: Load older completed tasks
- **WHEN** the expanded Completed section has been scrolled to its end and older completed tasks exist
- **THEN** the next older page is appended in completion order

#### Scenario: End of history
- **WHEN** no older completed tasks remain
- **THEN** no further loading is attempted

#### Scenario: History load fails
- **WHEN** loading an older page fails
- **THEN** a retry control appears and already loaded completed tasks remain visible

### Requirement: Task count badges
Inbox, Today, and Tomorrow SHALL show the number of open tasks in each view, hiding a zero count. Today's count SHALL include overdue tasks, and SHALL be visually emphasized when any task is overdue.

#### Scenario: Overdue badge
- **WHEN** there are two overdue tasks and three tasks for today
- **THEN** Today's badge shows 5 with overdue emphasis and an accessible description

### Requirement: Task list interaction
Each task row SHALL show a completion checkbox, title, calendar color, and its date or time where relevant. The checkbox SHALL use the same calendar-colored styling as task blocks on the calendar grid: a rounded box bordered in the calendar color that fills with the calendar color and a check mark when completed. The checkbox and dot SHALL centre on the title's first line of text. Activating a row SHALL open the entry editor for that task. Read-only tasks SHALL NOT offer editable controls.

#### Scenario: Edit from a task list
- **WHEN** the user activates a task row
- **THEN** the entry editor opens anchored to that row and saved changes are reflected in every task view

#### Scenario: Read-only task row
- **WHEN** a task belongs to a read-only calendar
- **THEN** its completion control is disabled and the editor does not permit changes

#### Scenario: Colored completion checkbox
- **WHEN** an open task from a calendar with a custom color appears in a task list
- **THEN** its checkbox border uses that calendar's color, and checking it fills the box with the same color and a check mark, matching the task's appearance on the calendar grid

#### Scenario: Checkbox centred on the title line
- **WHEN** a task row is shown at desktop width, including a title that starts with an emoji
- **THEN** the checkbox's vertical centre matches the vertical centre of the title's first line of text within one pixel in Chromium, Firefox, and WebKit

#### Scenario: Wrapped title or date
- **WHEN** a long title or date text wraps onto a second line
- **THEN** the checkbox and the calendar dot stay level with the first line instead of moving to the middle of the taller row

### Requirement: Quick-add task
Each task view with a writable destination SHALL show a quick-add input at the top that accepts natural-language quick entry as specified by `quick-entry`, with its preview beneath. The view SHALL supply the defaults: kind task; undated from Inbox and calendar views, date-only on the view's date from Today and Tomorrow; the viewed calendar in calendar views and the default task calendar elsewhere. Clauses in the text SHALL override those defaults.

#### Scenario: Add to Inbox
- **WHEN** the user types a title in Inbox quick-add and presses Enter
- **THEN** an undated task is created in the default task calendar, appears in Inbox, and the input clears and stays focused

#### Scenario: Add to Tomorrow
- **WHEN** the user submits a title from Tomorrow quick-add
- **THEN** a date-only task due tomorrow is created and appears in Tomorrow

#### Scenario: Add to a calendar list
- **WHEN** the user submits a title from a calendar task view
- **THEN** an undated task is created in that calendar

#### Scenario: Override the view's defaults
- **WHEN** the user submits `Dentist tomorrow 3pm #Personal` from Inbox
- **THEN** a task starting at 15:00 tomorrow is created in the Personal calendar and Inbox no longer lists it

#### Scenario: Quick-add failure
- **WHEN** the provider rejects a quick-added task
- **THEN** the task is not shown, an error is reported, and the typed text is restored

#### Scenario: Read-only calendar list
- **WHEN** the viewed calendar is read-only
- **THEN** quick-add is not offered

### Requirement: Recurring tasks in task views
Today and Tomorrow SHALL show each recurring task occurrence scheduled for that date. The Overdue section SHALL show only the most recent missed occurrence of each recurring series. Calendar task lists SHALL show one entry per series: its most recent missed occurrence when overdue, otherwise its next open occurrence.

#### Scenario: Daily recurring task
- **WHEN** a daily task series has an occurrence each day
- **THEN** one occurrence appears in Today and one in Tomorrow

#### Scenario: Missed recurring occurrences
- **WHEN** a daily recurring task has open occurrences from the past five days
- **THEN** Overdue shows only the most recent missed occurrence of that series

#### Scenario: Recurring task in a calendar list
- **WHEN** a calendar has a weekly recurring task with no missed occurrences
- **THEN** its task list shows only the next open occurrence of that series

#### Scenario: Complete one occurrence
- **WHEN** the user completes today's occurrence of a daily recurring task
- **THEN** only that occurrence moves to Completed and tomorrow's occurrence remains open

### Requirement: Task views load and refresh
Task views SHALL show loading and error states, and SHALL reflect task creation, edits, completion changes, and deletions made from any view or the calendar grid without a full reload.

#### Scenario: Task list load fails
- **WHEN** tasks cannot be loaded
- **THEN** the view shows an error with a retry control and the sidebar remains usable

#### Scenario: Change on the calendar grid
- **WHEN** the user completes a task on the calendar grid and then opens Today
- **THEN** Today shows the task as completed

### Requirement: Recurring task indicators

Recurring task rows SHALL show the same accessible repeat symbol used by the calendar and editor in every task-list section, including Overdue and Completed. Read-only rows SHALL retain the indicator. Non-recurring rows SHALL not show it. Activating a recurring row SHALL open an editor that identifies its series recurrence. The indicator SHALL be vertically centred with the row's title and sit at the row's right edge, aligned with the calendar dot of rows without an indicator.

#### Scenario: Daily and calendar lists

- **WHEN** a recurring task appears in Today, Tomorrow, or a calendar task list
- **THEN** its row shows the recurring indicator without obscuring the title, schedule, or completion control

#### Scenario: Overdue and completed occurrences

- **WHEN** a recurring task appears in Overdue or an expanded Completed section, including older loaded history
- **THEN** its row retains the recurring indicator in both themes

#### Scenario: Read-only and non-recurring rows

- **WHEN** a task list contains a read-only recurring task and a non-recurring task
- **THEN** only the recurring task has the repeat indicator and the read-only completion control remains disabled

#### Scenario: Indicator alignment

- **WHEN** a recurring task row and a non-recurring task row are listed together
- **THEN** the repeat indicator's vertical centre matches the recurring row's title centre
- **AND** its right edge matches the right edge of the non-recurring row's calendar dot

#### Scenario: Open a recurring task

- **WHEN** the user activates a recurring task row
- **THEN** the editor identifies the series recurrence and offers common repeat editing only when the calendar is writable

### Requirement: Task recurrence changes refresh every view

Successful task recurrence mutations and completion detachment SHALL update task views, counts, completed history, and the grid without a reload. Changes SHALL remove stale occurrences and retain one-per-series grouping. Completing a recurring task SHALL replace it with an independent completed task without a repeat indicator; reopening SHALL keep it independent. This-and-future deletion SHALL retain earlier occurrences and completed history.

#### Scenario: Create a daily CalDAV task

- **WHEN** the user saves a date-only daily CalDAV task beginning today
- **THEN** Today and Tomorrow each show their occurrence, the calendar grid shows occurrences in its visible range, and the calendar task list shows one entry for the series

#### Scenario: Change a repeat from the task editor

- **WHEN** the user changes a daily task to weekly from a task row and saves
- **THEN** task sections and sidebar counts reflect the new schedule and obsolete daily occurrences are removed
- **AND** navigating to the grid shows the updated series without a page reload

#### Scenario: Complete an occurrence after creating recurrence

- **WHEN** the user completes today's occurrence of a newly created recurring CalDAV task
- **THEN** only that occurrence moves to Completed as an independent task with a new identity and no repeat indicator, and future occurrences remain open after refresh
- **AND** the calendar list groups the remaining series separately from the completed task and reopening does not rejoin the series

#### Scenario: Remove recurrence with affected history

- **WHEN** the user confirms recurrence removal that deletes affected task overrides
- **THEN** those deleted occurrences disappear from task sections and already loaded completed history, and the retained single task appears in its appropriate view

#### Scenario: Stop a task series without deleting history

- **WHEN** the user chooses This and future occurrences from a recurring task's editor
- **THEN** selected and later open occurrences disappear from the grid and task lists and sidebar counts update
- **AND** earlier occurrences and completed-task history remain available, including already loaded and older history pages

#### Scenario: Shared editor action scope

- **WHEN** the user saves changed occurrence fields without completing the task, or deletes a recurring task opened from a task row
- **THEN** the same edit or deletion scope prompt used by the grid editor appears
- **AND** completion checkboxes detach only the selected task without a scope prompt, including when the editor also changes other fields

#### Scenario: Detach a task from its series

- **WHEN** the user edits a task from a task row and chooses This occurrence
- **THEN** the selected task is replaced by an independent task with a new identity and no repeat indicator
- **AND** the original series stays grouped separately, other occurrences and completion history are retained, and later edits to the independent task do not offer series actions

### Requirement: Task sidebar order

The task sidebar SHALL keep its own calendar order, saved in the shared presentation so every browser sees the same order, independent of the calendar sidebar's groups. Users SHALL be able to drag a task calendar to a new position with the same drag affordances as the calendar sidebar. A calendar without a saved task position SHALL appear after the ordered calendars in the calendar sidebar's flat order.

#### Scenario: Reorder task calendars

- **WHEN** the user drags a task calendar below another in Tasks and the drop is saved
- **THEN** the task sidebar shows the new order after reload and in another browser
- **AND** the calendar sidebar's groups, members, and order are unchanged

#### Scenario: Calendar sidebar changes do not reorder Tasks

- **WHEN** a calendar is moved between groups or groups are reordered in Calendar mode
- **THEN** the task sidebar order is unchanged

#### Scenario: Newly available task calendar

- **WHEN** an enabled task-capable calendar has no saved task position
- **THEN** it is listed after the calendars with saved positions, in the calendar sidebar's flat order, without changing the saved order

#### Scenario: Cancel a task reorder

- **WHEN** the user cancels a drag or keyboard move in Tasks
- **THEN** the saved task order is unchanged and no navigation or visibility action occurs
