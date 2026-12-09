# Spec Delta

## ADDED Requirements

### Requirement: Cancelled tasks are never reported

A CANCELLED task, and a CANCELLED occurrence of a recurring task, SHALL be skipped before its schedule is examined. It SHALL NOT appear in any sync issue, even when its start, due, or duration values would otherwise be unsupported, and its mirrored events SHALL still be deleted as for any cancelled task.

#### Scenario: Cancelled task with an inconsistent schedule

- **WHEN** a mirrored calendar contains a task with STATUS:CANCELLED whose due is not after its start
- **THEN** the run reports no issue for that task, deletes any mirrored event it still has, and syncs the other tasks

#### Scenario: Series cancelled by deleting from its first occurrence

- **WHEN** a recurring task's master was marked CANCELLED because the user deleted the series from its first occurrence, leaving completed exceptions behind
- **THEN** the run reports no issue for that series and its remaining mirrored events are removed

#### Scenario: Cancelled exception in a live series

- **WHEN** one occurrence of a recurring task is CANCELLED with an unsupported schedule and the other occurrences are valid
- **THEN** the valid occurrences are mirrored and the cancelled occurrence is neither mirrored nor reported

## MODIFIED Requirements

### Requirement: Unsynced task details

Each sync issue SHALL identify every affected task with its title when known, its UID (or the resource URL when the resource could not be read), the reason it was not mirrored, and locating details: status, start, due, and duration as written, the occurrence when one is affected, and the resource URL. The connection card SHALL show these details, the task-sync API SHALL return them, and the server log SHALL record them when a task first becomes unsynced and note when it syncs again.

#### Scenario: Inspect an unsupported task

- **WHEN** a recurring task without a start and a task with both a due time and a duration are in a mirrored calendar
- **THEN** the connection card's "Unsupported item or schedule" issue expands to list each task's title, UID, reason (for example "Recurring task has no start"), status, start, due, and duration values, and resource URL

#### Scenario: Inspect an undated task

- **WHEN** a task has neither a start nor a due date
- **THEN** the "Task has no schedule" issue lists that task's title and UID with the reason "Task has neither a start nor a due date", its status, and its resource URL

#### Scenario: Unsupported occurrence

- **WHEN** one occurrence of a recurring task has a due that is not after its start
- **THEN** the issue names the series title and UID, the occurrence's recurrence identifier, and that occurrence's start and due values

#### Scenario: Unreadable resource

- **WHEN** a CalDAV resource cannot be parsed
- **THEN** the issue names the resource URL and the parse failure

#### Scenario: Logged once

- **WHEN** the same task remains unsynced across consecutive runs
- **THEN** it is logged on the run where it first appears, with its status, schedule values, occurrence, and resource URL as `key=value` details, and again only when it clears, not on every run

#### Scenario: Older stored issues

- **WHEN** a connection's saved issues predate the status, schedule, occurrence, and URL fields
- **THEN** the connection card still lists them with title, UID, and reason until the next run replaces them
