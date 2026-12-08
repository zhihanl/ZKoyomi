## MODIFIED Requirements

### Requirement: Task view navigation
Tasks SHALL show Inbox, Today, Tomorrow, a divider, then enabled task-capable calendar links in shared custom order: headingless ungrouped calendars followed by collapsible groups, not connections. Names, colors, and actions SHALL match Calendar mode. Activating a name SHALL navigate and identify the current view, not toggle visibility. Grid visibility SHALL NOT affect task inclusion. Add group SHALL remain available at the bottom.

#### Scenario: Open the task sidebar
- **WHEN** the user activates Tasks in the sidebar view switch
- **THEN** the sidebar below the switch shows Inbox, Today, Tomorrow, a divider, and each enabled task-capable calendar with its effective color and name in the shared group order
- **AND** calendars without task support and calendar visibility checkboxes are not shown
- **AND** empty custom groups remain available as drop targets

#### Scenario: Select a task view
- **WHEN** the user activates Today in the task sidebar
- **THEN** the main content shows the Today view and Today is identified as current

#### Scenario: Calendar hidden on the grid
- **WHEN** an enabled task-capable calendar is hidden in the calendar view
- **THEN** it remains available in the task sidebar with a faded name and dot and a crossed-out eye, and its tasks still appear in task views
- **AND** a collapsed containing group can be expanded to reach its link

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
- **WHEN** the user moves a task calendar within or between groups in Tasks
- **THEN** Calendar mode reflects the same saved placement
- **AND** calendars omitted from the task sidebar retain their membership and relative order

#### Scenario: Separate navigation and row actions
- **WHEN** the user activates a calendar's eye or overflow button in Tasks
- **THEN** the requested visibility action or menu occurs without navigating or closing the narrow-screen drawer
- **AND** activating its name still navigates without changing grid visibility
