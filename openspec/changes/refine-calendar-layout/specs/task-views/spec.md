# Spec Delta

## MODIFIED Requirements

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
