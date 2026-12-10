## MODIFIED Requirements

### Requirement: Browser and Home Screen chrome follow the theme

The system SHALL publish the active theme's canvas colour as the document theme colour, updated live when the theme changes, and SHALL declare manifest theme and background colours and maskable icons at 192 and 512 pixels. The iOS Home Screen app SHALL use the system-managed status bar instead of drawing beneath it, and the interface SHALL respect safe-area insets reported by the browser.

#### Scenario: Status bar matches a dark flavour

- **WHEN** Catppuccin Mocha is active in the iOS Home Screen app
- **THEN** the app declares Mocha's base as its theme colour without overriding the system status bar, and the toolbar remains below the status bar

#### Scenario: Theme change updates chrome

- **WHEN** the user switches from Latte to Mocha
- **THEN** the document theme colour changes to Mocha's canvas without a reload

#### Scenario: Home indicator clearance

- **WHEN** the dock is shown on a device with a bottom safe-area inset
- **THEN** the dock sits entirely above the inset
