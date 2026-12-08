# Design

## Context

Sources are shared and revisioned in `data/sources.json`. Provider discovery returns stable, source-qualified calendar IDs; the normal calendar list currently drives item lookup, task views, and destination selection. Grid visibility is a separate per-browser preference. Discovery currently aggregates all sources, so a failure in one source can prevent the normal calendar list from loading.

## Goals / Non-Goals

**Goals:**

- Make enablement durable, shared, reversible, and independent of browser-local grid visibility.
- Keep disabled calendars discoverable in their own connection without exposing stored credentials.
- Prevent stale views and item operations from using disabled calendars.

**Non-Goals:**

- Changing remote provider calendar subscriptions or deleting remote data.
- Adding account authentication, changing Google OAuth, or editing existing CalDAV connection details in the UI.
- Changing the existing per-browser grid visibility semantics.

## Decisions

### Persist disabled IDs per source

Store an optional list of disabled stable calendar IDs with each source. An absent or empty list enables all discovered calendars, including future calendars, and preserves existing configurations without migration. Store only IDs belonging to that source, validate inputs, retain IDs for temporarily unavailable calendars, and update selections using the existing revision-checked atomic source repository. Rename and Google token refresh must preserve this field.

An allowlist would require a separate policy for newly discovered calendars and can accidentally disable them; a browser-local list would not meet the shared scope.

### Separate management discovery from normal enabled calendars

Provide a source-scoped management discovery path returning safe calendar metadata and enabled state, including disabled calendars, for the selection dropdown. Discover the selected source independently so an unrelated broken connection does not block it. Surface discovery failure instead of treating it as an empty list. Apply changes only to IDs in the discovery snapshot, preserving saved disabled IDs absent from that snapshot and any newly discovered calendars. Guard against source-revision conflicts.

Normal calendar lists and item/task retrieval use only enabled calendars. Resolve create, move, edit, delete, and completed-history requests through the enabled list so stale IDs cannot operate on disabled calendars. Filter before provider item/task fetches, while retaining a discovery path that can re-enable calendars. This avoids an irreversible filter and prevents disabled data from leaking into views through normal APIs.

### Reconcile state without losing local preferences

On a successful selection change, invalidate provider caches and refresh source/calendar and item/task state. Prune newly disabled calendar data, open editors, and loaded completed history before depending on other providers' refresh success. Refresh failure is reported separately from a successful save. Other open clients reconcile on their normal refresh/focus cycle; ensure that cycle refreshes calendar state as well as items/tasks.

Keep the existing browser-local grid visibility layer for enabled calendars. Preserve saved entries for absent or disabled calendars when changing sidebar toggles; re-enabling a calendar restores its prior browser-local choice. A disabled default task calendar uses the existing eligible-calendar fallback without deleting the user's saved preference.

### Keep controls narrowly scoped

Use one selected-provider state and a provider-specific panel. Each connection is boxed with a small accessible rename icon immediately next to its name, a calendar multi-select with colored dots and checkmarks that saves each change immediately, an accessible remove icon, and the existing reconnect action. Rename edits the name in place and saves on blur or Enter using a narrow server-side name update or an equivalent credential-preserving operation; it must not expose the old general edit form. CalDAV creation opens a centered dialog and retains its test and credential controls. Preserve OAuth return feedback and make the relevant provider available after authorization.

## Risks / Trade-offs

- **Stable ID changes** → Provider calendar identity changes can make an old disabled ID no longer match; retain absent IDs and document that a genuinely new identity is enabled by default.
- **Unavailable provider or stale selection** → Show discovery errors, retain the last committed configuration, and reject stale source revisions; never infer that an empty or failed response means all calendars should be disabled.
- **In-flight requests and other browsers** → Apply generation checks and client pruning so old responses do not restore disabled data; refresh other clients on their normal focus/poll cycle.
- **Removal and re-addition** → A replacement connection receives a new identity and may not inherit local visibility or calendar selection; clearly communicate that removal does not delete remote data.

## Migration Plan

Existing sources omit the disabled-ID field and therefore remain enabled. The first selection change writes it with the other source configuration; existing credentials, pinned CalDAV metadata, and local visibility preferences remain intact. No one-off migration is needed. Rollback to a version that ignores or drops the new field will re-enable calendars; back up source configuration before rollback if selections must be restored.
