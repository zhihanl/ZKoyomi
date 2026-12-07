# Calendar Settings Delta

## MODIFIED Requirements

### Requirement: Settings entry point and navigation
The system SHALL show a single settings cog button at the top-right of the calendar toolbar, to the right of the view dropdown and joined date navigation controls. It SHALL open a popup dialog named Settings. The dialog SHALL contain a sidebar with General and Sources navigation items, initially showing General.

#### Scenario: Open settings
- **WHEN** the user activates the settings cog
- **THEN** the Settings dialog opens with General selected

#### Scenario: Navigate to sources
- **WHEN** the user selects Sources in the settings sidebar
- **THEN** the dialog shows CalDAV and Google Calendar configuration options

#### Scenario: Settings relocated to the toolbar
- **WHEN** the calendar is visible at desktop or narrow-screen width
- **THEN** exactly one Settings entry point is available as the final right-side toolbar control
- **AND** there is no settings button in the calendar sidebar footer

#### Scenario: Close settings after relocation
- **WHEN** the user closes Settings after opening it from the toolbar cog
- **THEN** focus returns to that toolbar button and successfully saved settings remain intact

### Requirement: Mobile settings access
The system SHALL keep the same accessibly labeled top-right toolbar Settings entry point available when the calendar sidebar is hidden and SHALL keep both settings sections usable within the viewport on narrow screens.

#### Scenario: Open on a narrow screen
- **WHEN** the user opens the app at a viewport width where the calendar sidebar is hidden
- **THEN** a settings button remains available and its dialog permits access to General and Sources without horizontal page overflow
- **AND** the button follows date navigation and the view dropdown in the toolbar's visual and keyboard traversal order
