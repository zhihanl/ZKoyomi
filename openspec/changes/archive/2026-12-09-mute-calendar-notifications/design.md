# Design

## Context

See proposal.md for motivation. Browser preferences already hold device reminder timing and refresh the server registration on load and preference changes. The worker reads registrations every tick but caches provider items.

## Goals / Non-Goals

**Goals:** Apply device-specific exclusions before trigger delivery, independently of cached provider data, and retain choices when notifications are disabled and re-enabled.

**Non-Goals:** Provider alarm edits, app-wide muting, per-entry muting, calendar visibility changes, or muting sample notifications.

## Decisions

- Add optional `mutedCalendarIds` to existing browser preferences and registration schemas. Missing values mean no exclusions, preserving version-1 data and existing clients. Validate arrays of nonempty strings, and deduplicate them. Keep unknown IDs so temporarily unavailable calendars retain their choices.
- Use a "Choose calendars" disclosure in Reminders with checkboxes labeled with calendar and source names. Checked means notifications enabled; all calendars, including newly discovered ones, default to checked. Store only unchecked IDs. Allow configuration before enabling notifications. Existing read-only calendars are included because receiving reminders does not require write access.
- Save desired preferences locally, then synchronize an enabled registration with a pending state. Report failures explicitly and offer retry; do not claim remote success. Re-enable and page load resend the choices. Reuse existing registration APIs rather than introduce a separate endpoint.
- Filter each item against the current device's muted IDs on every worker tick, not in provider loading or the cached snapshot. This keeps other devices unaffected and changes effective without a provider refresh.
- Continue advancing the existing delivery watermark while muted. Unmuting resumes future reminders rather than replaying previously skipped triggers.

## Risks / Trade-offs

- [Failed server synchronization leaves the old remote selection active] -> Display an explicit error and Retry action; refresh registrations on reload.
- [Calendar IDs change after source recreation] -> Choices follow stable calendar IDs, not ambiguous names.
- [Legacy clients omit exclusions] -> Treat omission as an empty list, matching existing full registration replacement semantics.

## Migration Plan

Deploy without a file migration; absent exclusions default to none. Rollback ignores the added fields and restores delivery from all enabled calendars.
