# Spec Delta

## ADDED Requirements

### Requirement: Recurring task indicators

Recurring task rows SHALL show the same accessible repeat symbol used by the calendar and editor in every task-list section, including Overdue and Completed. Read-only rows SHALL retain the indicator. Non-recurring rows SHALL not show it. Activating a recurring row SHALL open an editor that identifies its series recurrence.

#### Scenario: Daily and calendar lists

- **WHEN** a recurring task appears in Today, Tomorrow, or a calendar task list
- **THEN** its row shows the recurring indicator without obscuring the title, schedule, or completion control

#### Scenario: Overdue and completed occurrences

- **WHEN** a recurring task appears in Overdue or an expanded Completed section, including older loaded history
- **THEN** its row retains the recurring indicator in both themes

#### Scenario: Read-only and non-recurring rows

- **WHEN** a task list contains a read-only recurring task and a non-recurring task
- **THEN** only the recurring task has the repeat indicator and the read-only completion control remains disabled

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
