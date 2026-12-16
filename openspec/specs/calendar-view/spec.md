# calendar-view Specification

## Purpose

The calendar view is ZKoyomi's main screen: a week/day time grid that shows events and tasks from connected providers on one timeline and lets the user edit them directly.

## Requirements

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

### Requirement: Task placement on the calendar

The system SHALL place CalDAV tasks on the calendar according to their date fields: tasks with a start date-time render as blocks, tasks with only a due date-time render as a block ending at the due time with the default task length, date-only tasks render in the all-day row, and undated tasks are not shown on the grid but remain available to task views. Recurring tasks SHALL render each occurrence in the visible range regardless of how the CalDAV server evaluates time-range filters for VTODO components: occurrence expansion and range filtering for tasks SHALL happen in the app, not on the server.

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
- **AND** it is retained and shown in the Inbox task view

#### Scenario: Recurring task

- **WHEN** a task repeats daily and the week view is shown
- **THEN** one occurrence renders on each day of the visible week, and completing one occurrence does not complete the others

#### Scenario: Recurring task on a server that matches only the master

- **WHEN** a weekly task started six weeks ago on a CalDAV server whose VTODO time-range filter ignores RRULE, and the current week is shown
- **THEN** this week's occurrence still renders on the grid, matching what the task views and any mirrored Google events show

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

### Requirement: All-day row overflow
The system SHALL cap the all-day row at a fixed number of visible rows and SHALL replace hidden items on each day with a "+N more" control that reveals them.

#### Scenario: Too many all-day items
- **WHEN** a day has more all-day items than the visible row cap allows
- **THEN** that day shows a "+N more" control, where N is the number of hidden items

#### Scenario: Reveal hidden items
- **WHEN** the user activates a "+N more" control
- **THEN** the system shows all of that day's all-day items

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

Recurring moves, resizes, and changed editor saves other than task completion SHALL require an explicit This occurrence/All occurrences/Cancel choice before writing. This occurrence edits SHALL detach the entry. Ctrl/Cmd SHALL NOT bypass this choice. Rule changes SHALL allow only All occurrences with an explanation. Completing a task SHALL remain prompt-free and detach it, applying any other editor changes only to the independent task.

#### Scenario: Move a whole series

- **WHEN** the user drops an occurrence of a weekly event 1 hour later and chooses All occurrences
- **THEN** every occurrence of the series moves 1 hour later

#### Scenario: Move one occurrence

- **WHEN** the user drops an occurrence of a weekly event 1 hour later and chooses This occurrence
- **THEN** only that occurrence moves and the rest of the series is unchanged
- **AND** the selected occurrence becomes an independent non-recurring entry with a new identity and its original position is excluded from the series

#### Scenario: Convert an all-day series to timed entries

- **WHEN** the user drags a later all-day occurrence into the timed grid and chooses All occurrences
- **THEN** the whole series becomes timed at the dropped local time and duration without re-anchoring the master to the clicked occurrence
- **AND** recurrence dates, exclusions, exceptions, and linked task completion history are converted consistently while preserving the repeat pattern and local timezone behavior

#### Scenario: Resize an occurrence

- **WHEN** the user resizes a recurring event or task and releases the pointer
- **THEN** scope selection appears before a write and the chosen scope controls which occurrences are resized

#### Scenario: Save changed editor fields

- **WHEN** the user changes editable occurrence fields and saves a recurring entry without completing it
- **THEN** the system prompts for occurrence or series scope and applies those changes only to the chosen scope

#### Scenario: Change a repeat rule

- **WHEN** the user changes Repeat and saves without completing the recurring task
- **THEN** the prompt explains that the rule affects All occurrences and offers that choice or Cancel
- **AND** This occurrence is unavailable rather than silently applying a series change

#### Scenario: Cancel a scoped edit

- **WHEN** the user cancels the scope prompt after a recurring move, resize, or editor save
- **THEN** no provider write is issued, a gesture returns to its prior placement, and an editor retains its unsaved fields

#### Scenario: Modifier does not skip confirmation

- **WHEN** the user holds Ctrl or Cmd while dropping a recurring occurrence
- **THEN** the scope prompt still appears and no action scope is committed without an explicit choice

#### Scenario: Completion is occurrence-only

- **WHEN** the user completes a recurring task using a checkbox on the grid or in the editor
- **THEN** only that occurrence becomes an independent completed task without a scope prompt and other occurrences remain unchanged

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

The system SHALL let the user move to the previous or next range, jump to today, and switch between week, three-day, and day views using an accessible toolbar dropdown, and SHALL show a search button beside the date navigation controls that opens the entry search dialog. Existing keyboard shortcuts SHALL remain functional and `/` SHALL open search. Previous/next navigation SHALL advance by 7 calendar days in week view and by 1 calendar day in three-day and day views, so the three-day view slides one day at a time.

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
- **THEN** the focused date advances or retreats by one calendar day and the grid and heading show the resulting three days

#### Scenario: Today in three-day view

- **WHEN** the user activates Today in three-day view
- **THEN** the grid shows today and the next two calendar dates and the dropdown still selects 3 days

#### Scenario: Keyboard and narrow-screen view selection

- **WHEN** the user operates the view dropdown using a keyboard or on a narrow screen
- **THEN** all three options remain available, the selected option is exposed accessibly, and native selection keys do not trigger calendar navigation

#### Scenario: View dropdown fits its label

- **WHEN** the view dropdown shows Day, 3 days, or Week in any browser, operating system, font, or zoom level
- **THEN** the full current label and a consistent chevron are visible inside the control, the label is never clipped or truncated, the control keeps the 28px toolbar control height, and its width is the same for every option

#### Scenario: Focused or open dropdown stays in place

- **WHEN** the view dropdown receives focus, shows its focus ring, or is opened with the mouse or keyboard
- **THEN** the label remains inside the control at its toolbar position and is not displaced below the toolbar or separated from its chevron

#### Scenario: Search button

- **WHEN** Calendar view is shown
- **THEN** a search button with a magnifying glass icon appears beside the date navigation controls, styled like the other toolbar controls, and activating it opens the search dialog

### Requirement: Entry panel
The system SHALL open an anchored entry editor when the user clicks an item, showing its details and allowing edits to title, times, all-day status, calendar, and completion (for tasks), and deletion.

#### Scenario: Open an item
- **WHEN** the user clicks an event without dragging
- **THEN** the entry editor opens near that event's visible block with its details

#### Scenario: Delete the open entry
- **WHEN** the entry editor is open for an editable item and the user presses Delete
- **THEN** the item is removed from the calendar and deleted from its provider

#### Scenario: Close the panel
- **WHEN** the entry editor is open and the user presses Escape
- **THEN** the editor closes

### Requirement: Calendar visibility and color
The system SHALL list enabled calendars with their effective display colors and let users show or hide each on the grid using a right-aligned eye button, persisting the choice per browser. Hidden calendars SHALL use a crossed-out eye and faded names and dots. Checkboxes SHALL NOT control calendar visibility, and activating a name SHALL NOT toggle it. Disabled calendars SHALL NOT appear. Color markers SHALL remain circular and fixed-size even with long names.

#### Scenario: Hide a calendar
- **WHEN** the user hides a calendar using its eye button in the calendar list
- **THEN** that calendar's items disappear from the grid and stay hidden after reload
- **AND** its eye is crossed out and its name and color dot are faded

#### Scenario: Long Google calendar name
- **WHEN** a Google calendar has a name wider than the available sidebar row
- **THEN** its color marker remains circular and the same size as other calendar markers
- **AND** the right-aligned eye and overflow buttons remain usable and the full name remains accessible

#### Scenario: Long CalDAV collection name
- **WHEN** a CalDAV collection has a name wider than the available sidebar row
- **THEN** its color marker remains circular and the visibility control remains usable

#### Scenario: Re-enable a calendar
- **WHEN** a calendar is re-enabled after being disabled app-wide
- **THEN** its previous browser-local grid visibility choice is retained

#### Scenario: Calendar name is not a visibility control
- **WHEN** the user activates a calendar name in Calendar mode
- **THEN** its visibility does not change and no visibility checkbox is present

### Requirement: Draft remains visible while editing
The system SHALL display a distinct unsaved block for a calendar-created draft while its editor is open, including its selected time or all-day span, title, and calendar color. Changes to valid draft fields SHALL update the block without creating a provider item.

#### Scenario: Finish dragging a timed draft
- **WHEN** the user drags a time range and releases the pointer
- **THEN** the draft block remains visible over that range and the editor opens beside it

#### Scenario: Change a draft
- **WHEN** the user changes a draft's title, calendar, or valid time range
- **THEN** the unsaved block reflects the change

#### Scenario: Dismiss or save a draft
- **WHEN** the user dismisses a draft or saves it successfully
- **THEN** the unsaved block disappears and dismissal does not create an item

#### Scenario: Save fails
- **WHEN** the provider rejects a draft
- **THEN** the editor and draft remain visible with an error

#### Scenario: All-day draft
- **WHEN** the user creates an all-day draft in the all-day row
- **THEN** its unsaved block remains visible across the selected days while editing

### Requirement: Editor positioning and accessibility
The editor SHALL be placed beside the visible draft or selected item without obscuring it when viewport space permits, and SHALL remain usable within the viewport when space is constrained. Creation without a visible grid anchor SHALL use an accessible fallback.

#### Scenario: Entry near the viewport edge
- **WHEN** an entry is near a viewport edge
- **THEN** the editor chooses an available side or constrained fallback and its controls remain accessible

#### Scenario: Scroll or resize
- **WHEN** the calendar scrolls or the viewport changes while an anchored editor is open
- **THEN** the editor remains usable and follows the entry while its anchor is visible

#### Scenario: Keyboard or toolbar creation
- **WHEN** an entry is created without a visible grid anchor
- **THEN** the editor opens in a usable fallback position and remains operable by keyboard

#### Scenario: Close editor
- **WHEN** the user closes the editor
- **THEN** focus returns to its originating control or a meaningful calendar fallback

### Requirement: Reference-oriented editor layout
The editor SHALL use a themed floating card with a calendar color swatch, a prominent title, and aligned icon-led field rows grouped by dividers. Supported schedule, detail, and availability or reminder fields SHALL follow the reference's visual order while keeping save and close actions accessible.

#### Scenario: Event editor at desktop width
- **WHEN** the editor opens for an event with supported fields
- **THEN** the calendar selector and type appear in the header, the title appears below, and schedule, details, and availability or reminders appear in separate groups

#### Scenario: Narrow viewport
- **WHEN** the editor opens on a narrow screen
- **THEN** grouped fields reflow or scroll as needed without making controls inaccessible

#### Scenario: Draft appearance
- **WHEN** an unsaved draft is visible
- **THEN** its block uses a dashed calendar-colored outline and translucent fill and shows its time range and title or draft label when space permits

### Requirement: Type-appropriate editor fields

The editor SHALL place the calendar or task-list selector at its upper left and the entry type at its upper right. It SHALL show fields relevant to the entry type and supported by the selected provider, and SHALL preserve the entry's type when editing an existing item. A task SHALL be undated when Starts is empty; there is no No date control. A new draft SHALL start with the type the user last chose for a draft in that browser, falling back to event when no writable task list can take a task.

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

- **WHEN** the user clears the Starts field of a task, using the field's clear control or by deleting its value, and saves
- **THEN** Ends is emptied and disabled, reminders and repeat become unavailable, and the task is saved without start or due values, leaves the calendar grid, and appears in Inbox

#### Scenario: Open an undated task

- **WHEN** the user opens an undated task
- **THEN** Starts and Ends are shown empty, with no "No date" checkbox

#### Scenario: Schedule an undated task

- **WHEN** the user opens an undated task and enters a start
- **THEN** Ends is filled after the start, reminders and repeat become available, and saving stores that date so the task appears in the matching calendar and task views

#### Scenario: Event without a start

- **WHEN** the user clears the Starts field of an event and tries to save
- **THEN** the editor reports that a valid start and end are required and does not save

### Requirement: Extended provider-backed entry details
The system SHALL allow supported event and task details to be viewed, created, and edited: time zone, recurrence, location, participants, description, and reminders; events SHALL additionally support availability and visibility when available. Reminders SHALL be persisted on CalDAV events and tasks and on Google events. Unsupported controls SHALL be identified or omitted, and unsupported values SHALL not be silently discarded.

#### Scenario: Save supported details
- **WHEN** a user saves supported details for an event or task and reopens it after refreshing
- **THEN** the saved values are shown from the provider

#### Scenario: Unavailable field
- **WHEN** the selected provider or item does not support a field
- **THEN** the editor does not offer a misleading editable control and retains any existing provider data

#### Scenario: Existing provider data
- **WHEN** an entry containing fields not represented by the editor is edited
- **THEN** unchanged provider data is preserved

#### Scenario: CalDAV reminder round trip
- **WHEN** a user sets a reminder on a CalDAV event or task, saves, and reopens it after refreshing
- **THEN** the reminder is shown from the provider and other CalDAV clients see an alarm at the same time

#### Scenario: Provider alarms the editor does not manage
- **WHEN** a CalDAV entry carries email or audio alarms, or a Google event carries email reminders, and the user changes its reminder
- **THEN** those additional alarms are preserved and the editor indicates that more reminders exist

### Requirement: Common recurrence editing

The editor SHALL offer a date-based repeat menu for non-repeating, daily, weekdays, weekly, fortnightly, monthly date/weekday, and yearly patterns. Custom SHALL open a centered dialog with interval/unit, weekly days, and Never/On/After endings. Supported CalDAV events/tasks and Google events SHALL persist these rules. Unrepresentable imported patterns SHALL be identified and preserved. Rule changes SHALL apply to the series except completion detachment.

#### Scenario: Date-specific repeat choices

- **WHEN** a writable entry starting Monday December 7 opens Repeat
- **THEN** the menu shows a selected checkmark, weekday and fortnightly choices, monthly choices for the 7th and first Monday, and a yearly December 7 description
- **AND** the menu supports keyboard navigation and stays inside the viewport

#### Scenario: Custom recurrence draft

- **WHEN** the user chooses Custom, sets an interval, weekdays and an ending, then selects Done
- **THEN** validated values update only the editor draft, with no provider write before Save
- **AND** closing or Escape cancels popup edits, restores Repeat focus, and keeps the editor open

#### Scenario: Compact repeat controls

- **WHEN** the user opens Repeat or Custom on desktop or mobile
- **THEN** the menu is at most 280px wide with compact, uniformly padded rows, and the centered popup is at most 320px wide with uniform 12px padding
- **AND** typography, control padding and buttons match the existing editor, without horizontal overflow

#### Scenario: Persist bounded custom recurrence

- **WHEN** a custom weekly rule repeats every two weeks on Monday, Wednesday and Friday for four occurrences
- **THEN** the provider stores its interval, weekdays and count and refresh returns exactly those occurrences
- **AND** changing the ending to a local date includes that day, respects time zones and DST, and removes later generated occurrences

#### Scenario: Preserve imported custom data

- **WHEN** the user opens an imported custom rule
- **THEN** representable fields are prefilled and unchanged Done preserves the original rule
- **AND** unrepresentable patterns show an explanation without discarding their data

#### Scenario: Create a recurring entry

- **WHEN** a user selects a supported weekly repeat and saves an entry
- **THEN** the provider stores the recurrence and subsequent occurrences appear on the calendar

#### Scenario: Edit an unsupported recurrence

- **WHEN** a user changes the title of an entry with a recurrence pattern the editor cannot represent
- **THEN** the original recurrence pattern remains unchanged

#### Scenario: Create timed and date-only CalDAV repeats

- **WHEN** the user creates a daily, weekly, monthly, or yearly CalDAV event or task with timed or date-only scheduling
- **THEN** its repeat is stored on the provider and read back after refresh
- **AND** its occurrences appear in the visible calendar range with the original scheduling semantics

#### Scenario: Change a CalDAV repeat

- **WHEN** the user changes a writable CalDAV entry from daily to weekly and saves
- **THEN** the series uses the weekly pattern after refresh and obsolete generated daily occurrences disappear

#### Scenario: Non-recurring CalDAV entry

- **WHEN** the user saves a CalDAV entry with Does not repeat selected
- **THEN** it is stored without a recurrence set and appears as a single entry

#### Scenario: Repeat requires a task schedule

- **WHEN** the user attempts to repeat an undated task
- **THEN** the editor requires a schedule before saving and the API rejects an unscheduled recurring task without creating or changing provider data

#### Scenario: Read-only CalDAV calendar

- **WHEN** the user opens a recurring entry from a read-only CalDAV calendar
- **THEN** its repeat is readable but cannot be changed and the provider rejects attempted writes

#### Scenario: Invalid recurrence write

- **WHEN** a recurrence request has an invalid rule or attempts to change a rule for only one occurrence
- **THEN** the system rejects it with an explicit error before changing provider data

#### Scenario: Recurrence save failure

- **WHEN** the provider rejects a recurrence save
- **THEN** the editor retains the unsaved values, the displayed saved series is restored, and the user sees an error

### Requirement: Participant notification consent
The system SHALL obtain explicit confirmation before an operation sends invitations or participant updates, and SHALL disclose when participant notification is unavailable or cannot be controlled.

#### Scenario: Confirm invitations
- **WHEN** saving participant changes would send invitations or updates
- **THEN** the user is asked to confirm before the notification-triggering operation

#### Scenario: Decline invitations
- **WHEN** the user declines confirmation
- **THEN** no notification-triggering operation is issued and unsaved changes remain available

### Requirement: Entry time-zone selection
For timed entries, the editor SHALL show the entry time zone and allow changing it where supported without silently changing the represented instant. All-day dates SHALL remain dates rather than time-zone-dependent instants.

#### Scenario: Change an entry time zone
- **WHEN** the user changes a timed entry's time zone without changing its time fields
- **THEN** the same instants are represented in the new zone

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

### Requirement: Application page title
Calendar and task pages SHALL use `ZKoyomi` as their browser page and tab title.

#### Scenario: Navigate the calendar
- **WHEN** the user changes the visible date range or calendar view
- **THEN** the browser page title remains exactly `ZKoyomi` and the visible date heading reflects the selected range

#### Scenario: Navigate task views
- **WHEN** the user switches between task views
- **THEN** the browser page title remains exactly `ZKoyomi`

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

### Requirement: Narrow-screen sidebar drawer
On narrow screens the system SHALL offer the sidebar as an overlay drawer, initially closed, using the same toolbar toggle. The toggle SHALL remain visible and operable while the drawer is open.

#### Scenario: Open and close the drawer
- **WHEN** the user activates the sidebar toggle at narrow width
- **THEN** the drawer opens over the calendar without forcing horizontal page overflow
- **AND** the same toggle closes it and the toolbar controls remain usable

#### Scenario: Dismiss the drawer by keyboard
- **WHEN** the drawer is open and the user presses Escape
- **THEN** the drawer closes and focus returns to the sidebar toggle

#### Scenario: Use calendar visibility in the drawer
- **WHEN** the user opens the drawer and changes a calendar visibility control
- **THEN** the existing calendar visibility behavior applies and the drawer can still be closed

### Requirement: Creation without the sidebar Create button
The system SHALL retain timed and all-day grid creation and the C keyboard shortcut after the sidebar Create button is removed.

#### Scenario: Create from the calendar grid
- **WHEN** the user clicks or drags a valid creation area in the grid or all-day row
- **THEN** the appropriate draft and entry editor open using existing creation rules

#### Scenario: Create by keyboard
- **WHEN** the user presses C outside an input or dialog while the calendar is active
- **THEN** a default timed draft and entry editor open using the existing keyboard creation rules

### Requirement: Consistent toolbar and sidebar control styling
All calendar toolbar buttons and the sidebar Calendar/Tasks control SHALL share the reference Today control's rounded-box treatment, themed surface, border, typography, and interaction states. The view dropdown SHALL use the same visual treatment. This styling SHALL NOT restyle buttons inside the editor or settings dialogs.

#### Scenario: Shared toolbar and sidebar styling
- **WHEN** the calendar toolbar and sidebar view control are visible
- **THEN** navigation, Today, Settings, the view dropdown, sidebar toggle, and Calendar/Tasks control have consistent surfaces, borders, text styling, and corner treatment
- **AND** date navigation and the sidebar view control remain joined while standalone controls have individually rounded corners

#### Scenario: Control states and themes
- **WHEN** the user hovers, focuses, or encounters a disabled calendar toolbar or sidebar view control in either theme
- **THEN** its state is clearly distinguishable with consistent themed styling and visible keyboard focus where applicable
- **AND** the styling change does not alter editor or settings dialog buttons

### Requirement: Application view switch

The sidebar SHALL show a joined Calendar/Tasks control that switches between the calendar grid and the task views and identifies the current view, except on narrow screens where the same control is provided by the floating dock instead. Calendar SHALL show the calendar sidebar content and grid at `/`; Tasks SHALL show the task sidebar and the most recently used task view, defaulting to Today. When the Startup screen preference names a task view, opening the app at `/` without a date or settings deep link SHALL show that task view instead of the calendar, replacing the history entry so Back leaves the app rather than returning to the calendar; the Calendar segment SHALL still return to the grid afterwards.

#### Scenario: Switch to tasks

- **WHEN** the user activates Tasks while the calendar grid is shown
- **THEN** the task sidebar and Today view replace the calendar sidebar content and grid, and Tasks is identified as current

#### Scenario: Return to the calendar

- **WHEN** the user activates Calendar from a task view
- **THEN** the calendar sidebar content and grid return with the previously displayed date, view mode, zoom, and calendar visibility unchanged

#### Scenario: Keyboard operation

- **WHEN** the user operates the view switch by keyboard
- **THEN** both segments are focusable, show visible focus, and expose which view is current

#### Scenario: One switch per layout

- **WHEN** the screen is narrow
- **THEN** the sidebar drawer shows no Calendar/Tasks control and the dock shows it; at wide widths the reverse holds

#### Scenario: Open on the Today task view

- **WHEN** Startup screen is Today and the app is opened at `/`
- **THEN** the Today task view is shown with Tasks current, the address is `/tasks/today`, and activating Calendar then shows the grid

#### Scenario: Notification link overrides the startup screen

- **WHEN** Startup screen is Inbox and the app is opened from a reminder link carrying a `date` query
- **THEN** the calendar grid opens on that date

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

### Requirement: Recurring entry deletion scope

Before deleting a recurring event or task, the system SHALL ask the user to choose This occurrence, All occurrences, This and future occurrences, or Cancel. This and future occurrences SHALL preserve earlier occurrences and completed-task history. All occurrences SHALL disclose that history is also deleted. No delete SHALL be issued before an explicit choice.

#### Scenario: Delete one occurrence

- **WHEN** the user deletes a recurring event or task and chooses This occurrence
- **THEN** only the selected occurrence is deleted and other occurrences and history remain unchanged after refresh

#### Scenario: Delete the series

- **WHEN** the user chooses All occurrences after being informed that history is included
- **THEN** the entire selected series and its occurrence history are deleted without removing unrelated entries

#### Scenario: Delete this and future occurrences

- **WHEN** the user chooses This and future occurrences for a recurring event or task
- **THEN** the selected occurrence and later open occurrences are removed using the selected occurrence's original recurrence position as the inclusive boundary
- **AND** earlier occurrences and completed-task history remain available after provider refresh

#### Scenario: Delete from a moved occurrence

- **WHEN** an occurrence was moved to a different displayed date and the user chooses This and future occurrences
- **THEN** the cutoff uses its original recurrence position rather than its moved date
- **AND** earlier occurrences remain unchanged even when an earlier occurrence was moved to a later displayed date

#### Scenario: Preserve history when stopping at the first occurrence

- **WHEN** the user chooses This and future occurrences at the first generated occurrence of a series with completed-task history
- **THEN** no open occurrences remain and completed records retain their completion timestamps and remain readable

#### Scenario: Cancel or fail deletion

- **WHEN** the user cancels scope selection or the provider rejects the selected deletion
- **THEN** cancellation issues no delete and a rejected deletion reports an error and restores the previous visible state

#### Scenario: Google and CalDAV deletion

- **WHEN** the user deletes a recurring Google event or CalDAV event/task
- **THEN** the same three deletion scopes are available and produce the selected result after provider refresh

### Requirement: Recurring entry indicators

The calendar SHALL show a consistent repeat symbol for recurring events and tasks in timed blocks, all-day bars, and overflow entries. The indicator SHALL be accessible, visible in both themes, and retained for read-only entries and completed tasks without obscuring titles, completion controls, or resize handles.

#### Scenario: Recurring timed entries

- **WHEN** a recurring event or task appears in the timed grid
- **THEN** its block shows a repeat symbol and its accessible name identifies it as recurring
- **AND** narrow or short blocks retain the indicator without expanding the represented time interval

#### Scenario: All-day and overflow entries

- **WHEN** a recurring all-day event or date-only task appears in the all-day row or its overflow list
- **THEN** the entry shows the same recurring indicator

#### Scenario: Read-only and completed entries

- **WHEN** a read-only recurring entry or completed recurring task is visible
- **THEN** the recurring indicator remains visible and accessible without enabling prohibited interactions

#### Scenario: Non-recurring entry

- **WHEN** a non-recurring entry appears on the calendar
- **THEN** no recurring indicator is shown

### Requirement: Recurring entry identification in the editor

The editor SHALL identify recurring events and tasks using the same repeat symbol and a readable recurrence summary, including read-only entries and occurrence exceptions. Patterns outside the common repeat choices SHALL be identified as custom rather than displayed as non-repeating.

#### Scenario: Open a common recurring entry

- **WHEN** the user opens an occurrence of a weekly event or task from the grid
- **THEN** the editor identifies the entry as recurring and displays its weekly repeat

#### Scenario: Custom or read-only recurrence

- **WHEN** the user opens an entry with a custom recurrence pattern or from a read-only calendar
- **THEN** the editor identifies its recurrence even when the repeat control is unavailable for editing

#### Scenario: Open an occurrence exception

- **WHEN** the user opens a moved or completed occurrence whose override does not contain its own repeat rule
- **THEN** the editor still identifies it as part of a recurring series and represents the series recurrence accurately

### Requirement: Safe explicit recurrence replacement

Unchanged recurrence SHALL preserve existing rules, added dates, exclusions, exceptions, and completion history. Before an explicit replacement or removal discards affected exception or history data, the system SHALL explain the affected data and obtain confirmation. Declining SHALL retain the unsaved editor values and issue no destructive write.

#### Scenario: Unrelated edit of a custom series

- **WHEN** the user changes the title of a series with custom recurrence, excluded dates, moved occurrences, and completed-task overrides without changing its repeat
- **THEN** those recurrence properties and overrides remain unchanged after save and refresh

#### Scenario: Confirm removal of recurrence

- **WHEN** the user removes recurrence from a series with occurrence exceptions or completed-task overrides
- **THEN** the system explains which exception and completion-history data will be removed and asks for confirmation before saving
- **AND** after confirmation the selected occurrence becomes the single non-recurring entry, with its displayed schedule and completion state retained

#### Scenario: Confirm an incompatible replacement

- **WHEN** a repeat replacement invalidates existing exceptions or completion history
- **THEN** saving requires confirmation identifying the affected data
- **AND** only incompatible recurrence data is removed; unaffected exceptions and unrelated provider data are preserved

#### Scenario: Decline destructive replacement

- **WHEN** the user declines confirmation
- **THEN** no destructive write is issued and the editor retains the unsaved recurrence selection

#### Scenario: Concurrent modification after confirmation

- **WHEN** provider data changes after the user confirms a destructive recurrence edit
- **THEN** the write does not overwrite the newer data and the user is notified
- **AND** retrying an edit that affects different exception or history data requires renewed confirmation

### Requirement: Independent occurrence edits

This occurrence edits and occurrence-scoped task completion SHALL create an independent non-recurring entry with a new identity and exclude its original position from the series. Later actions on either SHALL NOT affect the other. Reopening an independent task SHALL NOT rejoin the series. Imported linked history SHALL remain supported. Detachment SHALL enforce loaded versions and explicitly report partial failures.

#### Scenario: Edit a detached entry again

- **WHEN** the user saves a single occurrence as an independent event or task and later edits or deletes it
- **THEN** no series scope prompt appears and the original series remains unchanged
- **AND** later edits or deletion of the original series do not affect the independent entry

#### Scenario: Complete independently

- **WHEN** the user completes a recurring task
- **THEN** it becomes an independent completed task without a repeat indicator and future occurrences stay unchanged
- **AND** reopening it remains independent and deleting or editing its former series preserves the task

#### Scenario: Complete and edit together

- **WHEN** an editor save completes a recurring task and changes other fields
- **THEN** one occurrence-scoped write applies all changes only to the independent completed task without a scope prompt
- **AND** Repeat is disabled with an explanation, no repeat rule is submitted, and a compatible destination calendar receives only the independent task

#### Scenario: Reject a stale detachment

- **WHEN** the loaded occurrence or applicable series version is stale during detachment
- **THEN** the operation is rejected without silently overwriting newer data
- **AND** failures after copy creation explicitly report uncertain exclusion or cleanup and refresh provider state before retrying

### Requirement: Reminder field and menu
The editor SHALL show a reminder row, first in the details group above Location, for writable entries on calendars that support reminders. Activating it SHALL open an anchored menu offering No reminder, At time of event or At time of task, 5 minutes before, 10 minutes before, 30 minutes before, 1 hour before, 1 day before, and Custom..., marking the current choice. The row SHALL summarize the current reminder. The menu SHALL be keyboard operable and stay within the viewport.

#### Scenario: Choose a preset
- **WHEN** the user opens the reminder menu and selects 1 hour before
- **THEN** the menu closes, the row shows 1 hour before, and saving persists a 60-minute reminder

#### Scenario: Remind at the entry time
- **WHEN** the user selects At time of task for a task starting at 16:00 and due at 17:00
- **THEN** the row shows At time of task and saving persists a 0-minute reminder that notifies at 16:00

#### Scenario: Remind at the due time of a due-only task
- **WHEN** the user selects At time of task for a task with only a due time of 17:00
- **THEN** the row shows At time of task and saving persists a 0-minute reminder that notifies at 17:00

#### Scenario: Summary follows the start
- **WHEN** a task starting at 9:00 and due at 10:00 has a 1 month before custom reminder
- **THEN** the row summarizes it as 1 month before counted by calendar from the start date

#### Scenario: Remove a reminder
- **WHEN** the user selects No reminder for an entry that had one
- **THEN** saving removes the editor-managed reminder from the entry

#### Scenario: Keyboard operation
- **WHEN** the user opens the reminder menu with the keyboard and moves through its options
- **THEN** focus moves between options, Enter selects, Escape closes without change, and focus returns to the row

#### Scenario: Reminder row placement
- **WHEN** the editor opens for an entry whose calendar supports reminders and location
- **THEN** the Reminder row appears directly above Add location with its icon aligned to the other field icons

#### Scenario: All-day summary
- **WHEN** an all-day entry has a reminder shorter than one day and the all-day reminder time is 8:00 AM
- **THEN** the row summary indicates the notification arrives at 8:00 AM on the day

#### Scenario: Reminder unavailable
- **WHEN** the entry is read-only, the task has no date, or the calendar does not support reminders
- **THEN** the reminder row is disabled or omitted and existing reminder data is retained

### Requirement: Custom reminder offset
Choosing Custom... SHALL open a centered dialog with a whole-number amount field and a unit dropdown offering minutes, hours, days, and months before, pre-filled from the current reminder or 1 hour before when none exists. Done SHALL store the lead time as an offset before the anchor, converting months by calendar from the anchor date; the row SHALL summarize it in the largest exact unit. Zero, non-integer, or over-limit amounts for the selected calendar SHALL be rejected with an explanation.

#### Scenario: Set a custom offset
- **WHEN** the user chooses Custom..., enters 3 and selects days before, then selects Done
- **THEN** the row shows 3 days before and saving persists a 4320-minute reminder

#### Scenario: Months before
- **WHEN** a CalDAV event starts March 31 and the user enters 1 months before
- **THEN** the row shows 1 month before and saving persists a reminder that triggers on February 28 at the entry's anchor time

#### Scenario: Custom offset on an all-day entry
- **WHEN** the user opens Custom... for an all-day entry
- **THEN** the unit dropdown offers only days before and months before

#### Scenario: Entry moves after a custom reminder
- **WHEN** an entry with a 3 days before reminder is later moved one day later
- **THEN** the reminder keeps the same 3-day lead time and still shows 3 days before

#### Scenario: Pre-fill from an existing reminder
- **WHEN** an entry has a 90-minute reminder and the user opens Custom...
- **THEN** the amount shows 90 and the unit shows minutes before

#### Scenario: Over the calendar's limit
- **WHEN** the user enters 2 months before for a Google event
- **THEN** the dialog explains that Google reminders cannot exceed 4 weeks and does not apply the change

#### Scenario: Invalid amount
- **WHEN** the user enters 0 or a non-whole number
- **THEN** the dialog explains the problem and does not apply the change

#### Scenario: Cancel the dialog
- **WHEN** the user cancels the custom dialog
- **THEN** the previous reminder remains selected

### Requirement: All-day toggle and single repeat row
The editor SHALL toggle all-day status with a sun icon button at the right end of the Starts row, labelled All day and reporting its pressed state, instead of a separate checkbox row. The title text SHALL start on the same left edge as the field inputs' text. When the Repeat menu is shown, the editor SHALL NOT show a separate recurrence summary row; the menu's own label SHALL describe the current repeat. Field icons and controls SHALL share one left-aligned column.

#### Scenario: Toggle all day
- **WHEN** the user activates the All day button beside Starts on a timed draft
- **THEN** the button reports pressed, Starts and Ends become dates, and activating it again restores times

#### Scenario: Recurring entry shows one repeat row
- **WHEN** the editor opens for a recurring entry on a calendar with writable recurrence
- **THEN** exactly one repeat row is shown and its label reads the current repeat, such as Every 2 weeks

#### Scenario: Read-only entry
- **WHEN** the editor opens for a read-only entry
- **THEN** the All day button is disabled

#### Scenario: Title aligned with the fields
- **WHEN** the editor is open
- **THEN** the left edge of the title text equals the left edge of the Starts input's text and of the location and description text, not the left edge of the field icons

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

### Requirement: Google instances without a master series

Loading a range from a Google calendar SHALL succeed when it contains an expanded recurring instance whose master series can no longer be read (the master lookup returns 404 or 410). Such an instance SHALL be shown as a standalone entry with its own title and times and without a recurrence rule, and the range's other entries SHALL load normally. Other master lookup failures SHALL still fail the range.

#### Scenario: Orphaned instance in a past week

- **WHEN** a past week contains an instance whose `recurringEventId` refers to a deleted series alongside ordinary events
- **THEN** the week loads, the instance appears with its title and times, and the ordinary events appear as usual

#### Scenario: Transient master failure

- **WHEN** the master lookup fails with a 5xx error
- **THEN** the range load fails with a provider error as before

### Requirement: Start edits keep the duration

When the user changes an entry's start in the editor, the end SHALL move by the same amount so the entry keeps its duration: a timed entry keeps its length in minutes and an all-day entry keeps its number of covered days, counted inclusively from Starts to Ends. Editing the end SHALL change only the end. If the previous start or end is empty or invalid, a new start SHALL set the end to the default duration (the snap step, at least 30 minutes, or the same day for all-day entries).

#### Scenario: Move a timed entry

- **WHEN** an entry runs 09:00–10:30 and the user changes Starts to 14:00
- **THEN** Ends becomes 15:30 on the same day

#### Scenario: Move a multi-day all-day entry

- **WHEN** an all-day entry shows Starts on the 14th and Ends on the 16th and the user changes Starts to the 20th
- **THEN** Ends becomes the 22nd so it still covers three days

#### Scenario: Move a one-day all-day entry

- **WHEN** an all-day entry shows the same date in Starts and Ends and the user changes Starts
- **THEN** Ends becomes the new start date

#### Scenario: Change only the end

- **WHEN** the user changes Ends
- **THEN** Starts is unchanged and the new duration is kept by later start edits

#### Scenario: Start after an empty schedule

- **WHEN** an undated task has empty Starts and Ends and the user enters a start
- **THEN** Ends is filled with the default duration after the new start, which for an all-day task is the same date as Starts

### Requirement: Location opens in Google Maps

The editor's Location field SHALL show its whole text, growing to several lines instead of scrolling horizontally, and SHALL offer a link that opens the location as a Google Maps search in a new tab whenever the field is not empty. On a read-only entry the location text itself SHALL be that link.

#### Scenario: Long location

- **WHEN** an entry's location is longer than the editor is wide
- **THEN** the Location field wraps so the full text is visible without horizontal scrolling

#### Scenario: Open in Google Maps

- **WHEN** the user activates the maps link beside a non-empty Location
- **THEN** a new tab opens `https://www.google.com/maps/search/?api=1&query=` followed by the URL-encoded location, and the editor stays open with its draft intact

#### Scenario: Empty location

- **WHEN** the Location field is empty
- **THEN** no maps link is shown

#### Scenario: Read-only entry

- **WHEN** the editor opens a read-only entry with a location
- **THEN** the location is shown as a link to the same Google Maps search instead of an editable field

### Requirement: Respond to Google invitations

When the editor opens a Google event whose participants include the signed-in account, it SHALL show a Going? row with Yes, No, and Maybe below the details, reflecting the current response. Choosing one SHALL record it on Google as that attendee's own response, without edit rights to the event and without changing other participants. Recurring invitations SHALL ask for this occurrence or all occurrences. Other entries SHALL show no Going? row.

#### Scenario: Accept an invitation

- **WHEN** the user opens a read-only Google event they were invited to and chooses Yes
- **THEN** Google records the attendee's response as accepted, the row shows Yes as selected, and the event's other fields and participants are unchanged

#### Scenario: Decline then change to Maybe

- **WHEN** the user chooses No and later Maybe on the same invitation
- **THEN** each choice replaces the previous response and the row reflects the latest one

#### Scenario: Recurring invitation

- **WHEN** the user responds to an occurrence of a recurring invitation
- **THEN** they are asked whether the response applies to this occurrence or all occurrences, and only the chosen scope is updated

#### Scenario: Not invited

- **WHEN** the editor opens a CalDAV entry, a task, or a Google event without the signed-in account among its participants
- **THEN** no Going? row is shown and a response patch for such an entry is rejected

#### Scenario: Response fails

- **WHEN** Google rejects the response
- **THEN** the editor reports the error and the row keeps showing the previous response

### Requirement: Narrow-screen day-only layout

On narrow screens (at most 760px wide) the calendar SHALL show only the Day view, with the single day column and all-day area filling the available width so that no part of the calendar scrolls horizontally. The view dropdown and the week and three-day keyboard shortcuts SHALL be unavailable there. The saved default view SHALL be overridden automatically while the screen is narrow and SHALL NOT be rewritten; the previously shown view mode SHALL return when the screen becomes wide.

#### Scenario: Open on a phone

- **WHEN** the calendar opens at 390px wide with a saved default view of Week
- **THEN** a single day column fills the width, no horizontal scrolling is possible, and the view dropdown is absent

#### Scenario: Widen the screen

- **WHEN** the same page is resized to 1280px wide
- **THEN** the Week view returns and the view dropdown is shown again, with the saved default view still Week

#### Scenario: Shortcut on a phone

- **WHEN** the user presses W at narrow width
- **THEN** the view stays Day

#### Scenario: Grid matches the panel width

- **WHEN** the calendar is shown at 390px wide
- **THEN** the day headings, all-day row, and time grid are exactly as wide as the panel and the panel has no horizontal scroll range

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

### Requirement: Add sheet on narrow screens

The Add button SHALL open a bottom sheet with a single quick-entry field and preview as specified by `quick-entry`. From the calendar it SHALL default to an event on the focused date in the default writable calendar; from a task view it SHALL default to the task destination and date that view's quick-add uses. Escape or the backdrop SHALL close it and return focus to the Add button. After a successful submission from the calendar, the grid SHALL show the entry's date.

#### Scenario: Add an event from the calendar

- **WHEN** the user opens the sheet from the calendar and submits `Lunch tomorrow 12:30 for 1h`
- **THEN** a one-hour event titled Lunch is created at 12:30 tomorrow in the default calendar and the grid moves to tomorrow

#### Scenario: Add a task from Today

- **WHEN** the user opens the sheet from the Today task view and submits `Call plumber`
- **THEN** a date-only task due today is created in the default task calendar and appears in Today

### Requirement: Contained touch scrolling

The page itself SHALL NOT scroll or bounce. Every scrollable region — the time grid, sidebar and drawer, task lists, all-day overflow row, entry sheet, Settings, dialogs, and menus — SHALL stop at its own ends without overshooting and SHALL NOT pass scrolling on to the page or a parent region when it reaches an end.

#### Scenario: Drag past the end of the drawer

- **WHEN** the user touch-drags the open sidebar drawer past its last item
- **THEN** the drawer stops at its last item and neither the drawer nor the page moves further

#### Scenario: Page never scrolls

- **WHEN** any part of the interface is dragged or scrolled on a touch device
- **THEN** the document's scroll position stays at zero

### Requirement: Swipe navigation on the time grid

On touchscreens the system SHALL move to the next range when the user swipes the time grid leftwards and to the previous range when they swipe rightwards, using the same step as the toolbar arrows. A swipe SHALL be recognised only after a short dead zone and only when horizontal travel dominates vertical travel; once recognised it SHALL NOT scroll the grid vertically and SHALL navigate exactly once. One-finger vertical scrolling, two-finger pinch zoom, an armed long press, and an active drag edit SHALL NOT trigger navigation.

#### Scenario: Swipe to the next day

- **WHEN** the user swipes one finger leftwards across the time grid in Day view
- **THEN** the grid and heading show the following day and the grid did not also scroll vertically

#### Scenario: Swipe to the previous range in week view

- **WHEN** the user swipes rightwards on a touchscreen in Week view
- **THEN** the view shows the preceding week

#### Scenario: Vertical scroll is not a swipe

- **WHEN** the user drags one finger mostly up or down with only slight sideways drift
- **THEN** the grid scrolls vertically and the focused date is unchanged

#### Scenario: One navigation per gesture

- **WHEN** a finger keeps travelling sideways after a swipe has navigated
- **THEN** no further navigation happens until the finger lifts

#### Scenario: Pinch and edits win

- **WHEN** a second finger joins, a long press has armed an edit, or a drag edit is active
- **THEN** sideways movement neither navigates nor cancels the pinch or edit

### Requirement: Page zoom is locked outside the time grid

The application page SHALL stay at scale 1: pinching or double-tapping anywhere outside the time grid SHALL NOT magnify the page, and focusing a text field SHALL NOT magnify the page on iOS. Two-finger pinch on the time grid SHALL continue to resize hour rows. Operating-system text scaling SHALL remain effective.

#### Scenario: Pinch the toolbar or a task list

- **WHEN** the user pinches on the toolbar, a task list, Settings, or the entry editor on a touchscreen
- **THEN** the visual viewport scale stays at 1

#### Scenario: Pinch the time grid

- **WHEN** the user pinches on the time grid
- **THEN** hour rows resize as before and the visual viewport scale stays at 1

#### Scenario: Focus a field in the entry editor on iOS

- **WHEN** the user focuses the title field of the entry editor in Safari or the Home Screen app
- **THEN** the page does not zoom in

### Requirement: Raw entry data

While the Show raw entry data preference is on, the entry editor SHALL offer a collapsed Raw data disclosure for every saved entry. Opening it SHALL load the provider's stored representation on demand — the complete iCalendar object for CalDAV entries or the event resource JSON for Google entries — show it verbatim in a scrollable monospace block with its content type and version tag, offer a Copy button, and report a load failure inside the disclosure. Drafts SHALL have no Raw data disclosure, and the disclosure SHALL NOT appear while the preference is off.

#### Scenario: Inspect a CalDAV task

- **WHEN** the preference is on and the user opens Raw data for a CalDAV task
- **THEN** the full VCALENDAR text including its VTODO, RRULE, and any overrides is shown exactly as stored, and Copy places that text on the clipboard

#### Scenario: Inspect a Google event

- **WHEN** the preference is on and the user opens Raw data for a Google event
- **THEN** the event's JSON resource is shown pretty-printed

#### Scenario: Preference off

- **WHEN** the preference is off or the editor shows an unsaved draft
- **THEN** no Raw data disclosure is present and no source request is made

#### Scenario: Provider unavailable

- **WHEN** loading the source fails
- **THEN** the disclosure shows the error message and the rest of the editor remains usable

### Requirement: All-day Ends is the last covered day

In the entry editor the Ends field of an all-day entry SHALL show and accept the last day the entry covers: Starts and Ends on the same date denote one day and each later Ends date adds one day. The field SHALL NOT be labelled exclusive. Stored and exchanged values (CalDAV, Google, the API) SHALL keep their exclusive end dates; only the editor converts. An all-day Ends earlier than Starts SHALL be reported as "End date must be on or after start date." and SHALL NOT be saved.

#### Scenario: One-day all-day entry

- **WHEN** the user creates an all-day entry with Starts and Ends both on the 14th
- **THEN** it is saved with an exclusive end of the 15th, its bar covers only the 14th column in the all-day row, and reopening it shows Starts and Ends both as the 14th

#### Scenario: Two-day all-day entry

- **WHEN** the user creates an all-day entry with Starts on the 14th and Ends on the 15th
- **THEN** its bar spans the 14th and 15th columns and reopening it shows Ends as the 15th

#### Scenario: Existing all-day entry opens with its last day

- **WHEN** the editor opens an all-day entry stored with `DTSTART` 2026-12-14 and `DTEND` 2026-12-16
- **THEN** Starts shows 2026-12-14 and Ends shows 2026-12-15

#### Scenario: New all-day draft

- **WHEN** the user opens a new all-day draft from the all-day row, by dragging across it, or by clearing and re-entering a task's start while All day is on
- **THEN** Ends equals Starts for a single-day draft, or the last dragged day for a dragged range, and the ghost bar covers exactly those days

#### Scenario: Timed entry becomes all-day

- **WHEN** the user turns on All day for a timed entry running from the 14th 15:00 to the 16th 00:00 in the display zone
- **THEN** Starts becomes the 14th and Ends becomes the 15th, the last date the timed entry touched

#### Scenario: Ends before Starts

- **WHEN** an all-day draft has Ends on the 13th and Starts on the 14th and the user saves
- **THEN** the editor shows "End date must be on or after start date." and nothing is sent
