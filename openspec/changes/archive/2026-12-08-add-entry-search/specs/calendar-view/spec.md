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

#### Scenario: Search button
- **WHEN** Calendar view is shown
- **THEN** a search button with a magnifying glass icon appears beside the date navigation controls, styled like the other toolbar controls, and activating it opens the search dialog

### Requirement: Calendar controls hidden in task views
While a task view is shown, the toolbar SHALL keep the sidebar toggle and Settings, SHALL show the task view's title in place of the date heading, and SHALL hide date navigation, Today, the search button, and the view dropdown. Date navigation and search shortcuts SHALL be inactive, and C SHALL focus the quick-add input when one is offered.

#### Scenario: Toolbar in a task view
- **WHEN** the Tomorrow task view is shown
- **THEN** the toolbar shows the sidebar toggle, the heading Tomorrow, and Settings, without date navigation, search, or the view dropdown

#### Scenario: Shortcuts in a task view
- **WHEN** the user presses the Right arrow key, T, or `/` outside an input in a task view
- **THEN** the view does not change and no search dialog opens
- **AND** pressing C focuses quick-add instead of opening a calendar draft
