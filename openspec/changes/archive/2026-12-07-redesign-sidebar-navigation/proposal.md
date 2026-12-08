# Proposal

## Why

The current full-width toolbar and fixed sidebar do not provide a unified place for application navigation. A collapsible sidebar makes more room for the calendar and prepares the interface for a future task-list view.

## What Changes

- Extend the desktop sidebar to the top of the application and move the ZKoyomi home title into it, with the toolbar and calendar beside it.
- Set the browser page and tab title to `ZKoyomi` instead of including the visible date range.
- Add one persistent sidebar toggle immediately to the left of the toolbar date heading. It hides or reopens the desktop sidebar and opens or closes a narrow-screen overlay drawer.
- Replace the sidebar Create button with a joined Calendar/Tasks placeholder control, showing Calendar as the current view without implementing either action or a task-list view.
- Remove the redundant Calendars heading while retaining source names, calendar visibility controls, and their existing behavior.
- Keep entry creation through the calendar grid and the C shortcut; do not add a replacement Create button.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `calendar-view`: Browser title, sidebar layout, responsive collapse and drawer behavior, placeholder view control, and removal of the Create button while preserving grid and keyboard creation.

## Impact

- Calendar sidebar, toolbar, and parent workspace layout and interaction state.
- Browser tests and the user guide, including tests that currently use Create to open drafts.
- No provider API, stored calendar data, or dependency changes.

## Out of Scope

- Implementing calendar/task-list switching or a task-list view.
- Changing existing calendar view modes, settings behavior, or entry editing.
- Persisting sidebar state across reloads.
