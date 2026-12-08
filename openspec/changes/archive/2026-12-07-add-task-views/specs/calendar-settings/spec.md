# Calendar Settings Delta

## MODIFIED Requirements

### Requirement: General preference controls
General SHALL offer first day of week, System/Light/Dark theme, display time zone including an automatic browser-zone option, time snap interval, and default task calendar. Initial defaults SHALL retain Monday week start, system theme, browser time zone, and 15-minute snapping. Preferences SHALL apply immediately and persist per browser.

#### Scenario: Reload saved preferences
- **WHEN** the user changes valid General preferences and reloads the app
- **THEN** the controls and calendar use those saved preferences

#### Scenario: Apply explicit theme
- **WHEN** the user selects Light or Dark
- **THEN** that theme overrides the operating system color scheme

#### Scenario: Choose a default task calendar
- **WHEN** the user selects a writable task-capable calendar as the default task calendar
- **THEN** quick-add in Inbox, Today, and Tomorrow creates tasks in that calendar

#### Scenario: Default task calendar unavailable
- **WHEN** no default is saved, or the saved default no longer exists or is not writable
- **THEN** the first writable task-capable calendar in sidebar order is used
- **AND** the control shows the calendar in effect without reporting a preference error
