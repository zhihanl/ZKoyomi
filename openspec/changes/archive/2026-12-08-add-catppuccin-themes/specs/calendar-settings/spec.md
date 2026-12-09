## MODIFIED Requirements

### Requirement: General preference controls
General SHALL offer first day of week, a single Theme control listing System, Light, Dark, and the Catppuccin Latte, Frappé, Macchiato, and Mocha flavours, display time zone including an automatic browser-zone option, time snap interval, and default task calendar. Defaults SHALL retain Monday week start, System theme, browser time zone, and 15-minute snapping. Preferences SHALL apply immediately and persist per browser. Only enabled calendars SHALL be eligible as default task calendars.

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

### Requirement: Preference validation and compatibility
The system SHALL reject invalid preference values, including unknown theme values, report preference load or persistence failures visibly, and retain usable defaults or the last valid state. Existing saved visibility and zoom preferences SHALL remain unchanged.

#### Scenario: Invalid saved preferences
- **WHEN** saved General preferences contain an invalid time zone or snap interval
- **THEN** the user sees a preference error and the calendar remains usable with valid fallback preferences

#### Scenario: Invalid saved theme
- **WHEN** saved General preferences contain an unknown theme value
- **THEN** the user sees a preference error and the calendar remains usable with the System theme

#### Scenario: Preserve existing preferences
- **WHEN** the user saves a General preference
- **THEN** existing calendar visibility and zoom preferences are retained
