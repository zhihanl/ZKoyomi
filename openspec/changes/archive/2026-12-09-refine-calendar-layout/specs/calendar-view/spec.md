# Spec Delta

## ADDED Requirements

### Requirement: Calendar fills the viewport

The calendar screen SHALL fill the viewport height without page scrolling: the toolbar, day headings, and all-day row stay in place and the time grid takes the remaining height with its own vertical scrollbar, leaving no blank space below the grid.

#### Scenario: Tall viewport with few all-day rows

- **WHEN** the calendar opens in a viewport taller than the grid's fixed parts with a single all-day row
- **THEN** the time grid's scroll area extends to the bottom edge of the viewport with no blank band below it

#### Scenario: Many all-day rows

- **WHEN** the all-day row grows to its visible row cap
- **THEN** the time grid's scroll area shrinks so the page itself does not scroll and the grid's bottom edge stays at the viewport's bottom edge

#### Scenario: Window resize

- **WHEN** the window height changes while the calendar is open
- **THEN** the time grid's scroll area follows the new height without leaving a gap or overflowing the page

## MODIFIED Requirements

### Requirement: Timed item rendering

The system SHALL render each timed event and timed task as a block in its day column, positioned and sized by its start and end time, and colored by its calendar, unless its displayed span touches three or more display-zone dates, in which case it SHALL be rendered in the all-day row instead. The title SHALL be visually prominent, with a secondary time range below it when space permits.

#### Scenario: Timed event is shown as a block

- **WHEN** an event runs from 09:00 to 10:30 on a visible day
- **THEN** a block spans from the 09:00 line to the 10:30 line in that day's column, in the event's calendar color
- **AND** its title is shown above its time range when two lines fit

#### Scenario: Item crossing midnight

- **WHEN** a timed item runs from 22:00 Monday to 02:00 Tuesday
- **THEN** the item is shown as two connected segments, 22:00-24:00 on Monday and 00:00-02:00 on Tuesday
- **AND** each segment's time label represents the full item range with date context identifying the overnight end

#### Scenario: Item spanning three or more dates

- **WHEN** a timed item runs from 22:00 Monday to 02:00 Wednesday in the display time zone
- **THEN** no block for it appears in the Monday, Tuesday, or Wednesday timed columns
- **AND** it is shown as a single bar in the all-day row spanning Monday through Wednesday

#### Scenario: Item ending at midnight

- **WHEN** a timed item runs from 22:00 Monday to 00:00 Wednesday in the display time zone
- **THEN** it touches only Monday and Tuesday and is rendered as two timed segments, not in the all-day row

### Requirement: All-day row

The system SHALL show all-day and date-only items, and timed items whose displayed span touches three or more display-zone dates, in a row above the time grid, drawing multi-day items as a single bar spanning their days and stacking bars into separate rows so that no two bars overlap. A bar for a timed item SHALL show its start time at the bar's left edge and its end time at the bar's right edge, each omitted when that end of the item lies outside the visible range.

#### Scenario: Multi-day all-day event

- **WHEN** an all-day event spans Monday through Wednesday
- **THEN** a single bar spans the Monday, Tuesday, and Wednesday columns in the all-day row

#### Scenario: Item extends beyond the visible range

- **WHEN** an all-day item starts before the first visible day or ends after the last visible day
- **THEN** its bar is clipped at the edge of the visible range and marked as continuing in that direction

#### Scenario: Overlapping all-day items stack

- **WHEN** two all-day items share at least one day
- **THEN** they are drawn in different rows of the all-day area

#### Scenario: Multi-day timed event bar

- **WHEN** a timed event runs from Monday 15:00 to Wednesday 11:00 in the display time zone and all three days are visible
- **THEN** its bar spans Monday through Wednesday with `3:00pm` (or `15:00` in 24-hour format) at the left edge, the title beside it, and `11:00am` (or `11:00`) at the right edge
- **AND** its accessible name and hover text include the full date-and-time range

#### Scenario: Multi-day timed bar clipped by the visible range

- **WHEN** a timed item in the all-day row started before the first visible day
- **THEN** its bar shows the continuation marker at the left edge and no start time, while the end time still appears at the right edge if the end day is visible

#### Scenario: Multi-day timed task bar

- **WHEN** a task starts Monday 09:00 and is due Wednesday 17:00 in the display time zone
- **THEN** it renders as an all-day-row bar with its completion checkbox, the start time at the left edge, and the due time at the right edge

### Requirement: Drag to move

The system SHALL let the user move an editable item by dragging it to another time or day, preserving its duration, and SHALL save the new times to the item's provider. A timed item shown in the all-day row SHALL move by whole days, keeping its clock times. While an item is dragged, its moving preview SHALL look like the item itself, with the same calendar colour, title, time text, completion checkbox, and repeat indicator, and no dashed outline.

#### Scenario: Move an event to another day

- **WHEN** the user drags a 1-hour event from Monday 09:00 to Wednesday 14:00
- **THEN** the event shows on Wednesday from 14:00 to 15:00 and the change is saved

#### Scenario: Dragged entry keeps its appearance

- **WHEN** the user drags a timed task across the grid
- **THEN** the preview that follows the pointer is drawn as a normal task block in the task's calendar colour with its title, time text, and checkbox, while the original block stays in place faded until the drop is saved

#### Scenario: Move a timed item into the all-day row

- **WHEN** the user drops a timed item from a day column into the all-day row on Thursday
- **THEN** the item becomes an all-day item on Thursday

#### Scenario: Move an all-day item into the time grid

- **WHEN** the user drops an all-day item onto 13:00 in a day column
- **THEN** the item becomes a timed item starting at 13:00 with the default length

#### Scenario: Move a multi-day timed bar along the all-day row

- **WHEN** the user drags a bar for a timed event running Monday 15:00 to Wednesday 11:00 so that it starts on Tuesday
- **THEN** the event is saved as Tuesday 15:00 to Thursday 11:00 and remains a timed event

#### Scenario: Move a multi-day timed bar into the time grid

- **WHEN** the user drops a multi-day timed bar onto 13:00 in a day column
- **THEN** the item becomes a timed item starting at 13:00 with the default length, as for an all-day item

### Requirement: Drag to resize

The system SHALL let the user change a timed item's start or end by dragging its top or bottom edge, and an all-day item's end by dragging its right edge, and SHALL save the change. The right edge of a multi-day timed bar SHALL change its end date by whole days while keeping its end clock time.

#### Scenario: Extend an event

- **WHEN** the user drags the bottom edge of a 09:00-10:00 event down to 11:00
- **THEN** the event shows 09:00-11:00 and the change is saved

#### Scenario: Resize cannot invert an item

- **WHEN** the user drags an item's end edge above its start
- **THEN** the item keeps a minimum length of one snap step

#### Scenario: Resize a multi-day timed bar

- **WHEN** the user drags the right edge of a bar for an event running Monday 15:00 to Wednesday 11:00 onto Thursday
- **THEN** the event is saved as Monday 15:00 to Thursday 11:00
- **AND** dragging the edge back onto Monday or Tuesday keeps the end no earlier than the end time on the day after the start, so the event never becomes shorter than one day

### Requirement: Type-appropriate editor fields

The editor SHALL place the calendar or task-list selector at its upper left and the entry type at its upper right. It SHALL show fields relevant to the entry type and supported by the selected provider, and SHALL preserve the entry's type when editing an existing item. Tasks SHALL be able to have no date. A new draft SHALL start with the type the user last chose for a draft in that browser, falling back to event when no writable task list can take a task.

#### Scenario: Switch draft type

- **WHEN** the user switches a new draft between event and task
- **THEN** relevant controls and writable compatible calendars or task lists are shown, and the selected destination is valid for the type

#### Scenario: Remember the last draft type

- **WHEN** the user switches a new draft to task, then starts another draft, including after reloading the app
- **THEN** the new draft opens as a task in a writable task list, and switching a draft back to event makes later drafts open as events

#### Scenario: Remembered type without a destination

- **WHEN** the last draft type was task but no writable calendar supports tasks
- **THEN** the new draft opens as an event

#### Scenario: No compatible destination

- **WHEN** no writable calendar or task list supports the selected type
- **THEN** the editor explains the problem and prevents saving

#### Scenario: Existing task

- **WHEN** the user opens a task
- **THEN** task completion is available and event-only fields are not shown

#### Scenario: Remove a task's date

- **WHEN** the user clears the date of a task in the editor and saves
- **THEN** the task is saved without start or due values, leaves the calendar grid, and appears in Inbox

#### Scenario: Schedule an undated task

- **WHEN** the user opens an undated task and sets a date
- **THEN** the task is saved with that date and appears in the matching calendar and task views

### Requirement: Zoom the time grid

The system SHALL let the user zoom the time grid vertically with Ctrl (Cmd on macOS) plus the scroll wheel or a trackpad pinch, within minimum and maximum limits, keeping the time under the pointer in the same screen position. The minimum zoom SHALL be the level at which 24 hours exactly fill the time grid's visible height, so the grid can never be zoomed out further than fitting the whole day; the maximum SHALL remain a fixed limit. The zoom level SHALL persist across sessions.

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

### Requirement: Collapsible application sidebar

The system SHALL display a sidebar extending to the top of the desktop application, containing the ZKoyomi home link, with the toolbar and calendar beside it. One toolbar toggle immediately before the date heading SHALL hide or reopen the sidebar and expose its expanded state accessibly. The sidebar SHALL scroll independently of the toolbar and calendar when its content is taller than the viewport.

#### Scenario: Expanded desktop layout

- **WHEN** the calendar opens at desktop width
- **THEN** the sidebar is expanded, the ZKoyomi home link is in the sidebar, and the toolbar and grid begin beside it
- **AND** the sidebar toggle is immediately to the left of the date heading

#### Scenario: Collapse and reopen on desktop

- **WHEN** the user activates the sidebar toggle to collapse the sidebar
- **THEN** the sidebar is hidden, the calendar gains the available width, and the same toggle remains available before the date heading
- **AND** activating the toggle again restores the sidebar without changing the displayed date, calendar view, or visibility selections

#### Scenario: Accessible toggle

- **WHEN** the sidebar is opened or closed
- **THEN** the toggle's accessible name and expanded state communicate its action and current state
- **AND** the toggle is operable by keyboard and has visible focus

#### Scenario: Long sidebar on desktop

- **WHEN** the sidebar's groups and calendars are taller than the viewport at desktop width
- **THEN** the sidebar scrolls within its own column and the toolbar, day headings, and all-day row stay fixed at the top of the window while it scrolls

### Requirement: Display-zone time ranges on timed entries

The system SHALL show a secondary start-to-end time range beneath each timed event or task title when space permits, using the active display timezone and the time format selected in General settings. When the block cannot show that second line, the system SHALL append the start time to the title line instead. Formatting SHALL NOT change stored times.

#### Scenario: Event time range

- **WHEN** a visible event runs from 09:00 to 13:20 in the display timezone and its block has room for two lines
- **THEN** the title is larger than before this change and its secondary line reads `9:00am - 1:20pm` in 12-hour format or `09:00 - 13:20` in 24-hour format
- **AND** the title line carries no start-time suffix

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

#### Scenario: Short block shows the start time

- **WHEN** an event titled `Standup` starts at 09:00 and its block is too short for a second line, whether because it is brief or because the grid is zoomed out
- **THEN** its single line reads `Standup, 9:00am` in 12-hour format or `Standup, 09:00` in 24-hour format, truncated with an ellipsis if the lane is too narrow
- **AND** the complete title and time range remain available through its accessible name and hover text

#### Scenario: Narrow lane with room for two lines

- **WHEN** a block is tall enough for two lines but its lane is too narrow for the time range line
- **THEN** the start time is appended to the title line and no second line is shown

#### Scenario: Small block or crowded lane

- **WHEN** a block is too short for two lines or its lane is narrow
- **THEN** its title takes priority and text is clipped or truncated within the block instead of enlarging it or covering neighboring entries
- **AND** the complete title and time range remain available through its accessible name and hover text
- **AND** editable task completion controls remain operable
