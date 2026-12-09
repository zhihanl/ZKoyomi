# calendar-settings Specification

## Purpose

Provide an accessible settings dialog for configuring the calendar's appearance and time behavior without editing application files.

## Requirements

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
