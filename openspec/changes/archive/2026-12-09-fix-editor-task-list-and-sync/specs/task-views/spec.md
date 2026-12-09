# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
