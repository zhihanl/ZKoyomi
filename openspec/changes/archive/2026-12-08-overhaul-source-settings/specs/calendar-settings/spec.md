## MODIFIED Requirements

### Requirement: Settings entry point and navigation
The system SHALL show a single settings cog button at the top-right of the calendar toolbar, to the right of the view dropdown and joined date navigation controls. It SHALL open a popup dialog named Settings. The dialog SHALL contain a sidebar with General and Sources navigation items, initially showing General.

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

### Requirement: General preference controls
General SHALL offer first day of week, System/Light/Dark theme, display time zone including an automatic browser-zone option, time snap interval, and default task calendar. Initial defaults SHALL retain Monday week start, system theme, browser time zone, and 15-minute snapping. Preferences SHALL apply immediately and persist per browser. Only enabled calendars SHALL be eligible as default task calendars.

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
- **WHEN** no default is saved, or the saved default no longer exists, is disabled, or is not writable
- **THEN** the first enabled writable task-capable calendar in sidebar order is used
- **AND** the control shows the calendar in effect without reporting a preference error
