# Calendar View Delta

## MODIFIED Requirements

### Requirement: Week and day grid layout
The calendar view SHALL show a time grid with one column per visible day, an hour axis, and an all-day row above the grid. It SHALL support a 7-day week view, a three-day view, and a single-day view. Week view SHALL start on the user's configured first day of the week; three-day and day views SHALL start on the focused date in the display timezone.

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

### Requirement: Date navigation
The system SHALL let the user move to the previous or next range, jump to today, and switch between week, three-day, and day views using an accessible toolbar dropdown. Existing keyboard shortcuts SHALL remain functional. Previous/next navigation SHALL advance by 7, 3, or 1 calendar days according to the selected view.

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

### Requirement: Timed item rendering
The system SHALL render each timed event and timed task as a block in its day column, positioned and sized by its start and end time, and colored by its calendar. The title SHALL be visually prominent, with a secondary time range below it when space permits.

#### Scenario: Timed event is shown as a block
- **WHEN** an event runs from 09:00 to 10:30 on a visible day
- **THEN** a block spans from the 09:00 line to the 10:30 line in that day's column, in the event's calendar color
- **AND** its title is shown above its time range when two lines fit

#### Scenario: Item crossing midnight
- **WHEN** a timed item runs from 22:00 Monday to 02:00 Tuesday
- **THEN** the item is shown as two connected segments, 22:00-24:00 on Monday and 00:00-02:00 on Tuesday
- **AND** each segment's time label represents the full item range with date context identifying the overnight end

### Requirement: Overlapping items share the column
The system SHALL lay out overlapping timed items side by side within the usable item area of a day column so that no item is hidden, and SHALL let an item expand into adjacent free space within that area. The usable item area SHALL exclude a continuous right-hand creation gutter.

#### Scenario: Two overlapping events
- **WHEN** two events on the same day overlap in time
- **THEN** both are visible side by side, each taking part of the usable item area
- **AND** neither occupies the right-hand creation gutter

#### Scenario: Non-overlapping item uses full width
- **WHEN** an event overlaps no other item on its day
- **THEN** it spans the usable item area while leaving the right-hand creation gutter unobstructed

#### Scenario: Expansion beside overlapping tasks
- **WHEN** overlapping events or tasks leave adjacent lanes free
- **THEN** items can expand into those free lanes without covering the creation gutter

### Requirement: Drag to create
The system SHALL let the user create an entry by dragging across empty space: dragging in the time grid creates a timed entry over the dragged range, and dragging in the all-day row creates an all-day entry over the dragged days. Each timed day column SHALL retain a right-hand creation gutter even when its visible times are occupied by events or tasks.

#### Scenario: Create a timed entry
- **WHEN** the user drags from 10:00 to 11:00 on an empty part of a day column
- **THEN** a new entry from 10:00 to 11:00 is drafted and its editor opens

#### Scenario: Create an all-day entry
- **WHEN** the user drags across Tuesday and Wednesday in the all-day row
- **THEN** a new all-day entry spanning Tuesday and Wednesday is drafted and its editor opens

#### Scenario: Click without dragging on empty time
- **WHEN** the user clicks an empty slot without dragging
- **THEN** a new entry of the default length starting at that slot is drafted and its editor opens

#### Scenario: Drag beside a fully occupied time range
- **WHEN** the user drags in the right-hand creation gutter beside events or tasks covering the dragged time range
- **THEN** a new timed entry is drafted using the normal snapping rules and its editor opens
- **AND** no neighboring event or task is moved, resized, or opened

#### Scenario: Click in the creation gutter
- **WHEN** the user clicks the right-hand creation gutter without dragging beside an existing entry
- **THEN** a default-length timed draft opens at the selected snapped time without changing that entry

#### Scenario: Creation gutter in week and day views
- **WHEN** the user switches between week, three-day, and day views or changes the viewport width
- **THEN** each visible timed day column retains an unobstructed creation gutter

### Requirement: Calendar visibility and color
The system SHALL list the connected calendars with their colors and SHALL let the user show or hide each calendar, persisting the choice. Each color marker SHALL remain circular and retain its size when a long calendar name constrains the row, regardless of provider.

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

## ADDED Requirements

### Requirement: Grouped right-aligned date controls
The toolbar SHALL place previous, Today, and next actions in a joined rounded rectangular control on its right side beside the view dropdown. The control SHALL use chevrons for previous/next, a Today label without a shortcut badge, and theme-appropriate borders and surfaces.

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
- **WHEN** the viewport cannot fit the date heading and all toolbar controls on one line
- **THEN** the layout truncates the heading or reflows without clipping or overlapping the navigation group, view dropdown, or Settings action
- **AND** their relative visual and keyboard traversal order remains date navigation, view dropdown, then Settings

### Requirement: Consistent calendar control styling
All calendar toolbar buttons and the sidebar Create button SHALL share the reference Today control's rounded-box treatment, themed surface, border, typography, and interaction states. The view dropdown SHALL use the same visual treatment. This styling SHALL NOT restyle buttons inside the editor or settings dialogs.

#### Scenario: Shared toolbar and Create styling
- **WHEN** the calendar toolbar and sidebar Create button are visible
- **THEN** navigation, Today, Settings, the view dropdown, and Create have consistent surfaces, borders, text styling, and corner treatment
- **AND** date navigation remains joined while standalone controls have individually rounded corners
- **AND** Create retains its full-width sidebar layout

#### Scenario: Control states and themes
- **WHEN** the user hovers, focuses, or encounters a disabled calendar toolbar or Create control in either theme
- **THEN** its state is clearly distinguishable with consistent themed styling and visible keyboard focus where applicable
- **AND** the styling change does not alter editor or settings dialog buttons

### Requirement: Consistent Create button shape
The calendar's Create button SHALL use a rounded rectangular shape consistent with the other application buttons rather than a pill shape, while preserving its existing creation action and keyboard accessibility.

#### Scenario: Create button appearance
- **WHEN** the calendar sidebar is visible
- **THEN** the Create button has rounded rectangular corners consistent with the other buttons rather than semicircular ends

#### Scenario: Activate the restyled Create button
- **WHEN** the user clicks the Create button or activates it using the keyboard
- **THEN** the normal new-entry draft and editor open

### Requirement: Distinct rounded grid entries
The system SHALL render events and tasks with visibly rounded corners and larger titles in both the timed grid and all-day row. Consecutive timed entries SHALL remain visually distinct without changing their start/end positions or represented durations.

#### Scenario: Consecutive event and task
- **WHEN** an event ends at the same time that a task starts in the same lane
- **THEN** both blocks have visibly rounded corners and separate readable titles
- **AND** their shared time boundary remains correctly positioned

#### Scenario: Completed and read-only items
- **WHEN** completed tasks or read-only entries are visible
- **THEN** they receive the same rounded shape and title hierarchy while retaining completion styling and existing interaction restrictions

#### Scenario: All-day entries
- **WHEN** all-day events or date-only tasks appear above the timed grid
- **THEN** their bars have rounded corners and larger titles while retaining multi-day continuation cues, completion controls, stacking, and overflow behavior
- **AND** they do not show fabricated clock-time ranges

### Requirement: Display-zone time ranges on timed entries
The system SHALL show a secondary start-to-end time range beneath each timed event or task title when space permits, using the active display timezone and a 12-hour format with minutes and meridiem at each endpoint. Formatting SHALL NOT change stored times.

#### Scenario: Event time range
- **WHEN** a visible event runs from 09:00 to 13:20 in the display timezone and its block has room for two lines
- **THEN** the title is larger than before this change and its secondary line reads `9:00am - 1:20pm`

#### Scenario: Task time range
- **WHEN** a timed task's displayed interval is 14:00 to 14:30 and its block has room for two lines
- **THEN** its title appears above `2:00pm - 2:30pm` without covering the completion checkbox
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
