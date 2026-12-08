# Proposal

## Why

Connection-based calendar lists make it difficult to organise calendars around how people use them. The sidebar needs custom groups, direct visibility controls, and quick display customisation without changing remote calendars.

## What Changes

- Replace connection headings with a headingless ungrouped area followed by user-created, collapsible groups and an Add group button at the bottom of the sidebar.
- Allow reordering groups and calendars and dragging calendars freely between groups and the ungrouped area, including across connections.
- Replace visibility checkboxes with right-aligned eye controls revealed on hover or focus; use crossed-out eyes for hidden calendars and fully hidden groups, and fade hidden calendar names and dots.
- Give group headers a bulk visibility control: hide all members when any is visible, otherwise show all. Collapsing a group does not change visibility.
- Add a right-aligned group overflow button next to its eye control, opening a menu to the right with Rename and Delete; save group names app-wide without changing membership, ordering, visibility, or collapsed state.
- Delete groups without deleting calendars: append their members to the headingless ungrouped area in their existing order, preserving calendar visibility and customisations.
- Add a right-aligned calendar overflow button whose menu opens to its right, offering Rename and Change colour and showing the owning connection as non-interactive text.
- Open a theme-matched swatch picker from Change colour, identify the selected colour, and apply selections throughout the app.
- Share groups, membership, ordering, display names, and colour choices across ZKoyomi browsers without modifying providers; retain browser-local visibility and collapsed state.
- Use the same organisation and customisation in Tasks while preserving calendar-link navigation and keeping grid-hidden calendars available in task views.

## Capabilities

### New Capabilities

- `calendar-sidebar`: Custom calendar organisation, shared display customisation, theme-aware colours, visibility controls, and accessible sidebar interactions.

### Modified Capabilities

- `calendar-view`: Replace checkbox visibility with eye controls while preserving browser-local persistence and long-name usability.
- `task-views`: Replace source grouping with the shared custom organisation while retaining task navigation and visibility independence.

## Impact

- Sidebar rendering and application-shell calendar state, presentation helpers and types, theme tokens, and popover interactions.
- A revision-checked shared presentation store and API, separate from provider credentials and source enablement; existing provider operations remain unchanged.
- Focused persistence, reconciliation, theme, keyboard, touch, and browser tests, plus user and API documentation.
- No new dependency is planned. Provider metadata writes, source-management redesign, nested groups, and arbitrary custom colour input are outside this change.
