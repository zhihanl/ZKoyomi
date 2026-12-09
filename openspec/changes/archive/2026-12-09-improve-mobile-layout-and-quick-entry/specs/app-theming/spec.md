# Spec Delta

## ADDED Requirements

### Requirement: Browser and Home Screen chrome follow the theme

The system SHALL publish the active theme's canvas colour as the document theme colour, updated live when the theme changes, and SHALL declare manifest theme and background colours and maskable icons at 192 and 512 pixels. When installed to an iOS Home Screen the interface SHALL extend under the status bar and SHALL pad its toolbar and floating dock by the device's safe-area insets.

#### Scenario: Status bar matches a dark flavour

- **WHEN** Catppuccin Mocha is active in the Home Screen app
- **THEN** the status bar area shows Mocha's base colour behind legible status text and the toolbar sits below the status bar

#### Scenario: Theme change updates chrome

- **WHEN** the user switches from Latte to Mocha
- **THEN** the document theme colour changes to Mocha's canvas without a reload

#### Scenario: Home indicator clearance

- **WHEN** the dock is shown on a device with a bottom safe-area inset
- **THEN** the dock sits entirely above the inset
