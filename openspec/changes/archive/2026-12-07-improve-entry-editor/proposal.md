# Proposal

## Why

The current side panel hides the connection between a calendar selection and its editor, and it exposes only a small subset of event and task details. An anchored editor with a visible draft makes creation easier to understand while making relevant provider-supported fields available for both events and tasks.

## What Changes

- Replace the side panel with an editor positioned near the selected entry for both creation and editing; keep a distinguishable unsaved block on the grid while a draft is open.
- Match the reference's compact floating card, header, icon-led field rows, grouped sections, and outlined draft block as closely as practical while respecting the app's themes and accessible controls.
- Place the calendar or task-list selector at the upper left and the entry type at the upper right, with event- and task-relevant fields and compatible destinations.
- Add provider-supported time zone, common recurrence, location, participants, description, availability, visibility, and reminder controls where relevant to the entry type. Keep task completion available for tasks.
- Preserve unsupported or more complex existing data without silently changing it, and obtain confirmation before sending participant invitations or updates.
- Preserve existing drag, all-day, read-only, save error, recurrence, time-zone, and provider behaviors; handle keyboard creation and small viewports accessibly.
- Out of scope: Google Tasks integration, arbitrary recurrence-rule editing, provider-independent storage, and unrelated calendar features.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `calendar-view`: Anchored entry editor, persistent draft preview, type-appropriate fields, and provider-backed entry details.

## Impact

- Calendar and entry editor components, draft state, positioning, keyboard and accessibility behavior.
- Item types, client store, API validation, Google Calendar and CalDAV mappings, recurrence handling, and provider-specific capabilities.
- Unit, integration, and browser tests and user-facing documentation. Existing Google and CalDAV event/task data must continue to round-trip safely.
