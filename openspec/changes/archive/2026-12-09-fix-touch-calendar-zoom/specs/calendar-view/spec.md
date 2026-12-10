## MODIFIED Requirements

### Requirement: Zoom the time grid

The system SHALL let the user zoom the time grid vertically with Ctrl (Cmd on macOS) plus the scroll wheel, a trackpad pinch, or a two-finger touchscreen pinch, within minimum and maximum limits, keeping the time under the pointer or moving touch midpoint anchored. The minimum zoom SHALL be the level at which 24 hours exactly fill the time grid's visible height, so the grid can never be zoomed out further than fitting the whole day; the maximum SHALL remain a fixed limit. The zoom level SHALL persist across sessions.

#### Scenario: Zoom in at the pointer

- **WHEN** the pointer is over 14:00 and the user zooms in with Ctrl plus scroll
- **THEN** hours become taller and 14:00 stays under the pointer

#### Scenario: Scroll without modifier

- **WHEN** the user scrolls without holding Ctrl or Cmd
- **THEN** the grid scrolls normally and the zoom level is unchanged

#### Scenario: Zoom level remembered

- **WHEN** the user reloads the app after zooming
- **THEN** the grid opens at the same zoom level

#### Scenario: Zoom out stops at a full day

- **WHEN** the user keeps zooming out with Ctrl plus scroll
- **THEN** zooming stops once 00:00 to 24:00 exactly fill the grid's visible height and the grid no longer scrolls vertically

#### Scenario: Remembered zoom smaller than the fit

- **WHEN** the app opens with a remembered zoom level at which the day would be shorter than the grid's visible height
- **THEN** the grid opens at the fit-to-height level instead

#### Scenario: Viewport grows past the fit

- **WHEN** the grid is at its minimum zoom and the window becomes taller
- **THEN** the zoom is raised so the day still fills the visible height, and the new level is remembered

#### Scenario: Pinch hour rows on a touchscreen

- **WHEN** the user spreads or closes two fingers on the timed grid, including on iOS
- **THEN** hour-row heights grow or shrink in proportion to finger separation within the same zoom limits without magnifying the page
- **AND** away from scroll boundaries, the time initially beneath the finger midpoint follows the moving midpoint
- **AND** the resulting zoom is remembered after reloading

#### Scenario: Single-finger scrolling

- **WHEN** the user swipes the timed grid with one finger
- **THEN** native scrolling remains available without changing the zoom level

#### Scenario: Pinch interrupts editing

- **WHEN** a second finger joins a pending or active long-press editing gesture
- **THEN** that edit is cancelled without creating or changing an entry
- **AND** lifting fingers does not open an editor or commit an edit

#### Scenario: Finger replacement or cancellation

- **WHEN** a pinch loses or gains a finger or is cancelled by the browser
- **THEN** the grid stops using the old finger pair without a zoom jump
- **AND** a subsequent two-finger gesture uses the new separation as its baseline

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

- **WHEN** the app is opened in mobile Safari or from the Home Screen, or the available viewport height changes
- **THEN** the application background reaches every viewport edge without a blank bottom band
- **AND** header controls remain below the top safe area and the dock stays above the bottom safe area

### Requirement: Calendar controls hidden in task views

While a task view is shown, the toolbar SHALL keep the sidebar toggle and Settings, SHALL show the task view's title in place of the date heading, and SHALL hide date navigation, Today, the search button, and the view dropdown. Date navigation and search shortcuts SHALL be inactive, and C SHALL focus the quick-add input when one is offered. On narrow screens the toolbar SHALL also omit the view dropdown in the calendar view, use controls at least 40px tall, and show the full heading above the calendar controls without overlap or clipping.

#### Scenario: Toolbar in a task view

- **WHEN** the Tomorrow task view is shown
- **THEN** the toolbar shows the sidebar toggle, the heading Tomorrow, and Settings, without date navigation, search, or the view dropdown

#### Scenario: Shortcuts in a task view

- **WHEN** the user presses the Right arrow key, T, or `/` outside an input in a task view
- **THEN** the view does not change and no search dialog opens
- **AND** pressing C focuses quick-add instead of opening a calendar draft

#### Scenario: Narrow toolbar

- **WHEN** the calendar view is shown at 390px wide
- **THEN** the toolbar shows the sidebar toggle, the full date heading, Previous, Today, Next, Search, and Settings, each control at least 40px tall, and no view dropdown

#### Scenario: Small phone and safe-area header

- **WHEN** the calendar is shown at 320px wide or with a nonzero top safe area
- **THEN** its full date heading has its own row above the calendar controls, without overlapping controls or horizontal page overflow
- **AND** opening the sidebar positions the drawer below the actual toolbar without covering its toggle
