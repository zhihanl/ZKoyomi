# Spec Delta

## MODIFIED Requirements

### Requirement: Reminder field and menu
The editor SHALL show a reminder row, first in the details group above Location, for writable entries on calendars that support reminders. Activating it SHALL open an anchored menu offering No reminder, At time of event or At time of task, 5 minutes before, 10 minutes before, 30 minutes before, 1 hour before, 1 day before, and Custom..., marking the current choice. The row SHALL summarize the current reminder. The menu SHALL be keyboard operable and stay within the viewport.

#### Scenario: Choose a preset
- **WHEN** the user opens the reminder menu and selects 1 hour before
- **THEN** the menu closes, the row shows 1 hour before, and saving persists a 60-minute reminder

#### Scenario: Remind at the entry time
- **WHEN** the user selects At time of task for a task starting at 16:00 and due at 17:00
- **THEN** the row shows At time of task and saving persists a 0-minute reminder that notifies at 16:00

#### Scenario: Remind at the due time of a due-only task
- **WHEN** the user selects At time of task for a task with only a due time of 17:00
- **THEN** the row shows At time of task and saving persists a 0-minute reminder that notifies at 17:00

#### Scenario: Summary follows the start
- **WHEN** a task starting at 9:00 and due at 10:00 has a 1 month before custom reminder
- **THEN** the row summarizes it as 1 month before counted by calendar from the start date

#### Scenario: Remove a reminder
- **WHEN** the user selects No reminder for an entry that had one
- **THEN** saving removes the editor-managed reminder from the entry

#### Scenario: Keyboard operation
- **WHEN** the user opens the reminder menu with the keyboard and moves through its options
- **THEN** focus moves between options, Enter selects, Escape closes without change, and focus returns to the row

#### Scenario: Reminder row placement
- **WHEN** the editor opens for an entry whose calendar supports reminders and location
- **THEN** the Reminder row appears directly above Add location with its icon aligned to the other field icons

#### Scenario: All-day summary
- **WHEN** an all-day entry has a reminder shorter than one day and the all-day reminder time is 8:00 AM
- **THEN** the row summary indicates the notification arrives at 8:00 AM on the day

#### Scenario: Reminder unavailable
- **WHEN** the entry is read-only, the task has no date, or the calendar does not support reminders
- **THEN** the reminder row is disabled or omitted and existing reminder data is retained
