# Spec Delta

## MODIFIED Requirements

### Requirement: Calendar and group ordering

Users SHALL be able to drag groups to reorder them and drag calendars to reorder them or move them between groups and the ungrouped area, regardless of connection. Group movement SHALL preserve member order. Moves SHALL NOT change calendar identity, provider data, visibility, or source enablement. While dragging, a copy of the row or group SHALL follow the pointer and a thin insertion line SHALL mark where it will land; nothing moves until the drop is saved.

#### Scenario: Drag from the row

- **WHEN** the user drags a calendar row or group header outside its eye, overflow, or rename controls
- **THEN** it moves without requiring a dedicated handle
- **AND** releasing a completed drag does not collapse a group or navigate to a Tasks view

#### Scenario: Move across connections

- **WHEN** a calendar is dropped into a group containing calendars from other connections
- **THEN** it appears at the indicated insertion position in that group and no longer appears at its previous position

#### Scenario: Return to ungrouped

- **WHEN** a grouped calendar is dropped into the headingless area above the first group
- **THEN** it becomes ungrouped at the indicated position

#### Scenario: Empty or collapsed target

- **WHEN** a calendar is dropped onto an empty or collapsed group's drop target
- **THEN** it joins that group without requiring another calendar row as a drop target

#### Scenario: Reorder groups

- **WHEN** the user moves a group before another group
- **THEN** the header and its ordered members move together while ungrouped calendars remain first

#### Scenario: Drag copy and insertion line

- **WHEN** the user drags a calendar over the lower half of another row
- **THEN** a floating copy of the dragged row follows the pointer, the original row is dimmed in place, and a thin line below the hovered row marks where it will land
- **AND** no row changes position until the drop is saved, and the line moves above the row when the pointer is over its upper half

#### Scenario: Cancel a drag

- **WHEN** the user cancels a reorder interaction
- **THEN** the committed organisation is unchanged and no visibility or navigation action occurs

### Requirement: Custom calendar groups

The sidebar SHALL display ungrouped enabled calendars first without a heading, followed by ordered, named custom groups. Groups SHALL permit calendars from different connections. An Add group button at the bottom of the sidebar SHALL create an empty group with a nonempty name. Calendars SHALL belong to at most one group. Consecutive groups and their calendar rows SHALL follow one another with no vertical gap.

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
