# calendar-sidebar Specification

## Purpose

Let users organise connected calendars into custom groups and adjust their presentation consistently throughout ZKoyomi without modifying remote provider data.

## Requirements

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

### Requirement: Independent group collapse

Each custom group header SHALL provide an accessible collapse/expand action on its name without a chevron. Collapsed state SHALL persist per browser and apply consistently in Calendar and Tasks. Collapse SHALL NOT change grid visibility, calendar order, task inclusion, or group membership.

#### Scenario: Collapse and reload

- **WHEN** a user collapses a group and reloads the same browser
- **THEN** its rows remain collapsed, its header remains available, and its visible calendars still contribute grid entries

### Requirement: Right-aligned calendar actions

Calendar rows SHALL place an eye button followed by an overflow button on the right, separate from the calendar name. Actions SHALL appear on hover or keyboard focus, remain available while their popup is open, and be reachable on touch devices without hover. Activating a name SHALL NOT toggle visibility. Hidden calendars SHALL have faded names and colour dots, without fading their action controls.

#### Scenario: Calendar row hover

- **WHEN** the user hovers a calendar row
- **THEN** its eye and overflow buttons appear at the right edge in that order without obscuring the calendar name

#### Scenario: Activate a calendar name

- **WHEN** the user activates a calendar name
- **THEN** its grid visibility is unchanged
- **AND** Calendar mode does not navigate while Tasks mode opens that calendar's task view

#### Scenario: Hide a calendar

- **WHEN** the user activates a visible calendar's eye button
- **THEN** its grid entries disappear, its name and dot fade, and the icon becomes a crossed-out eye
- **AND** activating the crossed-out eye shows it again and restores the normal icon and appearance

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

### Requirement: Calendar action menu

The overflow button SHALL open a menu to its right, outside sidebar clipping, with Rename and Change colour actions and non-interactive text identifying the owning connection. Only insufficient viewport space SHALL cause left-side placement. Opening or using the menu SHALL NOT toggle visibility, start dragging, or navigate.

#### Scenario: Open with right-side space

- **WHEN** the overflow button is activated with sufficient space to its right
- **THEN** the menu opens immediately to the button's right and remains fully visible beyond the sidebar boundary

#### Scenario: Constrained viewport

- **WHEN** right-side placement would overflow the viewport
- **THEN** the menu uses a visible fallback position and remains operable without horizontal page overflow

#### Scenario: Connection attribution

- **WHEN** a calendar menu opens
- **THEN** it identifies that calendar's current connection by name without exposing credentials or offering the text as an action

### Requirement: Shared display-only renaming

Rename SHALL allow editing a calendar's ZKoyomi display name, save on Enter or blur, cancel on Escape, and reject blank names with visible feedback. Successful renames SHALL apply throughout the app, including other browsers after refresh, without changing provider data, calendar identity, or permissions. Read-only calendars SHALL permit display renaming.

#### Scenario: Rename a read-only calendar

- **WHEN** the user saves a valid display name for a read-only calendar
- **THEN** the new name appears in navigation, view titles, and calendar selectors without a provider update

#### Scenario: Cancel renaming

- **WHEN** the user presses Escape while editing a display name
- **THEN** the previous saved name is retained and the edit does not trigger a visibility action

### Requirement: Group rename menu

Group headers SHALL place an overflow button immediately to the right of the eye, reachable on hover, focus, and touch. Its menu SHALL open to the right, with viewport fallback matching calendar menus, and offer Rename and Delete. Renaming SHALL save app-wide on Enter or blur, cancel on Escape, and reject blank names visibly. Renaming or opening the menu SHALL NOT change group identity, membership, order, visibility, or collapsed state.

#### Scenario: Open a group menu

- **WHEN** the user activates a group's overflow button with sufficient right-side space
- **THEN** a menu offering Rename and Delete opens immediately to the button's right without sidebar clipping or toggling the group

#### Scenario: Rename a collapsed or empty group

- **WHEN** the user saves a valid name for a collapsed or empty group
- **THEN** the updated name appears in Calendar and Tasks and in other browsers after refresh
- **AND** group identity, membership, order, visibility, and browser-local collapsed state remain unchanged

#### Scenario: Cancel or reject a group name

- **WHEN** the user presses Escape while editing or attempts to save a whitespace-only group name
- **THEN** the saved name is unchanged
- **AND** a blank-name save reports a visible validation error

#### Scenario: Group rename save fails

- **WHEN** a group rename fails persistence or uses a superseded revision
- **THEN** an explicit error or conflict is shown without claiming the rename succeeded or overwriting newer presentation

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

### Requirement: Theme-aware colour picker

Change colour SHALL open a picker of fourteen named swatches (Rosewater, Flamingo, Pink, Purple, Red, Maroon, Orange, Yellow, Green, Teal, Sky, Sapphire, Blue, Lavender), each with a value for every theme, shown using the active theme's values. The current choice SHALL be marked visually and accessibly. Selecting a swatch SHALL save a shared semantic choice applied throughout calendar-coloured UI without modifying provider data. Choices saved before the palette was extended SHALL remain valid.

#### Scenario: Select a swatch

- **WHEN** the user opens Change colour and selects a swatch
- **THEN** that choice is saved, marked as selected, and applied to the calendar's dots, grid entries, and task colours

#### Scenario: Select a Catppuccin-only accent

- **WHEN** the user selects Lavender while a Catppuccin flavour is active
- **THEN** the calendar uses that flavour's lavender
- **AND** a browser using the ZKoyomi theme renders the same saved choice with the ZKoyomi lavender equivalent

#### Scenario: Change effective theme

- **WHEN** the active theme changes, including an operating-system change in System mode or selecting a Catppuccin flavour
- **THEN** picker swatches and overridden calendar colours use the new theme's values while retaining the same selected semantic choice
- **AND** browsers with different themes can render different values for the same shared choice

#### Scenario: Existing saved choice

- **WHEN** a calendar was given the Orange or Purple swatch before Catppuccin support
- **THEN** it remains selected under the same name and renders as Peach or Mauve under Catppuccin flavours

#### Scenario: Inherited provider colour

- **WHEN** a calendar has no colour override
- **THEN** it retains its provider colour and the picker marks Use provider colour selected without falsely marking a palette swatch selected

#### Scenario: Restore provider colour

- **WHEN** the user chooses Use provider colour after selecting a palette override
- **THEN** the shared colour override is removed and calendar-coloured UI follows the provider colour again
- **AND** custom names, visibility, and organisation are preserved
- **AND** a failed save reports an error and retains the previously committed colour

### Requirement: Shared presentation durability

Group definitions, membership, ordering, display names, and colour choices SHALL be app-wide and durably saved before success is reported. Concurrent stale saves SHALL be rejected. Invalid input or persistence failures SHALL report errors and preserve the last committed presentation. Mutations SHALL reject untrusted origins and SHALL NOT expose provider credentials.

#### Scenario: Another browser refreshes

- **WHEN** another open browser performs its normal calendar refresh after a shared presentation save
- **THEN** it receives the saved organisation and customisations while retaining its own visibility and collapsed state

#### Scenario: Concurrent reordering

- **WHEN** a user submits a reorder based on a superseded revision
- **THEN** the app reports a conflict without overwriting the newer presentation

#### Scenario: Presentation save fails

- **WHEN** a name, colour, group, or order change cannot be durably saved
- **THEN** an explicit error is shown and the app does not present the unsaved change as committed

#### Scenario: Invalid shared data

- **WHEN** persisted presentation data is malformed or unreadable
- **THEN** the app reports the load failure, remains usable, and does not overwrite that data with defaults

#### Scenario: Untrusted origin

- **WHEN** a presentation mutation originates from an untrusted origin
- **THEN** it is rejected and committed presentation is unchanged

### Requirement: Organisation and visibility compatibility

Grid visibility SHALL remain browser-local and independent of shared organisation and source enablement. Disabled calendars SHALL remain excluded from normal views. Saved membership, overrides and local visibility for temporarily unavailable or disabled calendars SHALL survive unrelated edits. Flat sidebar order SHALL determine eligible default-task fallback without considering collapsed or hidden state.

#### Scenario: Calendar returns

- **WHEN** a disabled or temporarily unavailable calendar becomes available again
- **THEN** it resumes its saved placement, display customisations, and browser-local visibility

#### Scenario: Reorder the fallback destination

- **WHEN** there is no eligible explicitly selected default task calendar and sidebar order changes
- **THEN** quick-add uses the first enabled writable task calendar in ungrouped-first, group-and-member order

#### Scenario: Preserve an explicit default

- **WHEN** an eligible calendar is explicitly configured as the default task calendar and groups are reordered or collapsed
- **THEN** that default remains in effect

### Requirement: Accessible sidebar interactions

Sidebar controls SHALL expose names, state, and visible keyboard focus. Users SHALL be able to create groups, reorder groups and calendars, toggle visibility, rename, and choose colours without dragging or hovering. Popups SHALL fit the viewport, dismiss with Escape, and restore focus appropriately. Editing and popup interactions SHALL not invoke grid shortcuts or dismiss an enclosing drawer prematurely.

#### Scenario: Keyboard organisation

- **WHEN** a keyboard user moves a calendar between valid insertion targets and commits
- **THEN** the same shared ordering change occurs as with dragging, the move is announced, and focus remains usable

#### Scenario: Dismiss a menu in the drawer

- **WHEN** Escape is pressed while a calendar popup is active in the narrow-screen drawer
- **THEN** the active popup dismisses first without closing the drawer and focus returns appropriately

#### Scenario: Touch actions

- **WHEN** the sidebar is used on a device without hover
- **THEN** visibility controls, menus, and group creation remain directly reachable and reordering coexists with scrolling

### Requirement: Sidebar month calendar

Calendar view SHALL show a month calendar card above calendar groups, with month navigation and date buttons. It SHALL follow the configured first weekday and display timezone. Tasks view SHALL NOT show the card.

#### Scenario: Browse months

- **WHEN** a user activates a month arrow
- **THEN** the card shows the adjacent month without navigating the main grid

#### Scenario: Select a day

- **WHEN** a user selects a date in the card
- **THEN** the main calendar focuses that date without changing its view mode

#### Scenario: Navigate the main calendar

- **WHEN** the focused date changes through main calendar navigation
- **THEN** the card shows that date's month

### Requirement: Quick date jump

The month and year header SHALL open an accessible date selector. Selecting a date SHALL focus it in the main calendar and display its month in the card; cancellation SHALL leave navigation unchanged.

#### Scenario: Jump to another year

- **WHEN** a user selects a date in another year from the header date selector
- **THEN** the main calendar focuses that date and the card displays its month

### Requirement: Move entries to sidebar dates

Users SHALL be able to drag editable events and tasks from the calendar grid to a card date to move their start to that date. Moves SHALL preserve all-day status, local start time and duration, and SHALL use existing provider update and recurring-edit safeguards.

#### Scenario: Move a multi-day entry

- **WHEN** a user drops a multi-day entry on a date
- **THEN** its start date becomes that date and its duration remains unchanged

#### Scenario: Cancel or reject a move

- **WHEN** the user cancels a drag or recurring scope selection, or the provider rejects the move
- **THEN** the entry retains its committed schedule and errors are reported

#### Scenario: Read-only entry

- **WHEN** a user attempts to drag a read-only entry to a date
- **THEN** no change is saved
