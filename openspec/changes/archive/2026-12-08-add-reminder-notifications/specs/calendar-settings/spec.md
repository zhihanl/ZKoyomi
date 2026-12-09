# Spec Delta

## MODIFIED Requirements

### Requirement: Settings entry point and navigation
The system SHALL show a single settings cog button at the top-right of the calendar toolbar, to the right of the view dropdown and joined date navigation controls. It SHALL open a popup dialog named Settings. The dialog SHALL contain a sidebar with General, Time zones, Reminders, Sources, and Sync navigation items, initially showing General.

#### Scenario: Open settings
- **WHEN** the user activates the settings cog
- **THEN** the Settings dialog opens with General selected

#### Scenario: Navigate to sources
- **WHEN** the user selects Sources in the settings sidebar
- **THEN** the dialog shows CalDAV and Google Calendar provider buttons without showing either provider's settings until selected

#### Scenario: Settings relocated to the toolbar
- **WHEN** the calendar is visible at desktop or narrow-screen width
- **THEN** exactly one Settings entry point is available as the final right-side toolbar control
- **AND** there is no settings button in the calendar sidebar footer

#### Scenario: Close settings after relocation
- **WHEN** the user closes Settings after opening it from the toolbar cog
- **THEN** focus returns to that toolbar button and successfully saved settings remain intact

#### Scenario: Navigate to reminders
- **WHEN** the user selects Reminders in the settings sidebar
- **THEN** the dialog shows the default reminder, all-day reminder time, and reminder notification controls, and General no longer shows them

## ADDED Requirements

### Requirement: Reminder preferences section
The Reminders settings section SHALL offer Default event reminder, Default task reminder, and All-day reminder time, which SHALL apply immediately and persist per browser like General preferences.

#### Scenario: Choose default reminders
- **WHEN** the user sets the default event reminder to 10 minutes before and the default task reminder to 1 day before in Reminders
- **THEN** both choices apply immediately and are restored after reload

#### Scenario: Choose an all-day reminder time
- **WHEN** the user sets All-day reminder time to 7:30 AM
- **THEN** the choice applies immediately and is restored after reload

#### Scenario: Preferences saved before reminder preferences existed
- **WHEN** saved preferences contain no reminder defaults or all-day reminder time
- **THEN** no default reminder and 8:00 AM are used without reporting a preference error

### Requirement: All-day reminder time
The all-day reminder time SHALL be a time of day, defaulting to 8:00 AM, entered in the user's selected time format. All-day event and task reminders on this device SHALL always be sent at that time: a reminder shorter than one day SHALL be sent at that time on the entry's date, and a longer reminder SHALL be sent at that time the whole number of days before. Changing it SHALL apply to future all-day notifications without changing stored reminders.

#### Scenario: Same-day all-day reminder
- **WHEN** the all-day reminder time is 8:00 AM and an all-day event has a 10 minutes before, 30 minutes before, or 1 hour before reminder
- **THEN** the device is notified at 8:00 AM on the event's date

#### Scenario: Day-before all-day reminder
- **WHEN** the all-day reminder time is 8:00 AM and an all-day task due Friday has a 1 day before reminder
- **THEN** the device is notified at 8:00 AM on Thursday

#### Scenario: Custom reminder on an all-day entry
- **WHEN** the all-day reminder time is 8:00 AM and the user sets a custom 3 days before reminder on an all-day entry on Friday
- **THEN** the reminder triggers at 8:00 AM on Tuesday

#### Scenario: Changed all-day time
- **WHEN** the user changes the all-day reminder time from 8:00 AM to 7:00 AM
- **THEN** all-day reminders not yet sent on this device are sent at 7:00 AM instead

#### Scenario: Invalid time value
- **WHEN** saved preferences contain an unparseable all-day reminder time
- **THEN** the preference is reported and 8:00 AM is used

### Requirement: Default reminder application
Default event and task reminders SHALL default to none and SHALL offer At time of event or At time of task plus the preset lead times. A new event or dated task drafted on a calendar that supports reminders SHALL start with the matching default reminder preference when one is set. The user SHALL be able to change or remove it before saving. Existing entries SHALL NOT be changed by default reminder preferences.

#### Scenario: Preferences saved before default reminders existed
- **WHEN** saved General preferences contain no reminder defaults
- **THEN** new entries draft without a reminder and no preference error is reported

#### Scenario: Draft an event with a default
- **WHEN** the default event reminder is 10 minutes before and the user drags a new event on the grid
- **THEN** the editor opens with 10 minutes before selected and saving persists that reminder

#### Scenario: Default at the entry time
- **WHEN** the default event reminder is At time of event and the user drafts a new event
- **THEN** the editor opens with At time of event selected and saving persists a 0-minute reminder

#### Scenario: Quick-add a dated task
- **WHEN** the default task reminder is set and the user quick-adds a task in Today
- **THEN** the task is created with that reminder

#### Scenario: Draft on an unsupported calendar
- **WHEN** a default reminder is set and the user drafts an entry on a calendar that does not support reminders
- **THEN** no reminder is applied and no error is reported

#### Scenario: Existing entry unaffected
- **WHEN** the user changes a default reminder preference while entries without reminders exist
- **THEN** those entries keep no reminder

### Requirement: Notification enablement setting
Reminders SHALL offer an Enable reminder notifications control for this device. It SHALL request notification permission, register the device with its time zone and all-day reminder time, and show whether notifications are enabled, blocked, unsupported, or require installing the app. Disabling it SHALL unregister the device. Enabling notifications SHALL also satisfy the Home Screen badge permission.

#### Scenario: Enable notifications
- **WHEN** the user activates Enable reminder notifications and grants permission
- **THEN** the control shows notifications enabled on this device and remains enabled after reload

#### Scenario: Change all-day time while enabled
- **WHEN** notifications are enabled and the user changes the all-day reminder time
- **THEN** the device registration is updated and later all-day notifications use the new time

#### Scenario: Send a test notification
- **WHEN** notifications are enabled and the user activates Send test notification
- **THEN** the server pushes a sample reminder to this device only and the control confirms it was sent, or explains the failure

#### Scenario: Disable notifications
- **WHEN** the user turns reminder notifications off
- **THEN** the device is unregistered and the control shows notifications disabled

#### Scenario: Unsupported browser
- **WHEN** the browser cannot receive push notifications, including an uninstalled iOS or iPadOS browser
- **THEN** the control is unavailable and explains the requirement

#### Scenario: Permission blocked
- **WHEN** notification permission was previously denied
- **THEN** the control explains that permission must be allowed in the browser settings
