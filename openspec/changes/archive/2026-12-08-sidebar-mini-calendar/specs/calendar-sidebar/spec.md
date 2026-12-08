## ADDED Requirements

### Requirement: Sidebar month calendar

Calendar view SHALL show a month calendar card above calendar groups, with month navigation and date buttons. It SHALL follow the configured first weekday and display timezone. Tasks view SHALL NOT show the card.

#### Scenario: Browse months

- **WHEN** a user activates a month arrow
- **THEN** the card shows the adjacent month without navigating the main grid

#### Scenario: Select a day

- **WHEN** a user selects a date in the card
- **THEN** the main calendar focuses that date without changing its view mode

#### Scenario: Navigate the main calendar

- **WHEN** the focused date changes through main calendar navigation
- **THEN** the card shows that date's month

### Requirement: Quick date jump

The month and year header SHALL open an accessible date selector. Selecting a date SHALL focus it in the main calendar and display its month in the card; cancellation SHALL leave navigation unchanged.

#### Scenario: Jump to another year

- **WHEN** a user selects a date in another year from the header date selector
- **THEN** the main calendar focuses that date and the card displays its month

### Requirement: Move entries to sidebar dates

Users SHALL be able to drag editable events and tasks from the calendar grid to a card date to move their start to that date. Moves SHALL preserve all-day status, local start time and duration, and SHALL use existing provider update and recurring-edit safeguards.

#### Scenario: Move a multi-day entry

- **WHEN** a user drops a multi-day entry on a date
- **THEN** its start date becomes that date and its duration remains unchanged

#### Scenario: Cancel or reject a move

- **WHEN** the user cancels a drag or recurring scope selection, or the provider rejects the move
- **THEN** the entry retains its committed schedule and errors are reported

#### Scenario: Read-only entry

- **WHEN** a user attempts to drag a read-only entry to a date
- **THEN** no change is saved
