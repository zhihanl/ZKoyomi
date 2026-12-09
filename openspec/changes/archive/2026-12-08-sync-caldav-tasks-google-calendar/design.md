# Design

## Context

The app's sources and enabled calendars are shared, while General preferences and grid visibility are browser-local. Google calendars expose VEVENTs, not tasks. CalDAV task retrieval for views expands recurring tasks only for a limited window, and the Google grid cache is range-based and in-memory, so neither is a complete synchronization snapshot. ZKoyomi already supports all four VTODO states and detaches a completed recurring occurrence into an independent task while excluding that date from the series. See the proposal and task-calendar-sync specification for behavior.

An earlier iteration of this change designed a two-way sync. Field conflicts, reverse schedule mapping, ambiguous initial matching, and Google-side recurrence exceptions made it complex and left recurring occurrences unsupported. Mirroring one way removes those problems.

## Goals / Non-Goals

**Goals:**

- Mirror scheduled CalDAV tasks, including every recurrence ZKoyomi can expand, into Google events reliably across restarts and transient failures.
- Make Google match CalDAV on every run without storing per-item history.
- Never modify CalDAV tasks or Google events the sync does not own.

**Non-Goals:**

- Propagating any Google edit back to CalDAV, including state changes made by editing the title prefix.
- Matching or adopting existing Google events.
- Google Tasks integration, account sign-in, or a new per-user access model.
- Deduplicating a task and its mirrored event in ZKoyomi views.
- Running multiple writers against the same app data directory; the existing deployment already assumes a single writer.

## Decisions

### Persist connections and health only

Store shared connections, revision, and per-connection health (last successful sync, last error, and unsynced-item issues) in durable server-side storage under the existing data directory. Use atomic, restrictive writes and revision checks like existing shared settings; never persist credentials. Pair Google calendars by provider calendar ID and CalDAV calendars by normalized collection URL rather than only the source-qualified UI ID. This catches the same URL through multiple source connections, but cannot detect different URLs that alias the same CalDAV calendar; warn users of that limitation. Validate uniqueness again during save.

Source-qualified IDs remain references for locating credentials and displaying calendars. Source removal, disabling, lost permissions, and identity changes pause the connection and never imply remote deletions. Removing a sync stops it and deletes only its local configuration; mirrored events remain in Google. Browser-local preferences and grid visibility do not affect sync eligibility.

No item links, snapshots, or operation journal are stored. Each run derives everything from the current CalDAV calendar and the Google events the sync owns.

### Own mirrored events through deterministic identities

Each mirrored event is identified by the paired CalDAV calendar identity, the task UID, and an occurrence key: empty for a non-recurring task, or the occurrence's iCalendar RECURRENCE-ID value for a recurring one. The Google event ID is the lowercase SHA-256 hex digest of those values, which is valid Google base32hex. The same values are stored in the event's private extended properties so owned events can be listed with a `privateExtendedProperty` filter.

An event is owned only when its markers match the connection's CalDAV identity and its ID equals the digest of its markers; copies or other events are ignored. Because IDs are deterministic, a retry after a crash or lost response finds the event it already created instead of duplicating it, and re-adding a removed connection resumes ownership of its earlier events.

Deleted Google events keep their IDs as cancelled entries. Listings include cancelled owned events so a deleted mirror can be restored by updating it back to confirmed; if an insert reports the ID already exists, the sync updates that event instead.

### Reconcile by desired state

A server-owned worker runs each connection at a bounded interval (initially one minute) and on request, without overlapping runs per connection, and stops cleanly on shutdown. A run:

1. Reads the complete CalDAV task collection, verifying the collection version did not change during the listing.
2. Lists all owned Google events, including cancelled ones, across all pages.
3. Computes the desired event for each scheduled task or occurrence.
4. Creates missing events, updates owned events whose managed fields differ (including restoring cancelled events), and deletes owned events that are no longer desired.
5. Records health and unsynced items, then invalidates provider and calendar caches when anything changed.

Managed fields are the summary, description, location, start, end, status, and absence of a Google recurrence. Other event fields, such as reminders, colors, attendees, visibility, and availability, are left as the user sets them. Google edits to managed fields are overwritten without conflict detection. Writes are unconditional because CalDAV always wins.

An incomplete or failed listing from either provider aborts the run before any write. Any write failure stops the run and reports the error; the next run retries from scratch and converges because every step is idempotent. If any CalDAV resource cannot be parsed, its UID is unknown, so the run skips deleting events for tasks that appear missing.

### Map task fields and schedules

The event summary is the state prefix (⬜ NEEDS-ACTION, 🔄 IN-PROCESS, ✅ COMPLETED, ❌ CANCELLED), a space, and the task title. The description is the task description, if any, followed by a note that the event is managed by ZKoyomi and edits should be made to the task. Location is copied.

Schedules use the app's existing placement rules: date-only tasks become all-day events with Google's exclusive end date; timed tasks with both boundaries use that interval; and start-only or due-only tasks use the existing 30-minute grid projection. Time zones are preserved. Undated tasks have no event and are reported; if a mirrored task becomes undated, its event is deleted, and it is recreated when the task is scheduled again.

### Expand recurring tasks

Recurring tasks are expanded with the same `ical.js` rules, overrides, and exclusions used by calendar views, rather than translating recurrence rules into Google recurrence. Each occurrence becomes an ordinary Google event with its own state prefix. This supports every rule and exception ZKoyomi can read, so no recurring task is reported as unsupported only because of its recurrence.

For each open series, the desired set is the next 7 occurrences whose projected end is after the current time, plus past occurrences that already have a mirrored event. Past mirrored occurrences are kept and updated if they still exist in the series. Mirrored events are deleted when their occurrence is excluded, moved out of the series by a rule change, beyond the next 7 future occurrences, or when the task is deleted. A COMPLETED or CANCELLED series creates no new occurrences, and its future mirrored occurrences are deleted. Expansion stops at the same iteration limit used by calendar views; a series exceeding it is reported as unsupported and its events are left unchanged.

When ZKoyomi detaches a completed occurrence, the series excludes that date, so its occurrence event is deleted. The detached task is mirrored as its own event.

### Settings and operational visibility

Add a Sync section to the accessible settings dialog with calendar selectors, a confirmation before creating a connection that explains the one-way behavior and overwriting, and one card per connection. Each card identifies both calendars, last successful sync, running/error state, and unsynced items, and offers manual sync and confirmed removal. Keep source names visible when calendars have identical names. Validate all mutations server-side and use the existing same-origin boundary; do not expose credentials or provider error details containing secrets.

## Risks / Trade-offs

- **Google edits are lost** → The description note and confirmation text explain that mirrored events are managed and edits are overwritten. Users are directed to edit tasks.
- **Large initial mirror** → Every scheduled non-recurring task is mirrored, including old completed ones. The confirmation explains this; writes are sequential and resume on the next run after quota or transient errors.
- **Wrong deletions** → Only events owned by the connection are ever deleted, incomplete listings abort the run, and orphan deletions are skipped when any task resource cannot be parsed.
- **Series not visible as series in Google** → Occurrences appear as ordinary events and only the next 7 future occurrences exist at a time. This is accepted for faithful mirroring of every recurrence.
- **Worker crash or restart** → Deterministic IDs and desired-state reconciliation make every run idempotent without a journal.
- **Permissions and source identity change** → Pause rather than infer deletion; instruct users how to reconnect or remove the sync.

## Migration Plan

Existing installations have no connections and perform no sync until a user confirms one. Persist the new state alongside the existing data volume and document backup and single-writer requirements. To roll back, stop the app and remove the sync; mirrored events remain in Google and can be deleted manually. Re-enabling later reuses existing mirrored events because their IDs are deterministic.
