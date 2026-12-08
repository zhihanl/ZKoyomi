# Design

## Context

The grid's focused date and pointer gesture state belong to AppShell. CalendarSidebar already handles its own organisation gestures and is shown as a drawer on narrow screens.

## Goals / Non-Goals

**Goals:** Navigate without changing the selected view and move grid entries without changing their type or duration.

**Non-Goals:** A separate full month view, new provider APIs, or task-list dragging.

## Decisions

- Keep the browsed month separate from the grid focus so arrows do not navigate the grid. Synchronize it when the focus changes.
- Reuse the native date input for a quick date jump and existing Temporal and locale conventions for month rendering.
- Hit-test sidebar dates in the existing captured grid pointer gesture. Only move gestures can target dates; preserve the entry's start time, all-day state, and duration, and reuse existing recurring confirmation and update handling.
- Treat the target as the entry's start date, including multi-day entries. Use display-zone calendar dates for timed entries.

## Risks / Trade-offs

- Cross-component pointer capture and narrow drawers complicate hit testing; use viewport coordinates and verify pointer cancellation and drawer behavior.
- Native date-picker appearance varies across browsers; ensure the header and date control remain keyboard accessible.
