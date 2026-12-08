## MODIFIED Requirements

### Requirement: Calendar visibility and color
The system SHALL list enabled connected calendars with their colors and SHALL let the user show or hide each calendar on the grid, persisting the choice per browser. App-wide disabled calendars SHALL NOT appear in the sidebar. Each color marker SHALL remain circular and retain its size when a long calendar name constrains the row, regardless of provider.

#### Scenario: Hide a calendar
- **WHEN** the user hides a calendar in the calendar list
- **THEN** that calendar's items disappear from the grid and stay hidden after reload

#### Scenario: Long Google calendar name
- **WHEN** a Google calendar has a name wider than the available sidebar row
- **THEN** its color marker remains circular and the same size as other calendar markers
- **AND** the visibility checkbox remains usable and the full name remains accessible

#### Scenario: Long CalDAV collection name
- **WHEN** a CalDAV collection has a name wider than the available sidebar row
- **THEN** its color marker remains circular and the visibility control remains usable

#### Scenario: Re-enable a calendar
- **WHEN** a calendar is re-enabled after being disabled app-wide
- **THEN** its previous browser-local grid visibility choice is retained
