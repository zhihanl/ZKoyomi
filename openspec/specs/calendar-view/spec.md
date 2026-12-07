# calendar-view Specification

## Purpose

The calendar view is ZKoyomi's main screen: a week/day time grid that shows events and tasks from connected providers on one timeline and lets the user edit them directly.

## Requirements

### Requirement: Week and day grid layout
The calendar view SHALL show a time grid with one column per visible day, an hour axis, and an all-day row above the grid. It SHALL support a 7-day week view and a single-day view, starting on the user's configured first day of the week.

#### Scenario: Open the calendar view
- **WHEN** the user opens the Calendar tab
- **THEN** the system shows the current week with one column per day, an hour axis, and an all-day row at the top

#### Scenario: Switch to day view
- **WHEN** the user selects the day view
- **THEN** the system shows a single day column for the focused date

### Requirement: Timed item rendering
The system SHALL render each timed event and timed task as a block in its day column, positioned and sized by its start and end time, and colored by its calendar.

#### Scenario: Timed event is shown as a block
- **WHEN** an event runs from 09:00 to 10:30 on a visible day
- **THEN** a block spans from the 09:00 line to the 10:30 line in that day's column, in the event's calendar color

#### Scenario: Item crossing midnight
- **WHEN** a timed item runs from 22:00 Monday to 02:00 Tuesday
- **THEN** the item is shown as two connected segments, 22:00-24:00 on Monday and 00:00-02:00 on Tuesday

### Requirement: Overlapping items share the column
The system SHALL lay out overlapping timed items side by side within a day column so that no item is hidden, and SHALL let an item expand into adjacent free space.

#### Scenario: Two overlapping events
- **WHEN** two events on the same day overlap in time
- **THEN** both are visible side by side, each taking part of the column width

#### Scenario: Non-overlapping item uses full width
- **WHEN** an event overlaps no other item on its day
- **THEN** it spans the full column width

### Requirement: Task placement on the calendar
The system SHALL place CalDAV tasks on the calendar according to their date fields: tasks with a start date-time render as blocks, tasks with only a due date-time render as a block ending at the due time with the default task length, date-only tasks render in the all-day row, and undated tasks are not shown.

#### Scenario: Task with start and due date-times
- **WHEN** a task has DTSTART 14:00 and DUE 15:00
- **THEN** it renders as a block from 14:00 to 15:00

#### Scenario: Task with start and duration
- **WHEN** a task has DTSTART 14:00 and DURATION 45 minutes
- **THEN** it renders as a block from 14:00 to 14:45

#### Scenario: Task with only a start date-time
- **WHEN** a task has DTSTART 14:00 and no DUE or DURATION
- **THEN** it renders as a block from 14:00 lasting the default task length

#### Scenario: Task with only a due date-time
- **WHEN** a task has DUE Friday 17:00 and no DTSTART, and the default task length is 30 minutes
- **THEN** it renders as a block from 16:30 to 17:00 on Friday

#### Scenario: Date-only task
- **WHEN** a task's start or due value is a date without a time
- **THEN** it renders in the all-day row on that date

#### Scenario: Undated task
- **WHEN** a task has no start or due value
- **THEN** it is not shown on the calendar

### Requirement: Task blocks show completion state
The system SHALL render tasks with a checkbox and SHALL render completed tasks in a visually muted, struck-through style distinct from events.

#### Scenario: Completed task appearance
- **WHEN** a visible task has status COMPLETED
- **THEN** its block shows a checked checkbox and muted, struck-through text

### Requirement: Complete a task from the calendar
The system SHALL let the user toggle a task's completion from its checkbox on the calendar and SHALL write the status change to the task's CalDAV server.

#### Scenario: Mark a task done
- **WHEN** the user checks an incomplete task's checkbox
- **THEN** the task immediately shows as completed and is saved as COMPLETED with a completion timestamp

#### Scenario: Reopen a completed task
- **WHEN** the user unchecks a completed task's checkbox
- **THEN** the task immediately shows as incomplete and is saved as NEEDS-ACTION without a completion timestamp

### Requirement: All-day row
The system SHALL show all-day and date-only items in a row above the time grid, drawing multi-day items as a single bar spanning their days and stacking bars into separate rows so that no two bars overlap.

#### Scenario: Multi-day all-day event
- **WHEN** an all-day event spans Monday through Wednesday
- **THEN** a single bar spans the Monday, Tuesday, and Wednesday columns in the all-day row

#### Scenario: Item extends beyond the visible range
- **WHEN** an all-day item starts before the first visible day or ends after the last visible day
- **THEN** its bar is clipped at the edge of the visible range and marked as continuing in that direction

#### Scenario: Overlapping all-day items stack
- **WHEN** two all-day items share at least one day
- **THEN** they are drawn in different rows of the all-day area

### Requirement: All-day row overflow
The system SHALL cap the all-day row at a fixed number of visible rows and SHALL replace hidden items on each day with a "+N more" control that reveals them.

#### Scenario: Too many all-day items
- **WHEN** a day has more all-day items than the visible row cap allows
- **THEN** that day shows a "+N more" control, where N is the number of hidden items

#### Scenario: Reveal hidden items
- **WHEN** the user activates a "+N more" control
- **THEN** the system shows all of that day's all-day items

### Requirement: Drag to create
The system SHALL let the user create an entry by dragging across empty space: dragging in the time grid creates a timed entry over the dragged range, and dragging in the all-day row creates an all-day entry over the dragged days.

#### Scenario: Create a timed entry
- **WHEN** the user drags from 10:00 to 11:00 on an empty part of a day column
- **THEN** a new entry from 10:00 to 11:00 is drafted and its editor opens

#### Scenario: Create an all-day entry
- **WHEN** the user drags across Tuesday and Wednesday in the all-day row
- **THEN** a new all-day entry spanning Tuesday and Wednesday is drafted and its editor opens

#### Scenario: Click without dragging on empty time
- **WHEN** the user clicks an empty slot without dragging
- **THEN** a new entry of the default length starting at that slot is drafted and its editor opens

### Requirement: Drag to move
The system SHALL let the user move an editable item by dragging it to another time or day, preserving its duration, and SHALL save the new times to the item's provider.

#### Scenario: Move an event to another day
- **WHEN** the user drags a 1-hour event from Monday 09:00 to Wednesday 14:00
- **THEN** the event shows on Wednesday from 14:00 to 15:00 and the change is saved

#### Scenario: Move a timed item into the all-day row
- **WHEN** the user drops a timed item into the all-day row on Thursday
- **THEN** the item becomes an all-day item on Thursday

#### Scenario: Move an all-day item into the time grid
- **WHEN** the user drops an all-day item onto 13:00 in a day column
- **THEN** the item becomes a timed item starting at 13:00 with the default length

### Requirement: Drag to resize
The system SHALL let the user change a timed item's start or end by dragging its top or bottom edge, and an all-day item's end by dragging its right edge, and SHALL save the change.

#### Scenario: Extend an event
- **WHEN** the user drags the bottom edge of a 09:00-10:00 event down to 11:00
- **THEN** the event shows 09:00-11:00 and the change is saved

#### Scenario: Resize cannot invert an item
- **WHEN** the user drags an item's end edge above its start
- **THEN** the item keeps a minimum length of one snap step

### Requirement: Snap to step
The system SHALL snap creating, moving, and resizing to a user-configurable time step in the time grid and to whole days in the all-day row.

#### Scenario: Snap while moving
- **WHEN** the snap step is 15 minutes and the user drops an item at 10:07
- **THEN** the item starts at 10:00 or 10:15, whichever is nearer

### Requirement: Cancel a drag
The system SHALL cancel an in-progress create, move, or resize when the user presses Escape, restoring the item to its original state without saving.

#### Scenario: Escape during a move
- **WHEN** the user presses Escape while dragging an item
- **THEN** the item returns to its original position and nothing is saved

### Requirement: Recurring item edits
The system SHALL, when the user moves or resizes an occurrence of a recurring item, apply the change to the whole series by default and SHALL apply it to only that occurrence when the user holds Ctrl (Cmd on macOS) while dropping.

#### Scenario: Move a whole series
- **WHEN** the user drops an occurrence of a weekly event 1 hour later without a modifier
- **THEN** every occurrence of the series moves 1 hour later

#### Scenario: Move one occurrence
- **WHEN** the user holds Ctrl while dropping an occurrence of a weekly event 1 hour later
- **THEN** only that occurrence moves and the rest of the series is unchanged

### Requirement: Optimistic edits with rollback
The system SHALL show the result of an edit immediately and SHALL restore the previous state and notify the user when the provider rejects or fails to save the change.

#### Scenario: Provider rejects a change
- **WHEN** the user moves an event and the provider returns an error
- **THEN** the event returns to its previous position and the user sees an error message

#### Scenario: Item changed elsewhere
- **WHEN** the user edits an item that was changed on the provider since it was loaded
- **THEN** the edit is not saved over the newer version, the item is refreshed from the provider, and the user is notified

### Requirement: Read-only items
The system SHALL show items from read-only calendars without move, resize, delete, or completion controls.

#### Scenario: Drag a read-only event
- **WHEN** the user tries to drag an event from a read-only calendar
- **THEN** the event does not move

### Requirement: Zoom the time grid
The system SHALL let the user zoom the time grid vertically with Ctrl (Cmd on macOS) plus the scroll wheel or a trackpad pinch, within minimum and maximum limits, keeping the time under the pointer in the same screen position. The zoom level SHALL persist across sessions.

#### Scenario: Zoom in at the pointer
- **WHEN** the pointer is over 14:00 and the user zooms in with Ctrl plus scroll
- **THEN** hours become taller and 14:00 stays under the pointer

#### Scenario: Scroll without modifier
- **WHEN** the user scrolls without holding Ctrl or Cmd
- **THEN** the grid scrolls normally and the zoom level is unchanged

#### Scenario: Zoom level remembered
- **WHEN** the user reloads the app after zooming
- **THEN** the grid opens at the same zoom level

### Requirement: Current time indicator
The system SHALL draw a horizontal line at the current time across today's column and keep it updated while the view is open.

#### Scenario: Today is visible
- **WHEN** the visible range includes today
- **THEN** a line marks the current time in today's column and moves as time passes

### Requirement: Initial scroll position
The system SHALL, when the calendar view opens, scroll the time grid so the current time is visible if today is in range, and to the start of the working day otherwise.

#### Scenario: Open on today
- **WHEN** the user opens the calendar during the current week
- **THEN** the current time is visible without scrolling

### Requirement: Date navigation
The system SHALL let the user move to the previous or next range, jump to today, and switch between week and day views using toolbar controls and keyboard shortcuts.

#### Scenario: Next week by keyboard
- **WHEN** the user presses the Right arrow key in week view
- **THEN** the view shows the following week

#### Scenario: Go to today
- **WHEN** the user presses T
- **THEN** the view shows the range containing today

#### Scenario: Shortcuts ignored while typing
- **WHEN** focus is in a text field and the user types T
- **THEN** the view does not navigate

### Requirement: Entry panel
The system SHALL open an entry panel when the user clicks an item, showing its details and allowing edits to title, times, all-day status, calendar, and completion (for tasks), and deletion.

#### Scenario: Open an item
- **WHEN** the user clicks an event without dragging
- **THEN** the entry panel opens with that event's details

#### Scenario: Delete the open entry
- **WHEN** the entry panel is open for an editable item and the user presses Delete
- **THEN** the item is removed from the calendar and deleted from its provider

#### Scenario: Close the panel
- **WHEN** the entry panel is open and the user presses Escape
- **THEN** the panel closes

### Requirement: Calendar visibility and color
The system SHALL list the connected calendars with their colors and SHALL let the user show or hide each calendar, persisting the choice.

#### Scenario: Hide a calendar
- **WHEN** the user hides a calendar in the calendar list
- **THEN** that calendar's items disappear from the grid and stay hidden after reload
