## MODIFIED Requirements

### Requirement: Task list interaction
Each task row SHALL show a completion checkbox, title, calendar color, and its date or time where relevant. The checkbox SHALL use the same calendar-colored styling as task blocks on the calendar grid: a rounded box bordered in the calendar color that fills with the calendar color and a check mark when completed. Activating a row SHALL open the entry editor for that task. Read-only tasks SHALL NOT offer editable controls.

#### Scenario: Edit from a task list
- **WHEN** the user activates a task row
- **THEN** the entry editor opens anchored to that row and saved changes are reflected in every task view

#### Scenario: Read-only task row
- **WHEN** a task belongs to a read-only calendar
- **THEN** its completion control is disabled and the editor does not permit changes

#### Scenario: Colored completion checkbox
- **WHEN** an open task from a calendar with a custom color appears in a task list
- **THEN** its checkbox border uses that calendar's color, and checking it fills the box with the same color and a check mark, matching the task's appearance on the calendar grid
