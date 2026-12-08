# Proposal

## Why

The calendar sidebar does not provide an overview of the month or a quick way to navigate to a distant date. Moving entries to a date outside the visible grid also requires navigating in multiple steps.

## What Changes

- Add a month calendar card above calendar groups in Calendar view.
- Allow independent month browsing, date selection, and a header date picker for quick jumps.
- Allow dragging editable grid events and tasks onto dates in the card while preserving their schedules.

Out of scope: a full month grid view or mini calendar in Tasks.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `calendar-sidebar`: Add month navigation and entry drop targets.

## Impact

- Sidebar and grid interaction components, tests, and user guide.
- Existing provider updates and recurrence confirmation remain in use; no new dependencies or persistence.
