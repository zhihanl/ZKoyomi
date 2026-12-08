# Design

## Context

See [proposal.md](./proposal.md) for motivation and the [calendar-view delta](./specs/calendar-view/spec.md) for observable requirements. The toolbar currently spans the whole window, offsets its date heading by the sidebar width, and owns the brand. The sidebar is in a separate workspace grid below it and is hidden at narrow widths. Many browser tests open drafts with its Create button.

## Goals / Non-Goals

**Goals:**

- Keep sidebar state and toolbar/grid positioning synchronized without hard-coded compensating heading offsets.
- Preserve calendar visibility, editing, date navigation, and settings interactions as the available grid width changes.
- Keep the same toggle reachable and correctly described in both responsive layouts.

**Non-Goals:**

- Implement view switching, a task-list screen, a new creation button, or persisted sidebar preferences.
- Change provider data, dialog behavior, grid calculations, or the existing 760px responsive breakpoint.

## Decisions

### One application layout and one toggle

Move the sidebar to the application layout beside a main column containing the toolbar and calendar. The expanded desktop sidebar spans the full height; its home link takes over the toolbar brand. On collapse, remove the sidebar from layout and keyboard navigation rather than retaining a rail. The main column expands, and the date heading no longer needs a sidebar-width padding offset. Keep exactly one toggle in the toolbar directly before the date; use an accessible name, `aria-expanded`, and a stable relationship to the sidebar.

Store sidebar state at the common parent so the toolbar and sidebar cannot disagree. Use an expanded desktop default and a closed mobile default, with no persisted preference. On breakpoint transitions, choose the default for the new layout so a desktop sidebar cannot unexpectedly become an open mobile overlay. Preserve calendar state and scroll where possible.

Set the calendar document title to the fixed app name `ZKoyomi`; the visible date heading continues to reflect the selected range.

Alternative: absolutely position the sidebar over a full-width toolbar. Rejected because shared grid columns express the desktop layout without obscuring controls or maintaining duplicate offsets.

### Non-modal narrow-screen drawer

On narrow screens display the same sidebar content as an overlay beneath the toolbar, leaving the single toggle and other toolbar controls unobscured. The drawer overlays the grid instead of reducing it to an unusably narrow column. Escape closes it and restores focus to the toggle; clicking outside can close it without stealing focus from the clicked control. Closed content must not remain focusable. Give the drawer a bounded viewport height and internal scrolling for long source lists.

Use a non-modal disclosure rather than a modal dialog: toolbar controls remain available and no focus trap is needed. Ensure interactions with the entry editor and Settings do not leave hidden focused controls or make Escape dismiss the wrong layer. Opening Settings should close the drawer before the settings dialog takes focus.

### Unavailable view placeholders

Render two adjacent disabled button segments with Calendar visibly marked as the current page and identified as current to assistive technology; Tasks is also unavailable. Neither segment has a switching or creation handler. Do not give them active tab semantics because there are no switchable tab panels. Retain the source list and visibility controls, but remove the redundant visible heading.

Alternative: enable inert buttons. Rejected because controls that look operable but do nothing imply functionality that does not exist.

### Preserve creation through existing paths

Remove the sidebar `onCreate` wiring rather than routing the placeholder segments to entry creation. Retain grid click/drag, the occupied-time gutter, all-day creation, and the C shortcut. Adapt tests that use Create to use an appropriate grid or keyboard path, preserving their editor, save, focus, and error assertions rather than weakening them.

## Risks / Trade-offs

- [The drawer or a resized sidebar covers the toolbar toggle or calendar controls] -> Keep the mobile drawer below the toolbar and verify bounds, stacking, and interaction at narrow widths.
- [A hidden sidebar retains keyboard focus or Escape conflicts with the editor/settings] -> Remove hidden content from the focus order, return focus on keyboard dismissal, and test the interaction layers.
- [Replacing Create breaks existing editor tests or a creation path] -> Exercise grid and keyboard creation and migrate Create-dependent tests without removing behavioral assertions.
- [A placeholder looks like a functioning tab] -> Use disabled controls and expose the current view separately.
- [Layout changes alter calendar geometry or settings focus] -> Test view modes, creation, long source names, settings access, and focus restoration in expanded, collapsed, and mobile layouts.

## Migration Plan

No persisted data migration is needed. Deploy and roll back with the application; existing calendar visibility and zoom preferences remain unchanged.
