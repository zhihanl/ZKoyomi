# Spec Delta

## ADDED Requirements

### Requirement: Change-driven Google traffic

Scheduled runs SHALL re-read the CalDAV task calendar every minute and SHALL make no Google requests while it is unchanged since the last full reconciliation and that reconciliation is younger than the configured interval. Calendar identities SHALL be resolved once per source configuration. Skipped runs SHALL still count as successful syncs.

#### Scenario: Quiet calendar

- **WHEN** no task changed since the last full reconciliation and the interval has not elapsed
- **THEN** the scheduled run makes no Google requests and updates the connection's last successful sync

#### Scenario: Task changed

- **WHEN** any task in the CalDAV calendar changes
- **THEN** the next scheduled run lists the connection's Google events and writes only the events that differ

#### Scenario: Interval elapsed

- **WHEN** the configured interval has passed since the last full reconciliation
- **THEN** the next scheduled run reconciles fully even though CalDAV is unchanged

#### Scenario: Manual sync

- **WHEN** the user activates Sync now
- **THEN** the run reconciles fully regardless of the interval

### Requirement: Unsynced task details

Each sync issue SHALL identify every affected task with its title when known, its UID (or the resource URL when the resource could not be read), and the reason it was not mirrored. The connection card SHALL show these details under the issue, the task-sync API SHALL return them, and the server log SHALL record each task when it first becomes unsynced and when it syncs again.

#### Scenario: Inspect an unsupported task

- **WHEN** a recurring task without a start and a task with both a due time and a duration are in a mirrored calendar
- **THEN** the connection card's "Unsupported item or schedule" issue expands to list each task's title, UID, and reason (for example "Recurring task has no start")

#### Scenario: Inspect an undated task

- **WHEN** a task has neither a start nor a due date
- **THEN** the "Task has no schedule" issue lists that task's title and UID with the reason "Task has neither a start nor a due date"

#### Scenario: Unreadable resource

- **WHEN** a CalDAV resource cannot be parsed
- **THEN** the issue names the resource URL and the parse failure

#### Scenario: Logged once

- **WHEN** the same task remains unsynced across consecutive runs
- **THEN** it is logged on the run where it first appears and again only when it clears, not on every run

### Requirement: Configurable reconciliation interval

The full-reconciliation interval SHALL be configurable in Settings -> Sync as a whole number of minutes from 1 to 1440, defaulting to 15, and SHALL apply to every connection.

#### Scenario: Change the interval

- **WHEN** the user saves a new interval in Settings
- **THEN** subsequent scheduled runs use it and the saved value is shown after reload

#### Scenario: Invalid interval

- **WHEN** the user enters 0, a fraction, or more than 1440
- **THEN** the value is rejected with an explanation and the previous interval stays in effect

## MODIFIED Requirements

### Requirement: Google edits are overwritten

The sync SHALL restore the managed fields of mirrored events (title, description, location, schedule, status, and reminders) to match their tasks on every full reconciliation, and SHALL recreate mirrored events deleted in Google. A full reconciliation SHALL happen whenever the CalDAV calendar changed, whenever the configured reconciliation interval has elapsed, and on every manual Sync now. Other Google event fields SHALL be preserved.

#### Scenario: Move a mirrored event in Google

- **WHEN** the user changes the time of a mirrored event in Google
- **THEN** the next full reconciliation restores the task's time in Google and the task is unchanged

#### Scenario: Change the prefix in Google

- **WHEN** the user changes a mirrored event's prefix from ⬜ to ✅ in Google
- **THEN** the task's state is unchanged and the next full reconciliation restores ⬜

#### Scenario: Delete a mirrored event in Google

- **WHEN** the user deletes a mirrored event in Google while its task still exists
- **THEN** the next full reconciliation recreates the event

#### Scenario: Change reminders in Google

- **WHEN** the user adds or removes a reminder on a mirrored event in Google
- **THEN** the next full reconciliation restores the task's reminders on the event and the task is unchanged

#### Scenario: Preserve Google-only fields

- **WHEN** a mirrored event's colour is changed in Google and its task later changes
- **THEN** the sync updates the managed fields and keeps the colour

### Requirement: State prefixes and managed note

Mirrored event titles SHALL start with exactly one state prefix followed by a space and the task title: ⬜ for NEEDS-ACTION, 🔄 for IN-PROCESS, and ✅ for COMPLETED. A CANCELLED task or occurrence SHALL have no mirrored event: cancelling deletes its event and reopening recreates it. Mirrored event descriptions SHALL contain the task description, if any, followed by a note that the event is managed by ZKoyomi and should be edited as a task.

#### Scenario: Complete a task

- **WHEN** a mirrored task becomes COMPLETED in CalDAV
- **THEN** its event title changes from ⬜ to ✅ and the rest of the title is the task title

#### Scenario: Cancel a task

- **WHEN** a mirrored task becomes CANCELLED in CalDAV
- **THEN** its Google event is deleted on the next sync and no issue is reported, and setting the task back to NEEDS-ACTION recreates the event with ⬜

#### Scenario: Task without description

- **WHEN** a task without a description is mirrored
- **THEN** its event description contains only the managed note
