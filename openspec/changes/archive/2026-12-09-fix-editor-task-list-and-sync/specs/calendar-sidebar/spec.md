# Spec Delta

## MODIFIED Requirements

### Requirement: Custom calendar groups

In Calendar mode, the sidebar SHALL display ungrouped enabled calendars first without a heading, followed by ordered, named custom groups. Groups SHALL permit calendars from different connections. An Add group button at the bottom of the sidebar SHALL create an empty group with a nonempty name. Calendars SHALL belong to at most one group. Consecutive groups and their calendar rows SHALL follow one another with no vertical gap. Groups and Add group SHALL appear only in Calendar mode.

#### Scenario: Initial organisation

- **WHEN** the app has no saved sidebar organisation
- **THEN** enabled calendars appear in discovery order without connection headings or an Ungrouped heading

#### Scenario: Create a group

- **WHEN** the user enters a valid name through Add group
- **THEN** an empty group appears after existing groups and can accept calendars
- **AND** an empty or whitespace-only name is rejected with visible feedback

#### Scenario: Discover another calendar

- **WHEN** a newly discovered enabled calendar has no saved placement
- **THEN** it appears at the end of the headingless ungrouped area without changing existing placements

#### Scenario: No ungrouped calendars

- **WHEN** no enabled calendars are displayed in the ungrouped section
- **THEN** that section reserves no blank space above the first group
- **AND** dragging a calendar reveals an ungrouped drop target without shifting existing groups

#### Scenario: No gap between groups

- **WHEN** two groups with calendars are listed one after the other
- **THEN** the header of the second group starts where the last calendar row of the first group ends
- **AND** starting a drag shifts no rows or groups

#### Scenario: Groups only in Calendar mode

- **WHEN** the user switches from Calendar to Tasks
- **THEN** no group header, collapse control, group eye, group menu, or Add group button is shown, and switching back to Calendar shows the groups unchanged

### Requirement: Bulk group visibility

A group header SHALL reveal an eye control on hover or focus, also reachable on touch. If any enabled member is grid-visible, activation SHALL hide all enabled members; otherwise it SHALL show all. The icon SHALL be crossed out only when a nonempty group's enabled members are all hidden. Empty groups SHALL have a disabled eye control.

#### Scenario: Mixed visibility

- **WHEN** a group has both visible and hidden enabled calendars
- **THEN** its header shows an ordinary eye and activating it hides all enabled members

#### Scenario: Show a hidden group

- **WHEN** all enabled members are hidden and the user activates the group's crossed-out eye
- **THEN** every enabled member becomes visible, including members hidden before the previous bulk hide

#### Scenario: Group visibility from Tasks

- **WHEN** the user is in Tasks
- **THEN** no group eye is offered; each task calendar keeps its own eye, and task-list contents and task navigation availability are unchanged by visibility

#### Scenario: Move a hidden calendar

- **WHEN** a hidden calendar is moved into another group
- **THEN** it stays hidden and the affected group eye states reflect their current members

### Requirement: Group deletion

Delete in a group's overflow menu SHALL atomically remove the group and append all its calendars to the headingless ungrouped area in member order. The change SHALL be app-wide and preserve calendar identities, customisations, visibility, source enablement, and provider data. Existing ungrouped calendars and other groups SHALL retain their order. Failed or stale deletes SHALL report errors without changing committed organisation.

#### Scenario: Delete a populated group

- **WHEN** the user selects Delete from a populated group's overflow menu
- **THEN** the group disappears and its calendars are appended after existing ungrouped calendars in their previous member order
- **AND** hidden calendars remain hidden and no remote calendars, events, or tasks are deleted or altered

#### Scenario: Delete from Tasks

- **WHEN** the user is in Tasks
- **THEN** no group menu or Delete action is offered; group deletion happens in Calendar mode and applies to all saved members, including calendars without task support and disabled or temporarily unavailable calendars

#### Scenario: Delete an empty or collapsed group

- **WHEN** the user deletes an empty or collapsed group
- **THEN** the group is removed without altering calendar visibility and focus returns to Add group
- **AND** any saved members are moved to the ungrouped area without expanding the group first

#### Scenario: Refresh another browser after deletion

- **WHEN** another browser refreshes presentation after a group deletion
- **THEN** it removes the group, reflects the ungrouped placement, and discards the obsolete local collapsed-state entry without changing its calendar visibility

#### Scenario: Delete fails or conflicts

- **WHEN** a group deletion fails persistence or uses a superseded revision
- **THEN** an explicit error or conflict is reported and no partial group removal or member movement is committed

#### Scenario: Task order survives deletion

- **WHEN** a group containing task-capable calendars is deleted
- **THEN** the task sidebar keeps its own saved order for those calendars
