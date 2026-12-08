# Design

## Context

See [proposal.md](./proposal.md) for motivation and scope. The sidebar currently groups calendars by source, renders grid visibility checkboxes, and uses calendar links in Tasks. The application shell owns the calendar array and browser-local visibility map. Source configuration is shared and revision-checked, but its per-connection array cannot naturally own groups spanning connections. Calendar names and colours currently come from provider discovery. Light, dark, and system theme behaviour is defined in the application stylesheet.

## Goals / Non-Goals

**Goals:**

- Keep calendar identity, provider operations, and app-wide enablement independent from user-defined organisation.
- Derive one consistent presentation for calendar and task consumers without duplicating sorting or theme resolution.
- Preserve existing visibility preferences and make shared changes durable, conflict-safe, and recoverable.
- Keep dragging, visibility, navigation, and menu interactions distinct across mouse, keyboard, and touch.

**Non-Goals:**

- Changing remote calendar names, colours, subscriptions, or permissions.
- Nested groups, custom hex input, or changing task filtering.
- Redesigning the grid interaction state machine or introducing a general drag-and-drop framework.

## Decisions

### Store cross-connection presentation separately

Add a versioned presentation document under the existing persistent data directory, with ordered ungrouped calendar IDs, ordered groups containing stable IDs, names and ordered member IDs, and display overrides keyed by stable calendar ID. Membership is exclusive and groups are flat. Absent IDs are retained so temporary provider outages or disabled calendars do not destroy organisation. Newly discovered calendars append to the ungrouped area in discovery order without duplicating existing memberships.

Use the existing source repository's serialized, revision-checked atomic-write pattern for this separate document. Reuse narrowly scoped file-persistence helpers where useful rather than generalising unrelated source-management code. A narrow `/api/calendar-presentation` read/mutation boundary exposes only presentation metadata and rejects stale revisions, invalid membership, unknown groups, empty names, and unsupported colour tokens. Apply the existing settings-origin guard to mutations. A missing file means an empty presentation, not an error; malformed or unreadable existing data is reported explicitly and not overwritten.

Keeping this information browser-local would contradict the shared scope. Embedding it in individual sources would duplicate cross-source group definitions and couple display edits to credential-bearing source updates.

### Resolve presentation once for all consumers

Retain raw discovered calendar metadata and shared overrides separately. Derive the effective name, colour and ordered calendar array centrally in the application shell or a focused calendar helper, then pass that state to the sidebar, grid, task context, titles, and selectors. Never mutate calendar IDs or provider locators when renaming or moving a calendar.

Flatten headingless ungrouped calendars first, followed by each group's members in group order. Task navigation filters this sequence to task-capable enabled calendars, retaining groups as empty drop targets where necessary. Reordering from Tasks updates only the moved calendar's position or the moved group's position; filtered-out calendars retain their membership and relative order.

The existing fallback default-task rule continues to use the first eligible calendar in sidebar order. Collapsing or hiding a calendar must not change that order or override an explicitly selected default.

Refresh presentation on the existing focus/poll calendar-refresh cycle. Reject or discard stale in-flight responses so a refresh cannot undo a more recent successful mutation. On save conflict, report the conflict, reconcile committed state, and require a deliberate retry rather than silently replaying an edit.

### Keep visibility and collapse local and independent

Preserve the existing calendar-visibility storage key and ID-to-boolean map, including choices for absent or disabled calendars. Persist collapsed group IDs separately per browser and use the same collapse state in Calendar and Tasks. Collapse only hides sidebar rows.

A group eye applies one bulk update to its currently enabled members, including non-task members when activated from Tasks. If any member is visible, hide all; otherwise show all. Do not retain a separate group-hidden override or restore a previous mixed selection. Moving calendars between groups never changes their visibility. Disabled and temporarily unavailable calendars keep their saved choices. Empty groups have a disabled visibility control.

Show an ordinary eye for visible calendars and for groups with at least one visible member; show a crossed-out eye for hidden calendars and nonempty groups whose enabled members are all hidden. Fade only hidden calendar dots and names, not the action buttons. The eye controls grid visibility in both modes and never filters task lists.

### Separate row actions from dragging and navigation

Lay out calendar rows as a fixed-size colour dot, flexible name, then right-aligned eye and overflow buttons. Use separate controls rather than nesting buttons inside a navigation link. Calendar-mode names have no visibility action; Tasks names remain links. Drag from anywhere on calendar rows or group headers except action controls or rename inputs, without dedicated handles. Group names toggle collapse without a chevron. An empty ungrouped section takes no layout space; its drop target overlays the gap above the first group during calendar dragging without shifting rows.

Use a movement threshold and click suppression after a completed drag. Show insertion indicators and allow dropping into empty or collapsed groups and back into the ungrouped area. Group movement carries its members. Retain the current structure until a drop is committed and restore committed state with an explicit error on failed saves.

Provide keyboard reorder mode on the focusable calendar or group name: Alt+Space starts, Space/Enter commits, arrows move between valid insertion targets, and Escape cancels. Ordinary activation still collapses groups or navigates Tasks links. Announce moves and retain focus by stable ID. Touch uses a brief hold before dragging, leaving ordinary swipes available for native sidebar scrolling. This avoids making drag-and-drop the only way to organise calendars.

### Use an anchored menu outside sidebar clipping

Reuse the native top-layer popover approach already used by the repeat menu. Anchor calendar and group menus immediately to the right of their rightmost overflow buttons and align them with the row or header. Constrain them vertically and flip left only when right-side viewport space is insufficient. Opening a menu never changes visibility or collapse, starts a drag, navigates, or closes the narrow-screen drawer.

The menu contains Rename, Change colour, and non-interactive connection text. Use safe connection metadata; never show credentials. Rename edits a display-only name in place, saving on Enter or blur and cancelling on Escape. Whitespace-only names are rejected and errors remain visible. Read-only provider calendars can still be customised.

The group menu contains Rename and Delete. Rename uses the same in-place editing, validation, save/cancel, error, and focus behaviour. Persist renames by stable group ID through the revision-checked presentation API, changing only the name. Membership, group/member order, visibility, and local collapsed state remain intact, including for empty or collapsed groups. The saved name is shared between Calendar and Tasks and reaches other browsers on refresh.

Delete atomically removes the group and appends all saved member IDs to the end of the ungrouped sequence in their existing order. Include disabled or temporarily unavailable members and members filtered out of Tasks, so none lose their placement or return to a deleted group. Preserve calendar identities, display overrides, visibility, source enablement, and provider data; leave other groups and existing ungrouped order unchanged. Empty and collapsed groups can also be deleted. Apply the same revision and failure handling as other presentation mutations; failed deletion leaves the group and its membership intact. After success, discard that group's local collapse entry and restore focus to Add group rather than the removed menu trigger. Other browsers apply the deletion on their normal refresh.

Hover/focus reveals row actions, and actions remain visible while their menu or picker is open. On non-hover devices, keep actions available without a hover prerequisite. Escape dismisses the active picker/menu before any enclosing drawer, and dismissal restores focus appropriately. Suspend grid shortcuts while editing a name or interacting with a menu or picker.

### Persist semantic colours, resolve against the active theme

Define a finite shared set of semantic colour tokens, each with light and dark swatch values. Save the selected token, not whichever hex value happens to be displayed. Resolve it against the effective theme, including operating-system changes in System mode. This keeps the shared choice meaningful when two browsers use different themes.

Change colour opens a swatch picker adjacent to the menu, using the same viewport-aware top layer. Mark the current choice visually and accessibly, including a Use provider colour option when no override exists without falsely selecting a palette swatch. Choosing Use provider colour sends a `colour-calendar` mutation with `colour: null`, removing only the saved colour override and retaining custom names. Selecting a choice saves immediately and updates all calendar-coloured UI. Provider colours remain unchanged until the user chooses an override; do not silently map existing provider colours to the nearest palette entry.

Use named, keyboard-operable swatches with visible focus and a selected marker independent of colour. Verify paired values with the existing text, borders, and completed/read-only styles in both themes. A native unrestricted colour input is not used because the requested choice is a theme-matched list.

## Risks / Trade-offs

- [Concurrent browsers reorder the same list] -> Revision-check shared mutations, preserve the committed structure on conflict, and report a deliberate retry path.
- [Provider refresh loses presentation or restores stale state] -> Keep raw and derived state separate, retain absent IDs, and protect refreshes with request generations.
- [A Tasks-only drag drops unseen event calendars] -> Mutate the moved item's membership/position rather than replacing lists with the filtered task projection.
- [Group actions unexpectedly hide unrelated tasks] -> Label them as grid-visibility controls and leave task inclusion and source enablement unchanged.
- [Hover controls, popovers, or long names become unreachable] -> Reserve action width, use the top layer, and validate keyboard, touch, narrow viewports, and long names.
- [Theme colours lose selection identity or become unreadable] -> Persist tokens, resolve the effective theme centrally, and test swatch identity and actual rendered colours in both themes.

## Migration Plan

With no presentation file, existing calendars appear in their discovery order above all group headings, retaining provider names, provider colours, and browser-local visibility. The first successful shared edit creates the presentation document; no provider write or source-file migration occurs.

Deploy using the existing persistent data-directory mount and document that backups must include the presentation document. Previous versions ignore the new file and browser-local collapse key, so rollback restores their old connection grouping without modifying remote data or existing visibility preferences. Retain the presentation file for a later upgrade.
