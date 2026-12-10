# app-theming Specification

## Purpose

TBD - created by archiving change add-catppuccin-themes. Update Purpose after archive.

## Requirements

### Requirement: Theme resolution

The system SHALL resolve exactly one active theme from the saved Theme preference and the operating-system colour scheme. Light, Dark, Catppuccin Latte, Catppuccin Frappé, Catppuccin Macchiato, and Catppuccin Mocha SHALL resolve to themselves regardless of the operating system. System SHALL resolve to the ZKoyomi light or dark theme following the operating system and SHALL update live when it changes.

#### Scenario: Explicit Catppuccin flavour ignores the operating system

- **WHEN** the saved theme is Catppuccin Latte and the operating system prefers dark
- **THEN** the interface uses Latte

#### Scenario: System follows the operating system

- **WHEN** the saved theme is System and the operating system switches from light to dark
- **THEN** the interface changes from the ZKoyomi light theme to the ZKoyomi dark theme without a reload

#### Scenario: Switch between flavours

- **WHEN** the user changes the theme from Catppuccin Mocha to Catppuccin Frappé
- **THEN** the interface immediately uses Frappé

### Requirement: Whole-interface theme application

The active theme SHALL style every part of the interface, including page canvas, panels, dialogs, popups, sidebar, calendar grid, task views, text, borders, focus and accent states, error messages, and native form controls. Native controls SHALL use a light colour scheme for Latte and the ZKoyomi light theme and a dark colour scheme for all other themes. No interface element SHALL retain colours from another theme after a theme change.

#### Scenario: Catppuccin surfaces

- **WHEN** a Catppuccin flavour is active
- **THEN** page canvas, panel, and raised surfaces use that flavour's base and surface colours and text uses its text colours

#### Scenario: Error and accent states follow the theme

- **WHEN** a Catppuccin flavour is active and a preference error or destructive action control is shown
- **THEN** the error and accent colours are that flavour's red and accent colours rather than the ZKoyomi defaults

#### Scenario: Native controls match

- **WHEN** Catppuccin Mocha is active
- **THEN** select menus, date inputs, and scrollbars render in the browser's dark colour scheme

### Requirement: Calendar colours follow the theme

Calendar colours chosen from the shared palette SHALL render using the active theme's value for that swatch wherever calendar colour is shown, including sidebar dots, grid entries, task colours, and entry editors. Provider-supplied colours SHALL be unchanged by the theme.

#### Scenario: Palette entry under Catppuccin

- **WHEN** a calendar uses the shared Blue swatch and Catppuccin Macchiato is active
- **THEN** its dots, grid entries, and task colours use Macchiato's blue

#### Scenario: Provider colour under Catppuccin

- **WHEN** a calendar has no colour override and a Catppuccin flavour is active
- **THEN** it continues to use its provider colour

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
