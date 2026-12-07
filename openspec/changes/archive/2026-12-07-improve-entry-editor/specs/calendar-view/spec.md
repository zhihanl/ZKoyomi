# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
The editor SHALL place the calendar or task-list selector at its upper left and the entry type at its upper right. It SHALL show fields relevant to the entry type and supported by the selected provider, and SHALL preserve the entry's type when editing an existing item.

#### Scenario: Switch draft type
- **WHEN** the user switches a new draft between event and task
- **THEN** relevant controls and writable compatible calendars or task lists are shown, and the selected destination is valid for the type

#### Scenario: No compatible destination
- **WHEN** no writable calendar or task list supports the selected type
- **THEN** the editor explains the problem and prevents saving

#### Scenario: Existing task
- **WHEN** the user opens a task
- **THEN** task completion is available and event-only fields are not shown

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
