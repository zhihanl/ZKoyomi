# calendar-view Specification

## Purpose

The calendar view is ZKoyomi's main screen: a week/day time grid that shows events and tasks from connected providers on one timeline and lets the user edit them directly.

## Requirements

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

### Requirement: Task placement on the calendar
The system SHALL place CalDAV tasks on the calendar according to their date fields: tasks with a start date-time render as blocks, tasks with only a due date-time render as a block ending at the due time with the default task length, date-only tasks render in the all-day row, and undated tasks are not shown on the grid but remain available to task views. Recurring tasks SHALL render each occurrence in the visible range.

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
The editor SHALL place the calendar or task-list selector at its upper left and the entry type at its upper right. It SHALL show fields relevant to the entry type and supported by the selected provider, and SHALL preserve the entry's type when editing an existing item. Tasks SHALL be able to have no date.

#### Scenario: Switch draft type
- **WHEN** the user switches a new draft between event and task
- **THEN** relevant controls and writable compatible calendars or task lists are shown, and the selected destination is valid for the type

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

### Requirement: Extended provider-backed entry details
The system SHALL allow supported event and task details to be viewed, created, and edited: time zone, recurrence, location, participants, description, and reminders; events SHALL additionally support availability and visibility when available. Unsupported controls SHALL be identified or omitted, and unsupported values SHALL not be silently discarded.

#### Scenario: Save supported details
- **WHEN** a user saves supported details for an event or task and reopens it after refreshing
- **THEN** the saved values are shown from the provider

#### Scenario: Unavailable field
- **WHEN** the selected provider or item does not support a field
- **THEN** the editor does not offer a misleading editable control and retains any existing provider data

#### Scenario: Existing provider data
- **WHEN** an entry containing fields not represented by the editor is edited
- **THEN** unchanged provider data is preserved

### Requirement: Common recurrence editing
The editor SHALL support non-repeating, daily, weekly, monthly, and yearly recurrence for providers and entry types that support it. Recurrence patterns it cannot represent SHALL be identified and preserved unless the user explicitly replaces them.

#### Scenario: Create a recurring entry
- **WHEN** a user selects a supported weekly repeat and saves an entry
- **THEN** the provider stores the recurrence and subsequent occurrences appear on the calendar

#### Scenario: Edit an unsupported recurrence
- **WHEN** a user changes the title of an entry with a recurrence pattern the editor cannot represent
- **THEN** the original recurrence pattern remains unchanged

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

### Requirement: Application page title
Calendar and task pages SHALL use `ZKoyomi` as their browser page and tab title.

#### Scenario: Navigate the calendar
- **WHEN** the user changes the visible date range or calendar view
- **THEN** the browser page title remains exactly `ZKoyomi` and the visible date heading reflects the selected range

#### Scenario: Navigate task views
- **WHEN** the user switches between task views
- **THEN** the browser page title remains exactly `ZKoyomi`

### Requirement: Collapsible application sidebar
The system SHALL display a sidebar extending to the top of the desktop application, containing the ZKoyomi home link, with the toolbar and calendar beside it. One toolbar toggle immediately before the date heading SHALL hide or reopen the sidebar and expose its expanded state accessibly.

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
The sidebar SHALL show a joined Calendar/Tasks control that switches between the calendar grid and the task views and identifies the current view. Calendar SHALL show the calendar sidebar content and grid at `/`; Tasks SHALL show the task sidebar and the most recently used task view, defaulting to Today.

#### Scenario: Switch to tasks
- **WHEN** the user activates Tasks while the calendar grid is shown
- **THEN** the task sidebar and Today view replace the calendar sidebar content and grid, and Tasks is identified as current

#### Scenario: Return to the calendar
- **WHEN** the user activates Calendar from a task view
- **THEN** the calendar sidebar content and grid return with the previously displayed date, view mode, zoom, and calendar visibility unchanged

#### Scenario: Keyboard operation
- **WHEN** the user operates the view switch by keyboard
- **THEN** both segments are focusable, show visible focus, and expose which view is current

### Requirement: Calendar controls hidden in task views
While a task view is shown, the toolbar SHALL keep the sidebar toggle and Settings, SHALL show the task view's title in place of the date heading, and SHALL hide date navigation, Today, and the view dropdown. Date navigation shortcuts SHALL be inactive, and C SHALL focus the quick-add input when one is offered.

#### Scenario: Toolbar in a task view
- **WHEN** the Tomorrow task view is shown
- **THEN** the toolbar shows the sidebar toggle, the heading Tomorrow, and Settings, without date navigation or the view dropdown

#### Scenario: Shortcuts in a task view
- **WHEN** the user presses the Right arrow key or T outside an input in a task view
- **THEN** the view does not change
- **AND** pressing C focuses quick-add instead of opening a calendar draft
