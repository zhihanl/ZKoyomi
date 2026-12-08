## MODIFIED Requirements

### Requirement: Task view navigation
When Tasks is selected, the sidebar SHALL show Inbox, Today, and Tomorrow buttons, a divider, then one link per enabled calendar that supports tasks, grouped by source. Activating an entry SHALL replace the main content with that task view and identify the entry as current. Calendar-grid visibility SHALL NOT affect which enabled calendars are listed.

#### Scenario: Open the task sidebar
- **WHEN** the user activates Tasks in the sidebar view switch
- **THEN** the sidebar below the switch shows Inbox, Today, Tomorrow, a divider, and each enabled task-capable calendar with its color and name
- **AND** calendars without task support and calendar visibility checkboxes are not shown

#### Scenario: Select a task view
- **WHEN** the user activates Today in the task sidebar
- **THEN** the main content shows the Today view and Today is identified as current

#### Scenario: Calendar hidden on the grid
- **WHEN** an enabled task-capable calendar is hidden in the calendar view
- **THEN** it is still listed in the task sidebar and its tasks still appear in task views

#### Scenario: Calendar disabled in Sources
- **WHEN** a task-capable calendar is disabled in Sources
- **THEN** it is not listed in the task sidebar and its tasks do not appear in task views

#### Scenario: Select a task view in the narrow-screen drawer
- **WHEN** the user selects a task view from the open narrow-screen drawer
- **THEN** the drawer closes and the selected task view is shown

#### Scenario: No task-capable calendars
- **WHEN** no enabled connected calendar supports tasks
- **THEN** the task views explain that no task lists are available and offer no quick-add

### Requirement: Inbox view
The Inbox view SHALL list every open task without a start or due value from all enabled task-capable calendars.

#### Scenario: Undated task in Inbox
- **WHEN** an enabled task-capable calendar contains an open task with no start or due value
- **THEN** the task appears in Inbox with its calendar color

#### Scenario: Dated task excluded from Inbox
- **WHEN** an open task has a due date
- **THEN** it does not appear in Inbox
