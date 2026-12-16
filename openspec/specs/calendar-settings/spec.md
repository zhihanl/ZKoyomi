# calendar-settings Specification

## Purpose

Provide an accessible settings dialog for configuring the calendar's appearance and time behavior without editing application files.

## Requirements

### Requirement: Settings entry point and navigation
The system SHALL show a single settings cog button at the top-right of the calendar toolbar, to the right of the view dropdown and joined date navigation controls. It SHALL open a popup dialog named Settings. The dialog SHALL contain a sidebar with General, Time zones, Reminders, Shortcuts, Sources, and Sync navigation items, initially showing General.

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

#### Scenario: Navigate to shortcuts
- **WHEN** the user selects Shortcuts in the settings sidebar
- **THEN** the dialog shows the keyboard shortcut table with Change and Reset controls

#### Scenario: Dialog uses the available space
- **WHEN** Settings opens in a 1280×900 window
- **THEN** the dialog is at least 800px wide and 640px tall, and in a 390px-wide window it still fits within the viewport

### Requirement: Accessible modal behavior
The system SHALL contain keyboard focus within the settings dialog, suspend calendar shortcuts while it is open, and close it using its close button or Escape. Closing SHALL restore focus to the settings entry point without discarding successfully saved settings.

#### Scenario: Close settings by keyboard
- **WHEN** the user presses Escape while Settings is open
- **THEN** Settings closes and focus returns to the settings button

#### Scenario: Calendar shortcuts are suspended
- **WHEN** the user presses a calendar navigation or creation shortcut while Settings is open
- **THEN** the calendar does not navigate or open an entry draft

### Requirement: Mobile settings access
The system SHALL keep the same accessibly labeled top-right toolbar Settings entry point available when the calendar sidebar is hidden and SHALL keep both settings sections usable within the viewport on narrow screens.

#### Scenario: Open on a narrow screen
- **WHEN** the user opens the app at a viewport width where the calendar sidebar is hidden
- **THEN** a settings button remains available and its dialog permits access to General and Sources without horizontal page overflow
- **AND** the button follows date navigation and the view dropdown in the toolbar's visual and keyboard traversal order

### Requirement: General preference controls
General SHALL offer first day of week, Theme (System, Light, Dark, Catppuccin Latte, Frappé, Macchiato, Mocha), display time zone (including automatic browser zone), Time format (12-hour or 24-hour), snap interval, and default task calendar. Defaults SHALL be Monday, System, browser zone, 12-hour, and 15 minutes. Preferences SHALL apply immediately and persist per browser. Only enabled calendars SHALL be eligible as default task calendars.

#### Scenario: Reload saved preferences
- **WHEN** the user changes valid General preferences and reloads the app
- **THEN** the controls and calendar use those saved preferences

#### Scenario: Apply explicit theme
- **WHEN** the user selects Light, Dark, or a Catppuccin flavour
- **THEN** that theme overrides the operating system color scheme

#### Scenario: Select a Catppuccin flavour
- **WHEN** the user selects Catppuccin Mocha
- **THEN** the interface immediately uses Mocha and the choice is restored after reload

#### Scenario: Preferences saved before Catppuccin existed
- **WHEN** saved General preferences contain System, Light, or Dark
- **THEN** the app applies that theme exactly as before without reporting a preference error

#### Scenario: Choose a default task calendar
- **WHEN** the user selects a writable task-capable calendar as the default task calendar
- **THEN** quick-add in Inbox, Today, and Tomorrow creates tasks in that calendar

#### Scenario: Default task calendar unavailable
- **WHEN** no default is saved, or the saved default no longer exists, is disabled, or is not writable
- **THEN** the first enabled writable task-capable calendar in sidebar order is used
- **AND** the control shows the calendar in effect without reporting a preference error

#### Scenario: Choose 24-hour time
- **WHEN** the user selects 24-hour in the Time format control
- **THEN** the preference applies immediately and is restored after reload

#### Scenario: Keep existing time-format behavior by default
- **WHEN** no time format is saved
- **THEN** the app uses 12-hour time without reporting a preference error

### Requirement: Week and time preference application
Changing week start SHALL update the visible week containing the focused date. Changing display time zone SHALL reproject timed items, headings, today, and the current-time indicator without changing stored item instants or all-day dates. The chosen snap interval SHALL apply consistently to creation, movement, resizing, and minimum resize length. The chosen time format SHALL apply to clock times displayed throughout the calendar and task views without changing stored times.

#### Scenario: Change display time zone
- **WHEN** the user selects another valid display time zone
- **THEN** timed items are rendered in that zone and no provider item update is issued

#### Scenario: Use selected snap interval
- **WHEN** the user creates, moves, or resizes a timed item after changing the snap interval
- **THEN** the interaction uses the selected interval and resizing cannot reduce the item below one interval

#### Scenario: Apply 24-hour format across the app
- **WHEN** the user selects 24-hour time
- **THEN** clock labels in the time axis, timed entry ranges, and task-list times use 24-hour formatting
- **AND** each remains in its applicable display time zone

#### Scenario: Apply 12-hour format across the app
- **WHEN** the user selects 12-hour time
- **THEN** clock labels in the time axis, timed entry ranges, and task-list times use 12-hour formatting
- **AND** each remains in its applicable display time zone

### Requirement: Preference validation and compatibility
The system SHALL reject invalid preference values, including unknown theme, time zone, snap interval, or time format values, report preference load or persistence failures visibly, and retain usable defaults or the last valid state. Existing saved visibility and zoom preferences SHALL remain unchanged.

#### Scenario: Invalid saved preferences
- **WHEN** saved General preferences contain an invalid time zone or snap interval
- **THEN** the user sees a preference error and the calendar remains usable with valid fallback preferences

#### Scenario: Invalid saved theme
- **WHEN** saved General preferences contain an unknown theme value
- **THEN** the user sees a preference error and the calendar remains usable with the System theme

#### Scenario: Preserve existing preferences
- **WHEN** the user saves a General preference
- **THEN** existing calendar visibility and zoom preferences are retained

#### Scenario: Invalid saved time format
- **WHEN** saved General preferences contain an unknown time format
- **THEN** the user sees a preference error and the calendar remains usable with the 12-hour format

#### Scenario: Preferences saved before time format existed
- **WHEN** saved General preferences do not contain a time format
- **THEN** the app uses the 12-hour format without reporting a preference error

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

### Requirement: Device calendar mute controls

Settings > Reminders SHALL offer a Choose calendars dropdown with per-calendar notification checkboxes identified by name and source. Checked SHALL mean enabled, the default for all calendars including new calendars. Choices SHALL persist per browser across reloads and notification disable/re-enable. Muting SHALL NOT change visibility, provider reminders, or other devices.

#### Scenario: Mute and restore a calendar

- **WHEN** a user mutes a calendar, reloads, and opens Reminders
- **THEN** the calendar remains unchecked on this device and its entries remain visible
- **AND** unmuting it persists the restored selection

#### Scenario: Configure before registration

- **WHEN** a user selects muted calendars before enabling notifications or disables and re-enables notifications
- **THEN** the next device registration includes the saved muted calendar choices

#### Scenario: Invalid saved selection

- **WHEN** saved muted calendar choices are not an array of nonempty calendar IDs
- **THEN** a preference error is shown instead of silently accepting the invalid selection

### Requirement: Mute synchronization feedback

Changing muted calendars on a registered device SHALL update its server registration and prevent overlapping mute edits while saving. A failed synchronization SHALL visibly explain that the choices could not be applied on the server and offer a retry action.

#### Scenario: Registration update fails

- **WHEN** the server rejects an updated mute selection
- **THEN** the settings show the failure and let the user retry the saved selection

#### Scenario: Retry succeeds

- **WHEN** the user retries and the server accepts the saved selection
- **THEN** the error clears and future deliveries use that selection

### Requirement: Startup screen preference

General SHALL offer a Startup screen control with Calendar, Inbox, Today, and Tomorrow, defaulting to Calendar. The choice SHALL persist per browser alongside the other general preferences, SHALL apply the next time the app is opened, and SHALL NOT change the Default calendar view, which continues to decide the grid layout once the calendar is shown. Saved preferences without the key SHALL behave as Calendar without reporting an error.

#### Scenario: Choose Today

- **WHEN** the user selects Today as the Startup screen and later reopens the app
- **THEN** the Today task view is shown first and the control still shows Today

#### Scenario: Preferences saved before the control existed

- **WHEN** saved General preferences have no startup screen
- **THEN** the app opens on the calendar and the control shows Calendar without a preference error

#### Scenario: Invalid saved value

- **WHEN** the saved startup screen is not one of the four options
- **THEN** the preferences are reported invalid like any other malformed general preference

### Requirement: Debugging preferences

General SHALL end with a Debugging group containing a Show raw entry data checkbox, off by default, explaining that it adds a Raw data section to the entry editor with the provider's stored iCalendar or event JSON. The setting SHALL persist per browser and SHALL take effect immediately in any open editor.

#### Scenario: Turn on raw entry data

- **WHEN** the user ticks Show raw entry data and opens an existing entry
- **THEN** the editor offers the Raw data disclosure

#### Scenario: Default off

- **WHEN** preferences have never been changed or predate the setting
- **THEN** the checkbox is unticked and editors show no Raw data disclosure
