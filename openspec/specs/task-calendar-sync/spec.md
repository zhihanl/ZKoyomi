# task-calendar-sync Specification

## Purpose

Mirror CalDAV tasks to Google Calendar events across paired calendars while making sync state and failures visible.

## Requirements

### Requirement: Shared sync connections

Settings SHALL provide a shared task calendar sync section with a separate card for each connection. A connection SHALL pair one enabled CalDAV task-capable calendar with one enabled, writable Google calendar. A Google calendar or normalized CalDAV collection URL SHALL belong to at most one connection, including across source connections.

#### Scenario: Create multiple connections
- **WHEN** a user pairs two distinct CalDAV task calendars with two distinct Google calendars
- **THEN** Settings shows a separate card for each connection and both are saved for all users

#### Scenario: Calendar already paired
- **WHEN** a user attempts to save a connection containing a calendar already used by another connection
- **THEN** the system rejects the save without changing either connection

#### Scenario: Same calendar URL through another source
- **WHEN** a CalDAV calendar with the same normalized collection URL is discovered through another source connection
- **THEN** it cannot be selected for a second sync

#### Scenario: CalDAV URL aliases
- **WHEN** a user configures a CalDAV sync
- **THEN** Settings warns that different URLs for the same calendar cannot be detected automatically

### Requirement: Safe connection management

Creating a connection SHALL require confirmation explaining that scheduled tasks are mirrored to Google one way and that edits to mirrored events in Google are overwritten. Removing a connection SHALL require confirmation, stop it, and retain all remote tasks and events. Concurrent configuration changes SHALL NOT silently overwrite one another.

#### Scenario: Remove a connection
- **WHEN** the user confirms removal of a sync connection
- **THEN** its card disappears and syncing stops without deleting tasks or mirrored events

#### Scenario: Cancel creation
- **WHEN** the user cancels the confirmation before creating a connection
- **THEN** no connection or provider changes are made

#### Scenario: Stale configuration
- **WHEN** another user has changed the sync configuration since it was loaded
- **THEN** a conflicting save is rejected with a refresh-and-retry message

### Requirement: Background sync and health

The server SHALL synchronize each connection automatically while the app server is running, without an open browser. Each card SHALL offer manual sync and show last successful sync, current activity, and actionable errors or unsynced items. Sync attempts SHALL NOT overlap for the same connection.

#### Scenario: External change without an open browser
- **WHEN** a mirrored task is changed in CalDAV while no browser is open and both providers are available
- **THEN** a background sync updates its Google event

#### Scenario: Provider unavailable
- **WHEN** a provider cannot be reached or authorization is revoked
- **THEN** the card reports the failure and the sync retries without reporting success or deleting events

### Requirement: One-way mirroring

Each scheduled non-recurring CalDAV task, and each mirrored occurrence of a recurring task, SHALL have exactly one Google event created and owned by its connection. The sync SHALL NOT modify CalDAV tasks and SHALL NOT read, change, adopt, or delete Google events it does not own.

#### Scenario: New task
- **WHEN** a scheduled task is added to the paired CalDAV calendar
- **THEN** the next sync creates its mirrored Google event

#### Scenario: Existing Google events
- **WHEN** a connection is created for a Google calendar that already contains events
- **THEN** those events are left unchanged and are not linked to tasks

#### Scenario: Restart during a sync write
- **WHEN** the server restarts after creating a mirrored event but before the run completes
- **THEN** the next run finds that event and does not create another

### Requirement: Google edits are overwritten

The sync SHALL restore the managed fields of mirrored events (title, description, location, schedule, status, and reminders) to match their tasks on every run, and SHALL recreate mirrored events deleted in Google. Other Google event fields SHALL be preserved.

#### Scenario: Move a mirrored event in Google
- **WHEN** the user changes the time of a mirrored event in Google
- **THEN** the next sync restores the task's time in Google and the task is unchanged

#### Scenario: Change the prefix in Google
- **WHEN** the user changes a mirrored event's prefix from ⬜ to ✅ in Google
- **THEN** the task's state is unchanged and the next sync restores ⬜

#### Scenario: Delete a mirrored event in Google
- **WHEN** the user deletes a mirrored event in Google while its task still exists
- **THEN** the next sync recreates the event

#### Scenario: Change reminders in Google
- **WHEN** the user adds or removes a reminder on a mirrored event in Google
- **THEN** the next sync restores the task's reminders on the event and the task is unchanged

#### Scenario: Preserve Google-only fields
- **WHEN** a mirrored event's colour is changed in Google and its task later changes
- **THEN** the sync updates the managed fields and keeps the colour

### Requirement: State prefixes and managed note

Mirrored event titles SHALL start with exactly one state prefix followed by a space and the task title: ⬜ for NEEDS-ACTION, 🔄 for IN-PROCESS, ✅ for COMPLETED, and ❌ for CANCELLED. Mirrored event descriptions SHALL contain the task description, if any, followed by a note that the event is managed by ZKoyomi and should be edited as a task.

#### Scenario: Complete a task
- **WHEN** a mirrored task becomes COMPLETED in CalDAV
- **THEN** its event title changes from ⬜ to ✅ and the rest of the title is the task title

#### Scenario: Task without description
- **WHEN** a task without a description is mirrored
- **THEN** its event description contains only the managed note

### Requirement: Schedules

Date-only tasks SHALL become all-day events covering their dates. Timed tasks SHALL keep their start, end, and time zones; start-only and due-only tasks SHALL use the calendar's 30-minute projection.

#### Scenario: Due-only task
- **WHEN** a task has only a timed due value
- **THEN** its event ends at the due time and starts 30 minutes earlier

#### Scenario: Date-only task
- **WHEN** a task has a start date and a due date
- **THEN** its event is all-day from the start date through the due date

### Requirement: Undated tasks

Tasks without a start or due value SHALL have no mirrored event and SHALL be listed as unsynced on their connection card. If a mirrored task becomes undated, its event SHALL be deleted; rescheduling the task SHALL recreate it.

#### Scenario: Create an undated task
- **WHEN** a CalDAV task has neither start nor due
- **THEN** no Google event is created and the task is reported as unsynced

#### Scenario: Remove and restore a schedule
- **WHEN** a mirrored task becomes undated and is later scheduled again
- **THEN** its Google event is deleted while undated and created again after rescheduling

### Requirement: Recurring tasks

Recurring tasks SHALL be expanded into individual Google events, one per occurrence, using the same recurrence rules, overrides, and exclusions as ZKoyomi's calendar views. An open series SHALL have events for its next 7 occurrences that have not ended. Mirrored occurrences that have passed SHALL remain in Google and stay updated while they exist in the series.

#### Scenario: New recurring task
- **WHEN** a recurring task is mirrored
- **THEN** Google contains individual events for its next 7 occurrences and no Google recurring event

#### Scenario: Occurrence passes
- **WHEN** a mirrored occurrence ends
- **THEN** its event remains in Google and the next upcoming occurrence is added

#### Scenario: Edit a single occurrence
- **WHEN** one occurrence of a recurring task is moved or changes state in CalDAV
- **THEN** only that occurrence's Google event changes

#### Scenario: Complete and detach an occurrence
- **WHEN** a recurring task occurrence is completed and detached in ZKoyomi
- **THEN** the series event for that date is deleted and the detached completed task is mirrored as its own event with the ✅ prefix

#### Scenario: Exclude or truncate occurrences
- **WHEN** occurrences are excluded or the series is ended early in CalDAV
- **THEN** the events of removed occurrences are deleted

#### Scenario: Series closed
- **WHEN** a recurring task's series is completed or cancelled
- **THEN** no new occurrence events are created and its future occurrence events are deleted

### Requirement: Deletions and failures

Deleting a task in CalDAV SHALL delete its mirrored events, including past occurrences. Provider failures or incomplete listings SHALL NOT be interpreted as deletions and SHALL NOT cause any write.

#### Scenario: Delete a task
- **WHEN** a mirrored task is deleted in CalDAV
- **THEN** the next sync deletes its Google events

#### Scenario: Incomplete provider listing
- **WHEN** a provider listing fails or is incomplete
- **THEN** the system reports the failure and makes no Google changes

#### Scenario: Unreadable task
- **WHEN** a task resource in the CalDAV calendar cannot be parsed
- **THEN** it is reported as unsynced and no mirrored events are deleted for missing tasks during that run

### Requirement: Unavailable calendars

Disabling, removing, or losing access to a paired calendar SHALL pause its connection and report the reason without deleting remote items.

#### Scenario: Source removed
- **WHEN** a source used by a sync connection is removed
- **THEN** the connection pauses and no tasks or events are deleted

### Requirement: Existing calendar visibility

Tasks and their mirrored events SHALL remain independent entries in ZKoyomi and follow their respective calendar visibility settings. Successful synchronization SHALL refresh affected calendar views without requiring a full browser reload.

#### Scenario: Both calendars visible
- **WHEN** both paired calendars are visible in the grid
- **THEN** the CalDAV task and its mirrored Google event are both displayed

### Requirement: Mirrored reminders

Each mirrored event SHALL carry exactly the task's reminders, each with the same lead time before the event's start as the reminder has before the task's anchor and the same popup or email method. A task without reminders SHALL produce events without reminders rather than the Google calendar's defaults. Lead times beyond Google's 4-week limit SHALL be clamped to 4 weeks.

#### Scenario: Task with a reminder
- **WHEN** a task starting at 9:00 with a 30 minutes before reminder is mirrored
- **THEN** its Google event has one popup reminder 30 minutes before the event start

#### Scenario: Due-only task reminder
- **WHEN** a task with only a due time of 17:00 and a 40 minutes before reminder is mirrored
- **THEN** its Google event, which starts at 16:30, has a reminder 10 minutes before the event start, notifying at 16:20

#### Scenario: Reminder inside the projected block
- **WHEN** a task with only a due time has an At time of task reminder
- **THEN** its Google event has a reminder at the event start

#### Scenario: Reminder beyond Google's limit
- **WHEN** a task has a 2 months before reminder
- **THEN** its Google event has a reminder 4 weeks before

#### Scenario: Task without reminders
- **WHEN** a task without reminders is mirrored into a Google calendar that has default reminders
- **THEN** its Google event has no reminders

#### Scenario: Reminder added to a task
- **WHEN** a reminder is added to an already mirrored task
- **THEN** the next sync adds the matching reminder to its Google event and changes nothing else
