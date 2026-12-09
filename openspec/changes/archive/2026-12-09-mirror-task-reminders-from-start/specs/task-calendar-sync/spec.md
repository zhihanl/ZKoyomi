# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
