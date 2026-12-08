# Proposal

## Why

Sources currently displays both provider sections at once and offers no app-wide control over which calendars a connection makes available. Separating provider settings and enabling calendar selection makes multiple connections easier to manage without deleting remote data.

## What Changes

- Show CalDAV and Google Calendar provider buttons in Sources and reveal only the selected provider's settings.
- Separate connections visually and replace the Edit button with a small accessible rename icon. Existing CalDAV connection details are changed by removing and re-adding the connection; Google reconnect remains available.
- Add a multi-select dropdown per connection for enabling or disabling its calendars app-wide. The same dropdown includes disabled calendars for re-enabling, and newly discovered calendars are enabled by default.
- Exclude disabled calendars and their items from calendar and task views, selectors, and normal item operations without deleting remote data. Preserve the existing per-browser grid visibility controls for enabled calendars.
- Persist selections safely, reconcile active views, report discovery and save failures, and retain existing source and calendar visibility preferences.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `source-management`: Provider navigation, rename-only management, app-wide calendar selection, persistence, and reconciliation.
- `calendar-settings`: Provider navigation and eligible default task calendars.
- `calendar-view`: Limit sidebar visibility controls to enabled calendars while retaining per-browser visibility.
- `task-views`: Restrict task calendars and tasks to enabled calendars independently of grid visibility.

## Impact

- Sources settings UI, source configuration and APIs, calendar discovery and filtering, and client-side cache reconciliation.
- Existing source files must remain compatible; IDs and credential-safe writes must be preserved. Removing and re-adding a connection creates a new local identity.
- Existing Google OAuth reconnect and CalDAV creation/testing remain available. No provider calendars, events, or tasks are deleted by selection changes.
- Update source and user documentation and add focused persistence, provider, API, and browser tests.
