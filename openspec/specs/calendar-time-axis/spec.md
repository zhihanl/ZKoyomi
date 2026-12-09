# calendar-time-axis Specification

## Purpose

The calendar time axis shows corresponding local clock times in multiple time zones, helping users compare schedules across regions while keeping the main calendar grid anchored to its display time zone.

## Requirements

### Requirement: Secondary time-zone columns
The time axis SHALL show the display time zone and any configured secondary time zones as clock columns aligned to the same instants. The display time zone SHALL always be the right-most clock column next to the day grid.

#### Scenario: Compare times across zones
- **WHEN** the time axis shows a given instant in multiple configured time zones
- **THEN** each zone's local clock time appears on the same row for that instant
- **AND** the display time zone's column is nearest to the day grid

#### Scenario: Main display zone changes
- **WHEN** the user changes the display time zone in General settings
- **THEN** the new display zone becomes the right-most time-axis column
- **AND** previously configured secondary zones remain in their relative order

#### Scenario: Zone offset changes
- **WHEN** a displayed time crosses a daylight-saving transition in any configured zone
- **THEN** that zone's clock labels use the offset applicable to each instant

### Requirement: Add a secondary time zone
Settings SHALL provide a Time zones section with searchable IANA time zones, with each result showing its GMT offset, zone name, and representative city. The section SHALL present a suggested group for the user's region before the complete list. The calendar gutter SHALL NOT contain add or collapse icons.

#### Scenario: Search and add a zone
- **WHEN** the user searches for and selects a time zone not already configured
- **THEN** it is added as a secondary clock column to the left of the display time zone

#### Scenario: Show regional suggestions
- **WHEN** the user opens Settings > Time zones
- **THEN** a group of time zones suggested for the user's region appears before all other zones

#### Scenario: Avoid duplicate zones
- **WHEN** the user searches in Settings with a zone already configured
- **THEN** that zone is marked as selected or unavailable and cannot be added a second time

### Requirement: Remove and reorder secondary time zones
The user SHALL be able to remove a secondary zone in Settings > Time zones and reorder secondary zone labels by dragging. Secondary header labels SHALL NOT open removal menus. The display time zone SHALL not be removable or reorderable through these controls.

#### Scenario: Remove a secondary zone
- **WHEN** the user chooses Remove for a secondary zone in Settings > Time zones
- **THEN** that zone's column is removed from the time axis

#### Scenario: Reorder secondary zones
- **WHEN** the user drags one secondary zone label before another
- **THEN** the corresponding clock columns appear in the new order
- **AND** the display time zone remains right-most

#### Scenario: Protect display zone
- **WHEN** the user opens the display time zone's label or attempts to drag it
- **THEN** no remove or reorder action is available for that zone

### Requirement: Collapse secondary time zones
The primary time-zone header SHALL toggle secondary columns while retaining the display time zone. Settings > Time zones SHALL also provide a collapse option. Pressing Z in the calendar SHALL toggle the same state, except while editing, interacting with the grid, or using Settings. Modified shortcuts such as Ctrl+Z and Command+Z SHALL NOT toggle columns.

#### Scenario: Collapse the time axis
- **WHEN** the user clicks the primary time-zone header, presses Z, or enables collapse in Settings
- **THEN** only the display time zone column remains visible

#### Scenario: Restore secondary columns
- **WHEN** the user clicks the primary time-zone header, presses Z, or disables collapse in Settings while the axis is collapsed
- **THEN** the configured secondary zone columns return in their saved order

#### Scenario: Toggle without a pointer
- **WHEN** the user presses Z in the calendar outside an editor
- **THEN** secondary columns toggle without changing their saved order

#### Scenario: Compact balanced columns
- **WHEN** the calendar shows time-zone columns
- **THEN** their headers and clocks use even horizontal padding without reserved icon space
- **AND** time-zone labels and day names share a compact header row

#### Scenario: Midnight labels at the scroll boundary
- **WHEN** the user scrolls to the top of the timed grid
- **THEN** scrolling stops at the display day's midnight, with the first hour label fully visible below the top edge at every supported zoom
- **AND** the midnight labels at the top and bottom edges are hidden
- **AND** entry placement and interactions remain anchored to the display day's midnight

### Requirement: Persist time-axis configuration
The ordered secondary time-zone list and collapsed state SHALL persist per browser and be restored when the calendar is reopened. Invalid or unavailable saved zones SHALL be ignored without making the calendar unusable.

#### Scenario: Restore configured zones
- **WHEN** the user reloads the app after adding, reordering, or collapsing time zones
- **THEN** the saved order and collapsed state are restored

#### Scenario: Ignore an unavailable saved zone
- **WHEN** saved time-axis configuration contains an invalid or unsupported time zone
- **THEN** that zone is omitted and the remaining time axis stays usable

### Requirement: Keep the time axis reference-only
Secondary time zones SHALL change clock labels only; calendar dates, entries, today, current-time indicator, and all entry interactions SHALL continue to use the display time zone.

#### Scenario: Interact with an entry after adding zones
- **WHEN** the user creates, moves, resizes, or views an entry with secondary zones visible
- **THEN** its date, position, and time range continue to use the display time zone
- **AND** no entry data is changed solely by adding or viewing a secondary zone
