# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
