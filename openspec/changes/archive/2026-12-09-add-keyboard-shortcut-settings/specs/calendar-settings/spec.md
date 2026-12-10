# Spec Delta

## MODIFIED Requirements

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
