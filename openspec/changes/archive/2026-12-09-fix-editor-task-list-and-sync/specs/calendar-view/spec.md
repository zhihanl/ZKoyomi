# Spec Delta

## ADDED Requirements

### Requirement: Start edits keep the duration

When the user changes an entry's start in the editor, the end SHALL move by the same amount so the entry keeps its duration: a timed entry keeps its length in minutes and an all-day entry keeps its number of days. Editing the end SHALL change only the end. If the previous start or end is empty or invalid, a new start SHALL set the end to the default duration (the snap step, at least 30 minutes, or one day for all-day entries).

#### Scenario: Move a timed entry

- **WHEN** an entry runs 09:00–10:30 and the user changes Starts to 14:00
- **THEN** Ends becomes 15:30 on the same day

#### Scenario: Move a multi-day all-day entry

- **WHEN** an all-day entry spans three days and the user changes its start date
- **THEN** its end date moves so it still spans three days

#### Scenario: Change only the end

- **WHEN** the user changes Ends
- **THEN** Starts is unchanged and the new duration is kept by later start edits

#### Scenario: Start after an empty schedule

- **WHEN** an undated task has empty Starts and Ends and the user enters a start
- **THEN** Ends is filled with the default duration after the new start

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

## MODIFIED Requirements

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

#### Scenario: View dropdown fits its label

- **WHEN** the view dropdown shows Day, 3 days, or Week in any browser, operating system, font, or zoom level
- **THEN** the full current label and a consistent chevron are visible inside the control, the label is never clipped or truncated, the control keeps the 28px toolbar control height, and its width is the same for every option

#### Scenario: Focused or open dropdown stays in place

- **WHEN** the view dropdown receives focus, shows its focus ring, or is opened with the mouse or keyboard
- **THEN** the label remains inside the control at its toolbar position and is not displaced below the toolbar or separated from its chevron

#### Scenario: Search button

- **WHEN** Calendar view is shown
- **THEN** a search button with a magnifying glass icon appears beside the date navigation controls, styled like the other toolbar controls, and activating it opens the search dialog
