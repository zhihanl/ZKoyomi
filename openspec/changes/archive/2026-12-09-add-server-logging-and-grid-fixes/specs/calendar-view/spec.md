# Spec Delta

## ADDED Requirements

### Requirement: Google instances without a master series

Loading a range from a Google calendar SHALL succeed when it contains an expanded recurring instance whose master series can no longer be read (the master lookup returns 404 or 410). Such an instance SHALL be shown as a standalone entry with its own title and times and without a recurrence rule, and the range's other entries SHALL load normally. Other master lookup failures SHALL still fail the range.

#### Scenario: Orphaned instance in a past week

- **WHEN** a past week contains an instance whose `recurringEventId` refers to a deleted series alongside ordinary events
- **THEN** the week loads, the instance appears with its title and times, and the ordinary events appear as usual

#### Scenario: Transient master failure

- **WHEN** the master lookup fails with a 5xx error
- **THEN** the range load fails with a provider error as before

## MODIFIED Requirements

### Requirement: Date navigation

The system SHALL let the user move to the previous or next range, jump to today, and switch between week, three-day, and day views using an accessible toolbar dropdown, and SHALL show a search button beside the date navigation controls that opens the entry search dialog. Existing keyboard shortcuts SHALL remain functional and `/` SHALL open search. Previous/next navigation SHALL advance by 7, 3, or 1 calendar days according to the selected view.

#### Scenario: Next week by keyboard

- **WHEN** the user presses the Right arrow key in week view
- **THEN** the view shows the following week

#### Scenario: Go to today

- **WHEN** the user presses T
- **THEN** the view shows the range containing today
- **AND** the selected view mode is preserved

#### Scenario: Shortcuts ignored while typing

- **WHEN** focus is in a text field and the user types T
- **THEN** the view does not navigate

#### Scenario: Select a view from the dropdown

- **WHEN** the user opens the Calendar view dropdown
- **THEN** it offers Day, 3 days, and Week and indicates the current selection
- **AND** choosing an option updates the grid and heading without changing the focused date
- **AND** separate Week and Day toggle buttons are no longer shown

#### Scenario: Navigate a three-day range

- **WHEN** the user activates Next range or Previous range, or the corresponding navigation shortcut, in three-day view
- **THEN** the focused date advances or retreats by three calendar days and the grid and heading show the resulting range

#### Scenario: Today in three-day view

- **WHEN** the user activates Today in three-day view
- **THEN** the grid shows today and the next two calendar dates and the dropdown still selects 3 days

#### Scenario: Keyboard and narrow-screen view selection

- **WHEN** the user operates the view dropdown using a keyboard or on a narrow screen
- **THEN** all three options remain available, the selected option is exposed accessibly, and native selection keys do not trigger calendar navigation

#### Scenario: View dropdown fits its label

- **WHEN** the view dropdown shows Day, 3 days, or Week in any browser, font, or zoom level
- **THEN** its width follows the rendered width of the current label plus a consistent chevron, the label is never clipped or truncated, and it keeps the 28px toolbar control height

#### Scenario: Search button

- **WHEN** Calendar view is shown
- **THEN** a search button with a magnifying glass icon appears beside the date navigation controls, styled like the other toolbar controls, and activating it opens the search dialog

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
