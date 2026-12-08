# Tasks

## 1. Source persistence and discovery

- [x] 1.1 Add validated per-source disabled calendar IDs and revision-checked updates that preserve credentials, pinned metadata, absent IDs, and new-calendar defaults; verify with focused repository tests for legacy files, conflicts, rename, and token refresh.
- [x] 1.2 Add source-scoped discovery and selection management for all calendars, including disabled ones; verify both provider paths, isolation from unrelated provider failures, discovery errors, and selection updates with focused API/provider tests.
- [x] 1.3 Document selection persistence and the source-management API in `docs/calendar-sources.md` and `docs/api.md`; verify the documentation matches the implemented request and response behavior.

## 2. Enabled-calendar behavior

- [x] 2.1 Filter normal calendar, event, task, and completed-history responses and reject stale operations on disabled calendars; verify provider/service tests cover empty selections, re-enablement, and create, move, edit, and delete attempts.
- [x] 2.2 Reconcile disabled calendars, cached items, task history, open editors, and other browser sessions after selection changes; verify focused tests cover in-flight responses and partial refresh failures.
- [x] 2.3 Preserve browser-local visibility for disabled and re-enabled calendars and fall back from disabled default task calendars; verify focused tests for sidebar toggles, task views, and destination selection.

## 3. Sources settings interface

- [x] 3.1 Replace simultaneous provider sections with provider buttons and individually separated connections; verify keyboard-accessible switching and narrow-screen layout in browser tests.
- [x] 3.2 Replace general Edit controls with small accessible rename icons immediately next to connection names while retaining CalDAV add/test, Google sign-in/reconnect, and confirmed removal; verify placement and that rename preserves identity, credentials, and selection in browser tests.
- [x] 3.3 Add an accessible per-connection multi-select showing enabled and disabled calendars, with clear discovery, save, conflict, and refresh feedback; verify multi-selection, re-enablement, empty selection, and error states in browser tests.
- [x] 3.4 Update `docs/user-guide.md` and `docs/calendar-sources.md` for provider navigation, rename-only editing, shared enablement, and browser-local visibility; review against the implemented interface.

## 4. Integration verification

- [x] 4.1 Run focused tests through the project's `just` recipes and verify both providers, shared selection persistence, and unchanged remote data across disable/re-enable.
- [x] 4.2 Run the appropriate broader project checks and browser suite through the project's `just` recipes; resolve regressions caused by this change.
