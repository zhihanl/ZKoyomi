## MODIFIED Requirements

### Requirement: Calendar fills the viewport

The calendar screen SHALL fill the viewport height without page scrolling: the toolbar, day headings, and all-day row stay in place and the time grid takes the remaining height as its own vertical scroll area, leaving no blank space below the grid. That scroll area SHALL NOT display a scrollbar, so the grid's day columns stay aligned with the fixed headings on every platform while scrolling by wheel, trackpad, touch, and keyboard keeps working.

#### Scenario: Tall viewport with few all-day rows

- **WHEN** the calendar opens in a viewport taller than the grid's fixed parts with a single all-day row
- **THEN** the time grid's scroll area extends to the bottom edge of the viewport with no blank band below it

#### Scenario: Many all-day rows

- **WHEN** the all-day row grows to its visible row cap
- **THEN** the time grid's scroll area shrinks so the page itself does not scroll and the grid's bottom edge stays at the viewport's bottom edge

#### Scenario: Window resize

- **WHEN** the window height changes while the calendar is open
- **THEN** the time grid's scroll area follows the new height without leaving a gap or overflowing the page

#### Scenario: Classic scrollbars

- **WHEN** the browser would draw a space-taking (non-overlay) vertical scrollbar
- **THEN** no scrollbar is shown on the time grid and each day column's left edge matches its day heading's left edge exactly

#### Scenario: Scrolling without a scrollbar

- **WHEN** the user scrolls the time grid with a mouse wheel, trackpad, or touch
- **THEN** the grid scrolls as before

#### Scenario: Safari and Home Screen safe areas

- **WHEN** the app opens in mobile Safari or from the iOS Home Screen, or the available viewport height changes
- **THEN** the calendar fills the available viewport without adding a blank bottom band or laying out beneath system chrome
- **AND** the toolbar and dock respect the browser's safe areas
