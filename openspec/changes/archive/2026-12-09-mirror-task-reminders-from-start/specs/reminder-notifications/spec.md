# Spec Delta

## MODIFIED Requirements

### Requirement: Reminder trigger computation
The system SHALL compute a trigger time for every popup reminder on an event or task in an enabled calendar by subtracting the reminder offset from the entry's anchor time: the start for events and for tasks that have a start, and the due time for tasks without a start. Each recurring occurrence SHALL produce its own trigger. All-day triggers SHALL be the device's registered all-day reminder time (8:00 AM unless changed), in the device's time zone, on the anchor date minus the whole days in the offset.

#### Scenario: Timed event reminder
- **WHEN** an event starting at 14:00 has a 30 minutes before reminder
- **THEN** its trigger time is 13:30 on the same day

#### Scenario: All-day event reminder across devices
- **WHEN** an all-day event has a 1 day before reminder and devices are registered in different time zones with different all-day reminder times
- **THEN** each device is notified at its own all-day reminder time on the preceding day in its own time zone

#### Scenario: Sub-day reminder on an all-day entry
- **WHEN** an all-day task has a 30 minutes before reminder
- **THEN** each device is notified at its all-day reminder time on the task's start date, or its due date when it has no start

#### Scenario: Task start time
- **WHEN** a task starting at 9:00 and due at 10:00 has a 30 minutes before reminder
- **THEN** the trigger is 8:30, computed from the start

#### Scenario: Task due time
- **WHEN** a task with only a due time of 17:00 has a 30 minutes before reminder
- **THEN** the trigger is 16:30, computed from the due time

#### Scenario: Legacy due-relative alarm
- **WHEN** a task starting at 9:00 and due at 10:00 carries an alarm written relative to the due time
- **THEN** it notifies at its original instant if that instant is not after 9:00, and otherwise produces no notification and is left unchanged

#### Scenario: Recurring entry
- **WHEN** a weekly event has a reminder
- **THEN** each upcoming occurrence produces its own notification

#### Scenario: Excluded entries
- **WHEN** a task is completed or cancelled, a calendar is disabled app-wide, or a reminder uses a non-popup method
- **THEN** no notification is produced for it
