# Tasks

## 1. General preferences and calendar integration

- [x] 1.1 Add typed, validated browser-local General preferences with existing defaults and isolated persistence; add unit tests for reload, invalid values, and storage failures, verified through `just test`.
- [x] 1.2 Apply first-day-of-week and display-zone preferences through existing calendar calculations; add focused tests for week boundaries, DST, unchanged timed instants/all-day dates, and safe cancellation of active interactions, verified through `just test` and `just test-e2e`.
- [x] 1.3 Replace fixed interaction snap/minimum values with the selected interval; test creation, movement, and resizing with a non-default interval through `just test-e2e`.
- [x] 1.4 Add System/Light/Dark overrides while preserving system behavior; verify explicit overrides and system changes in browser tests through `just test-e2e`.
- [x] 1.5 Document preference defaults, browser-local scope, snap choices, and persistence-error behavior in README; verify the documented controls match the implementation.

## 2. Settings dialog and entry points

- [x] 2.1 Add the sidebar-footer cog, mobile entry point, and Settings popup with General/Sources navigation and General controls; verify placement, section switching, and narrow-screen usability through `just test-e2e`.
- [x] 2.2 Implement modal focus containment/restoration, close/Escape behavior, calendar shortcut suspension, and entry-editor coordination; add browser tests for those interactions through `just test-e2e`.
- [x] 2.3 Verify browser reload retains General preferences without changing existing visibility/zoom keys through `just test-e2e`; update README with desktop/mobile settings access.

## 3. Durable source-management boundary

- [x] 3.1 Add a serialized source repository with revision checks, validated merging, atomic durable writes, restrictive permissions, and runtime reload; test stale saves, write failures, and post-rename uncertainty through `just test`.
- [x] 3.2 Preserve existing source arrays, IDs, credentials, optional calendar metadata, legacy Google configuration, and environment fallback behavior; add compatibility tests through `just test` and document first-save materialization in README.
- [x] 3.3 Add safe source list/create/update/delete and CalDAV draft-test APIs with explicit credential keep/replace/clear intent; test safe DTOs, credential preservation/redaction, invalid inputs, and conflicts through `just test`.
- [x] 3.4 Add canonical-origin configuration and cross-origin mutation protection; verify rejected untrusted origins and safe OAuth redirect construction through `just test`, and document mandatory authenticated-proxy coverage and isolated upstream deployment in README.
- [x] 3.5 Bound CalDAV draft-test requests and validate URLs/authentication; verify successful discovery and no persistence against seeded Radicale, and authentication failure with mocks through `just test` (Radicale development authentication is disabled).

## 4. Source reconciliation and Sources UI

- [x] 4.1 Add production provider invalidation and configuration-generation guards; test that old in-flight responses cannot restore stale credentials, removed calendars, or sync state through `just test`.
- [x] 4.2 Reconcile client sources, calendar lists, items, outstanding loads, and affected editors after source changes; test pruning despite another provider's refresh failure and preservation of unaffected visibility/items through `just test` and `just test-e2e`.
- [x] 4.3 Build named multi-connection CalDAV forms and Google connection placeholders/actions in Sources, with credential-presence indicators, connection testing, save errors, and confirmed local removal; verify multi-connection CRUD and retained credentials through `just test-e2e`.
- [x] 4.4 Add integration/browser coverage proving source changes work without restart and removal does not invoke remote deletion, including persistence-success/refresh-failure feedback; verify through `just test` and `just test-e2e`.
- [x] 4.5 Update README with shared source scope, connection editing/testing, local-only removal, file permissions/backups, and single-writer constraints; verify instructions match the delivered UI and persistence behavior.

## 5. Google OAuth and credential lifecycle

- [x] 5.1 Add deployment OAuth configuration and browser-bound state/PKCE initiation/callback routes; mock-test missing configuration, mismatched/expired/replayed state, and cross-origin initiation through `just test`.
- [x] 5.2 Add server code exchange and atomic create/reconnect with stable source identity, safe return feedback, and offline-token requirements; mock-test success, cancellation, exchange/save failure, missing refresh credentials, and concurrent remove/reconnect through `just test`.
- [x] 5.3 Integrate durable token refresh with the provider and source repository; test refresh-token retention/replacement, revoked grants, persistence errors, and late refresh races through `just test`.
- [x] 5.4 Wire Sign in with Google and reconnect actions into Sources; add mocked browser coverage for return-to-Sources success, cancellation, error, and multiple Google connections through `just test-e2e`.
- [x] 5.5 Document Google client setup, exact callback registration, required scopes, offline consent, proxy/HTTPS requirements, and a live connect/refresh/reconnect checklist in README; distinguish automated mock coverage from live verification requiring deployment credentials.

## 6. End-to-end validation

- [x] 6.1 Ensure Just is available and run `just validate`; verify type checks, lint, unit/integration tests, and serial browser tests pass without regressing existing calendar editing, visibility, zoom, or read-only behavior.
- [x] 6.2 Run `just prod-build`; verify the production image builds with the new routes and settings modules without embedding OAuth secrets.
- [x] 6.3 Review the delivered behavior against all three delta specs and run `openspec validate add-calendar-settings --strict`; record any live Google/proxy verification not performed rather than claiming it passed.

## Validation record

- `just validate`: zero type errors/warnings, 21 test files / 122 unit and integration tests, lint/format checks, and 20 serial browser tests passed.
- `just prod-build`: production image built successfully. OAuth credentials are runtime environment configuration; environment files and source data are excluded from the Docker build context.
- `openspec validate add-calendar-settings --strict`: passed.
- Live Google consent/refresh and authenticated reverse-proxy behavior were not tested: no deployment credentials or proxy configuration were supplied. README includes the required deployment verification checklist.
