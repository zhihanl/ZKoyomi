## MODIFIED Requirements

### Requirement: Calendar visibility and color
The system SHALL list enabled calendars with their effective display colors and let users show or hide each on the grid using a right-aligned eye button, persisting the choice per browser. Hidden calendars SHALL use a crossed-out eye and faded names and dots. Checkboxes SHALL NOT control calendar visibility, and activating a name SHALL NOT toggle it. Disabled calendars SHALL NOT appear. Color markers SHALL remain circular and fixed-size even with long names.

#### Scenario: Hide a calendar
- **WHEN** the user hides a calendar using its eye button in the calendar list
- **THEN** that calendar's items disappear from the grid and stay hidden after reload
- **AND** its eye is crossed out and its name and color dot are faded

#### Scenario: Long Google calendar name
- **WHEN** a Google calendar has a name wider than the available sidebar row
- **THEN** its color marker remains circular and the same size as other calendar markers
- **AND** the right-aligned eye and overflow buttons remain usable and the full name remains accessible

#### Scenario: Long CalDAV collection name
- **WHEN** a CalDAV collection has a name wider than the available sidebar row
- **THEN** its color marker remains circular and the visibility control remains usable

#### Scenario: Re-enable a calendar
- **WHEN** a calendar is re-enabled after being disabled app-wide
- **THEN** its previous browser-local grid visibility choice is retained

#### Scenario: Calendar name is not a visibility control
- **WHEN** the user activates a calendar name in Calendar mode
- **THEN** its visibility does not change and no visibility checkbox is present
