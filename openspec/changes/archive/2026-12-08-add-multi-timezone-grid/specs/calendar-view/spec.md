# Spec Delta

## MODIFIED Requirements

### Requirement: Week and day grid layout
The calendar SHALL show a time grid with a column per visible day, an all-day row, and time-zone clock columns before the day columns. The display zone SHALL be right-most; its header SHALL toggle secondary zones. Settings SHALL manage adding and removing zones. The grid SHALL support week, three-day, and day views. Week SHALL start on the configured first weekday; three-day and day views SHALL start on the focused date in the display zone.

#### Scenario: Open the calendar view
- **WHEN** the user opens the Calendar tab
- **THEN** the system shows the current week with one column per day, an hour axis, and an all-day row at the top

#### Scenario: Switch to day view
- **WHEN** the user selects the day view
- **THEN** the system shows a single day column for the focused date

#### Scenario: Switch to three-day view
- **WHEN** the user selects the three-day view
- **THEN** the system shows the focused date and the next two consecutive calendar dates, each with a timed column and aligned all-day area

#### Scenario: Three-day range across a daylight-saving transition
- **WHEN** the three-day range crosses a daylight-saving transition in the display timezone
- **THEN** it still spans exactly three local calendar dates with local-midnight range boundaries

#### Scenario: Time-zone headers
- **WHEN** the calendar grid is shown
- **THEN** the compact axis heading shows evenly spaced time-zone labels with the primary label acting as a collapse toggle
- **AND** time-zone clock columns appear before the day columns, with the display time zone nearest the day columns

#### Scenario: Hourly grid dividers
- **WHEN** the timed grid is shown
- **THEN** horizontal dividers mark hour boundaries only, regardless of the configured snap interval

### Requirement: Display-zone time ranges on timed entries
The system SHALL show a secondary start-to-end time range beneath each timed event or task title when space permits, using the active display timezone and the time format selected in General settings. Formatting SHALL NOT change stored times.

#### Scenario: Event time range
- **WHEN** a visible event runs from 09:00 to 13:20 in the display timezone and its block has room for two lines
- **THEN** the title is larger than before this change and its secondary line reads `9:00am - 1:20pm` in 12-hour format or `09:00 - 13:20` in 24-hour format

#### Scenario: Task time range
- **WHEN** a timed task's displayed interval is 14:00 to 14:30 and its block has room for two lines
- **THEN** its title appears above `2:00pm - 2:30pm` in 12-hour format or `14:00 - 14:30` in 24-hour format without covering the completion checkbox
- **AND** the range uses the task's existing normalized display interval without changing its provider timing shape

#### Scenario: Display timezone changes
- **WHEN** the display timezone changes
- **THEN** entry labels update to the new local start/end times consistently with their grid positions
- **AND** no provider write is issued just to update the labels

#### Scenario: Daylight-saving offset change
- **WHEN** an entry spans a daylight-saving transition in the display timezone
- **THEN** each endpoint is formatted using the offset applicable to its instant

#### Scenario: Small block or crowded lane
- **WHEN** a block is too short for two lines or its lane is narrow
- **THEN** its title takes priority and text is clipped or truncated within the block instead of enlarging it or covering neighboring entries
- **AND** the complete title and time range remain available through its accessible name and hover text
- **AND** editable task completion controls remain operable
