# Proposal

## Why

Recurring entries are not consistently identifiable across the calendar grid, task views, and editor, and CalDAV users cannot create or change repeat rules. Make recurrence visible and enable provider-backed recurrence editing for both CalDAV events and tasks without losing existing custom patterns or occurrence-specific changes during unrelated edits.

## What Changes

- Show a consistent, accessible recurring indicator for events and tasks in timed grid blocks, all-day bars, overflow entries, task rows, and the entry editor, including read-only and completed entries.
- Enable daily, weekly, monthly, and yearly repeat creation and editing for writable CalDAV VEVENT and VTODO entries, plus an explicit non-repeating choice.
- Round-trip recurrence through CalDAV writes and subsequent reads, retaining date-only and timed scheduling semantics and existing occurrence identities.
- Preserve custom recurrence patterns, exceptions, exclusions, and unrelated provider data when recurrence is unchanged; disclose and confirm destructive explicit replacements.
- Ask whether recurring moves, resizes, and editor saves affect this occurrence or all occurrences; require an explicit scope choice instead of a modifier-based default.
- Offer recurring deletion scopes of this occurrence, all occurrences, or this and future occurrences for both events and tasks. The future-deletion option preserves earlier occurrences and completed-task history.
- Preserve prompt-free occurrence-only task completion, task-list grouping, optimistic rollback, and ETag conflict protection.
- Out of scope: an arbitrary RRULE builder, new interval/end-date controls, "this and following" editing or series splitting, completion-relative repeats, Google Tasks, and unrelated CalDAV capabilities.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `calendar-view`: Recurring indicators, explicit edit/delete scope prompts, history-preserving future deletion, and safe common recurrence creation and editing for CalDAV events and tasks.
- `task-views`: Consistent recurring indicators, shared editor scope prompts, and history-preserving synchronization after recurrence edits/deletions.

## Impact

- Calendar grid rendering, the shared entry editor, task rows, and item-store refresh behavior.
- CalDAV capabilities and create/patch/delete paths, Google scoped deletion, iCalendar recurrence parsing/writing, and recurrence request validation.
- Existing recurrence fields remain compatible; deletion gains an optional scope contract while omitted scope retains existing API behavior. No database migration or new dependency is planned.
- Focused unit, Radicale integration, and browser tests, plus recurrence guidance in the user guide and API documentation.
