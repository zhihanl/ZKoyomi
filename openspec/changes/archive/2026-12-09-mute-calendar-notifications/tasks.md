# Tasks

## 1. Registration and delivery

- [x] 1.1 Extend registration validation/storage/API and worker filtering with backward-compatible muted calendar IDs; update API docs and verify repository, API, and worker tests cover validation, restart persistence, device isolation, cached snapshots, and unmute behavior.

## 2. Device settings

- [x] 2.1 Add validated browser preferences, registration forwarding, Reminders calendar checkboxes, pending/error/retry feedback, and user documentation; verify preference tests and browser tests cover persistence, payloads, re-enabling, and retry.

## 3. Integration verification

- [x] 3.1 Format changed files with `just format`, run `just check`, focused tests and browser tests, and `just lint`; validate OpenSpec with `openspec validate mute-calendar-notifications --strict`.

## Workflow follow-up

- Archive the verified change through `just archive mute-calendar-notifications` and confirm synchronized specs and persisted changelog notes.
- Commit and push implementation/archive changes, then run the requested `just release minor` and verify the release outputs.
