# Tasks

## 1. Connection state and management

- [x] 1.1 Store validated sync connections and per-connection health (last success, last error, unsynced issues) with revision-checked atomic writes and no credentials or per-item state; verify legacy startup, persistence, stale edits, and write failures with repository tests.
- [x] 1.2 Resolve Google calendar IDs and normalized CalDAV collection URLs and validate enabled, one-to-one pairing with a writable Google calendar; verify duplicate, read-only, disabled, missing, and concurrent selection cases.
- [x] 1.3 Provide same-origin create, run, and remove APIs with safe responses, lifecycle fencing, confirmed removal, and source-loss pausing; verify authorization boundaries, stale requests, and unchanged remote data with focused API tests.

## 2. Mirroring

- [x] 2.1 List owned Google events (including cancelled ones) by private markers across all pages, and complete CalDAV task collections independent of UI caches; verify pagination, incomplete listings, expired tokens, and inaccessible calendars.
- [x] 2.2 Compute desired events from tasks: state prefix, managed description note, location, and schedule projection for date-only, start/due, duration, start-only, and due-only tasks; verify all four states, time zones, DST, and all-day exclusive ends.
- [x] 2.3 Expand recurring tasks into the next 7 unfinished occurrences plus already-mirrored past occurrences, honoring overrides, exclusions, detachment, and closed series; verify occurrence edits, passing occurrences, truncation, and the iteration limit.
- [x] 2.4 Reconcile owned events to the desired set with deterministic IDs: create, overwrite managed fields while preserving Google-only fields, restore deleted events, and delete undesired ones; verify Google edits are reverted, undated transitions, unreadable tasks suppress orphan deletion, and restart convergence without duplicates.

## 3. Worker and settings

- [x] 3.1 Start and stop a serialized per-connection background worker with manual runs, retry, health state, and cache invalidation; verify no-browser syncing, no overlapping runs, shutdown, restart, and provider failures.
- [x] 3.2 Provide an accessible Sync settings section with per-connection cards, eligible selectors, confirmation of one-way mirroring and overwriting, manual sync, removal, health, and unsynced items; verify keyboard use, mobile layout, multiple pairs, and failure feedback in browser tests.
- [x] 3.3 Update the user guide, provider, API, and self-hosting documentation for setup, one-way behavior, the managed note, recurrence expansion, undated tasks, deletion, backup, and removal; review against the implemented behavior.

## 4. Integration verification

- [x] 4.1 Run focused unit and provider integration tests through the project's `just` recipes, covering restart convergence, overwriting, recurrence, and deletion safety.
- [x] 4.2 Run project checks and focused browser tests through the project's `just` recipes; verify cards, source lifecycle, view refresh, and normal calendar behavior.
- [x] 4.3 Validate the OpenSpec change and confirm each completed subtask has been checked immediately after its own verification.
