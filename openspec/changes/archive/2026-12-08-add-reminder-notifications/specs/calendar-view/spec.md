# Spec Delta

## MODIFIED Requirements

### Requirement: Extended provider-backed entry details
The system SHALL allow supported event and task details to be viewed, created, and edited: time zone, recurrence, location, participants, description, and reminders; events SHALL additionally support availability and visibility when available. Reminders SHALL be persisted on CalDAV events and tasks and on Google events. Unsupported controls SHALL be identified or omitted, and unsupported values SHALL not be silently discarded.

#### Scenario: Save supported details
- **WHEN** a user saves supported details for an event or task and reopens it after refreshing
- **THEN** the saved values are shown from the provider

#### Scenario: Unavailable field
- **WHEN** the selected provider or item does not support a field
- **THEN** the editor does not offer a misleading editable control and retains any existing provider data

#### Scenario: Existing provider data
- **WHEN** an entry containing fields not represented by the editor is edited
- **THEN** unchanged provider data is preserved

#### Scenario: CalDAV reminder round trip
- **WHEN** a user sets a reminder on a CalDAV event or task, saves, and reopens it after refreshing
- **THEN** the reminder is shown from the provider and other CalDAV clients see an alarm at the same time

#### Scenario: Provider alarms the editor does not manage
- **WHEN** a CalDAV entry carries email or audio alarms, or a Google event carries email reminders, and the user changes its reminder
- **THEN** those additional alarms are preserved and the editor indicates that more reminders exist

## ADDED Requirements

### Requirement: Reminder field and menu
The editor SHALL show a reminder row, first in the details group above Location, for writable entries on calendars that support reminders. Activating it SHALL open an anchored menu offering No reminder, At time of event or At time of task, 5 minutes before, 10 minutes before, 30 minutes before, 1 hour before, 1 day before, and Custom..., marking the current choice. The row SHALL summarize the current reminder. The menu SHALL be keyboard operable and stay within the viewport.

#### Scenario: Choose a preset
- **WHEN** the user opens the reminder menu and selects 1 hour before
- **THEN** the menu closes, the row shows 1 hour before, and saving persists a 60-minute reminder

#### Scenario: Remind at the entry time
- **WHEN** the user selects At time of task for a task due at 17:00
- **THEN** the row shows At time of task and saving persists a 0-minute reminder that notifies at 17:00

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

### Requirement: Custom reminder offset
Choosing Custom... SHALL open a centered dialog with a whole-number amount field and a unit dropdown offering minutes, hours, days, and months before, pre-filled from the current reminder or 1 hour before when none exists. Done SHALL store the lead time as an offset before the anchor, converting months by calendar from the anchor date; the row SHALL summarize it in the largest exact unit. Zero, non-integer, or over-limit amounts for the selected calendar SHALL be rejected with an explanation.

#### Scenario: Set a custom offset
- **WHEN** the user chooses Custom..., enters 3 and selects days before, then selects Done
- **THEN** the row shows 3 days before and saving persists a 4320-minute reminder

#### Scenario: Months before
- **WHEN** a CalDAV event starts March 31 and the user enters 1 months before
- **THEN** the row shows 1 month before and saving persists a reminder that triggers on February 28 at the entry's anchor time

#### Scenario: Custom offset on an all-day entry
- **WHEN** the user opens Custom... for an all-day entry
- **THEN** the unit dropdown offers only days before and months before

#### Scenario: Entry moves after a custom reminder
- **WHEN** an entry with a 3 days before reminder is later moved one day later
- **THEN** the reminder keeps the same 3-day lead time and still shows 3 days before

#### Scenario: Pre-fill from an existing reminder
- **WHEN** an entry has a 90-minute reminder and the user opens Custom...
- **THEN** the amount shows 90 and the unit shows minutes before

#### Scenario: Over the calendar's limit
- **WHEN** the user enters 2 months before for a Google event
- **THEN** the dialog explains that Google reminders cannot exceed 4 weeks and does not apply the change

#### Scenario: Invalid amount
- **WHEN** the user enters 0 or a non-whole number
- **THEN** the dialog explains the problem and does not apply the change

#### Scenario: Cancel the dialog
- **WHEN** the user cancels the custom dialog
- **THEN** the previous reminder remains selected

### Requirement: All-day toggle and single repeat row
The editor SHALL toggle all-day status with a sun icon button at the right end of the Starts row, labelled All day and reporting its pressed state, instead of a separate checkbox row. The title field SHALL align with the left edge of the field icons. When the Repeat menu is shown, the editor SHALL NOT show a separate recurrence summary row; the menu's own label SHALL describe the current repeat. Field icons and controls SHALL share one left-aligned column.

#### Scenario: Toggle all day
- **WHEN** the user activates the All day button beside Starts on a timed draft
- **THEN** the button reports pressed, Starts and Ends become dates, and activating it again restores times

#### Scenario: Recurring entry shows one repeat row
- **WHEN** the editor opens for a recurring entry on a calendar with writable recurrence
- **THEN** exactly one repeat row is shown and its label reads the current repeat, such as Every 2 weeks

#### Scenario: Read-only entry
- **WHEN** the editor opens for a read-only entry
- **THEN** the All day button is disabled
