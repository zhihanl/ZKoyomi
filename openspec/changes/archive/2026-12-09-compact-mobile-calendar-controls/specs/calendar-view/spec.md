## MODIFIED Requirements

### Requirement: Calendar controls hidden in task views

While a task view is shown, the toolbar SHALL keep the sidebar toggle and Settings, SHALL show the task view's title in place of the date heading, and SHALL hide date navigation, Today, the search button, and the view dropdown. Date navigation and search shortcuts SHALL be inactive, and C SHALL focus the quick-add input when one is offered. On narrow screens the calendar toolbar SHALL omit the view dropdown and visible date heading, retain the full date as an accessible heading, and arrange controls at least 40px tall on one row.

#### Scenario: Toolbar in a task view

- **WHEN** the Tomorrow task view is shown
- **THEN** the toolbar shows the sidebar toggle, the heading Tomorrow, and Settings, without date navigation, search, or the view dropdown

#### Scenario: Shortcuts in a task view

- **WHEN** the user presses the Right arrow key, T, or `/` outside an input in a task view
- **THEN** the view does not change and no search dialog opens
- **AND** pressing C focuses quick-add instead of opening a calendar draft

#### Scenario: Narrow toolbar

- **WHEN** the calendar view is shown at 390px wide
- **THEN** the toolbar shows the sidebar toggle, Previous, Today, Next, Search, and Settings on one row, each control at least 40px tall, without a visible date heading or view dropdown
- **AND** the full date remains an accessible heading and updates during date navigation

#### Scenario: Small phone and safe-area header

- **WHEN** the calendar is shown at 320px wide or with a nonzero top safe area
- **THEN** all toolbar controls fit on one row without overlap or horizontal page overflow
- **AND** opening the sidebar positions the drawer below the actual toolbar without covering its toggle

#### Scenario: Desktop and task headings stay visible

- **WHEN** the calendar is widened to desktop size or a task view is opened on mobile
- **THEN** the full date heading or task-view title respectively remains visible

### Requirement: Grouped right-aligned date controls

The toolbar SHALL place previous, Today, and next actions in a joined rounded rectangular control on its right side beside the view dropdown when available. The control SHALL use chevrons for previous/next, a Today label without a shortcut badge, and theme-appropriate borders and surfaces.

#### Scenario: Reference-oriented navigation group

- **WHEN** the calendar toolbar is shown at desktop width
- **THEN** the date heading remains on the left and the right-side controls are ordered left-to-right as joined date navigation, view dropdown, and Settings
- **AND** the group shows a left chevron, Today without a shortcut badge, and a right chevron separated by shared dividers

#### Scenario: Operate the grouped controls

- **WHEN** the user activates Previous range, Today, or Next range
- **THEN** the corresponding existing navigation action runs using the selected view mode
- **AND** each action remains a separately focusable button with an accessible name and visible focus

#### Scenario: Today keyboard shortcut

- **WHEN** the user presses T outside text editing or form controls
- **THEN** navigation returns to today without changing the selected view
- **AND** the same key while editing text does not navigate

#### Scenario: Narrow-screen toolbar

- **WHEN** the calendar uses its narrow-screen layout
- **THEN** the date heading is visually hidden and the view dropdown is omitted so the controls fit on one row without clipping or overlap
- **AND** the right-side controls retain their visual and keyboard traversal order of date navigation, Search, then Settings

### Requirement: Floating dock on narrow screens

On narrow screens the system SHALL show a floating dock 32px above the bottom safe-area inset, holding the Calendar/Tasks switch and a separate Add button as the only view switch. The dock SHALL hide while scrolling down the grid or a task list, reappear on scrolling up or at the top, stay hidden while the entry sheet or drawer is open, and show whenever a dock control has keyboard focus. The last hour and last task SHALL be scrollable into clear view.

#### Scenario: Switch views from the dock

- **WHEN** the user activates Tasks in the dock from the calendar grid
- **THEN** the Today task view opens, Tasks is identified as current in the dock, and the sidebar is not opened

#### Scenario: Hide while scrolling down

- **WHEN** the user scrolls the time grid downwards
- **THEN** the dock slides completely out of view, and scrolling back up brings it back

#### Scenario: Last entry stays reachable

- **WHEN** the dock is shown and the user scrolls the grid to its end
- **THEN** the 11 PM hour is fully visible above the dock
- **AND** the last task can likewise be scrolled above the dock in task views

#### Scenario: Add from the dock

- **WHEN** the user activates the Add button
- **THEN** the add sheet opens with focus in its text field and the dock is hidden until the sheet closes

#### Scenario: Dock clearance with system-managed safe areas

- **WHEN** the browser reports a zero or nonzero bottom safe-area inset
- **THEN** both the pill and Add button sit 32px above that inset
