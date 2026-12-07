# Design

## Context

See proposal.md for motivation and the three delta specifications for behavior contracts.

The route-local calendar view owns interaction state and loads calendar data through a merging client store. Its sidebar disappears below 760px. Week start and snapping are currently fixed defaults; the display zone is derived from the browser. CSS follows the operating system theme.

Sources are loaded from `data/sources.json`, with an environment-driven Radicale fallback when the file does not exist. Runtime source loading is memoized. Both provider adapters retain module-level state. Google accepts preconfigured credentials but has no browser authorization flow or durable token-refresh handling. Source IDs are part of calendar and item identities.

The user selected an authenticated reverse proxy protecting the entire app as the access boundary. The app is a shared calendar installation, not a per-user account service.

## Goals / Non-Goals

**Goals:** Keep UI preferences browser-local; make source mutations atomic and immediately observable; retain source identities and compatibility with existing configuration; isolate all credentials and OAuth exchanges on the server.

**Non-Goals:** Application sign-in, per-user source ownership, a database migration, remote calendar deletion, Google Tasks support, changing recurrence/write semantics, or managing proxy credentials in the app.

## Decisions

### 1. Route-local modal and browser preference state

Add a Settings dialog alongside the existing entry panel rather than introducing a settings route. Place the desktop cog in the sidebar footer and a labeled mobile trigger in the toolbar when the sidebar is hidden. Use an accessible modal with focus containment, close/restore behavior, and keyboard-shortcut suspension in the calendar owner. An open entry editor and Settings must not compete for focus.

Use one validated, versioned General-preference record under a new localStorage key, separate from zoom and visibility. Initial values match current behavior. Week start supports all seven weekdays; snap choices are 5, 10, 15, 30, and 60 minutes. Time zone supports Automatic and valid IANA zones. Persistence failures produce a visible warning while the current valid in-memory selection remains usable.

Feed preferences into existing week/range and interaction calculations instead of duplicating them inside the dialog. Zone changes recompute display ranges, current-time/today state, and editor formatting without issuing writes. Reconcile or cancel pending gestures/drafts before changing their temporal coordinate system. Apply theme through a root attribute; System continues to follow the media query. A dedicated settings route and server-stored General preferences were rejected because they add navigation and cross-browser coupling.

### 2. Explicit source-management boundary

Add source list/create/update/delete and CalDAV draft-test endpoints separate from existing item APIs. Return an allowlisted editable DTO with credential-presence flags and a configuration revision. Credential changes use explicit keep/replace/clear intent; a blank rendered password must not erase a stored password. Provider identity is immutable for edits. Generate new source IDs server-side.

Keep existing optional calendar metadata and legacy Google client configuration intact when merging edits. Deployment-configured OAuth credentials supply new interactive Google connections; legacy per-source client configuration remains supported. Validate draft input without serializing unvalidated request bodies or provider errors.

Require same-origin checks for unsafe requests, including authorization initiation. Use a configured canonical public app origin for checks and OAuth URLs; do not construct trusted redirects from arbitrary forwarded headers. The authenticated proxy must cover all app paths and prevent direct access to the upstream. This is a deployment requirement, not an application-enforced login. An admin token or new account system was rejected in favor of the user's selected proxy boundary.

### 3. Retain the JSON persistence format

Use a single server-side repository boundary for configuration reads, mutations, and OAuth credential updates. Serialize writes in the supported single-process deployment. Compare the submitted revision with current committed configuration and return a conflict for stale mutations. Merge token updates against current source state so refresh cannot resurrect a removed source or overwrite a newer reconnect.

Validate the complete merged configuration before writing. Write a restrictive-permission temporary file in the same directory, flush it, atomically rename it, and flush the containing directory on supported deployment filesystems before acknowledging success. Reload/invalidate the memoized configuration only after commit. Separate post-commit refresh errors from save errors: a refresh failure must not imply the durable save was rolled back. A rename/durability ambiguity requires rereading committed state and reporting the uncertainty rather than claiming the previous configuration is intact.

The first saved file materializes the effective source list, including the environment fallback if still present; after that, the file remains authoritative. Document this behavior. Do not wrap the existing array in a new file schema; derive a revision from its committed content. A database and multi-replica locking are out of scope; document that only one app instance may write this file and external manual edits require coordination.

### 4. Production cache lifecycle and client reconciliation

Expose production invalidation boundaries rather than calling test-only reset functions. Invalidate the affected provider clients, calendar references, range caches, roles, and sync state. Use source/configuration generations to prevent in-flight responses based on old credentials from repopulating invalidated state.

The implementation uses a global configuration generation and lazily invalidates provider caches when it changes, favoring consistency over per-source cache bookkeeping in this single-process app. Token-only persistence refreshes the source snapshot without advancing that generation. The client still prunes only the changed source's items and retains unrelated cached items.

After a committed change, reload safe source/calendar metadata and the active range. Prune removed or changed sources' client items before merging fresh data; fetching alone is insufficient because the current store merges by identity. Preserve unaffected items and visibility preferences. Cancel outstanding requests or discard outdated responses. Close an editor referencing a removed source with explicit feedback. Provider refresh failures remain visible and must not restore removed data through stale-cache fallback.

### 5. Server-managed Google OAuth

Configure `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and the canonical public app origin at deployment. Derive a fixed callback path, register that exact URI in Google, and request only the Calendar scopes needed by existing discovery and write operations. Use the existing Google OAuth library and offline authorization rather than manual token entry for new connections.

Initiation creates a short-lived server-side pending attempt containing state, PKCE verifier, optional reconnect source ID, and configuration revision. Bind it to an HttpOnly SameSite=Lax browser cookie, Secure in production. Validate and consume state before code exchange, including error callbacks; a restart expires pending attempts rather than weakening verification. Keep return destinations fixed to the app.

Persist credentials through the shared source repository before reporting success. Preserve an existing refresh token if Google omits one on reconnect; require renewed consent if a new connection lacks offline credentials. Subscribe to token refresh updates and durably merge replacements. A late callback or refresh must conflict safely if its source was removed or reconnected meanwhile.

Return to Settings/Sources with safe success, cancellation, or failure feedback, never tokens. Reconnection retains source ID/name; adding an account creates a distinct connection. Local removal drops stored credentials but does not delete remote data or automatically revoke unrelated Google grants.

## Risks / Trade-offs

- [Proxy misconfiguration exposes shared credentials and write access] -> Document mandatory whole-app authentication, upstream isolation, HTTPS, and same-origin checks; verify proxy behavior during deployment.
- [CalDAV testing contacts server-selected URLs] -> Limit protocols to HTTP(S), reject URL-embedded credentials, bound request timeouts, and redact errors. Trusted administrators may intentionally connect private-network CalDAV servers; this is not safe for untrusted public users.
- [Plaintext credentials in the existing JSON format] -> Restrict file permissions, avoid logs/browser persistence, and protect mounted data and backups. Encryption/key management is not added here.
- [Concurrent requests or stale caches reverse a source change] -> Serialize persistence, use revisions/generations, and test late responses, token refresh, removal, and reconnect races.
- [Time-zone changes interact with DST and gestures] -> Reuse Temporal-based calculations and test DST boundaries, unchanged instants, all-day dates, and cancellation of active interactions.
- [OAuth requires real deployment credentials and Google consent configuration] -> Automate mock coverage and document a separate manual verification checklist; do not equate mocks with live Google verification.
- [Just is a host prerequisite] -> Ensure it is available before implementation validation; do not bypass recipes with direct package-manager or Docker commands.

## Migration Plan

1. Back up `data/sources.json` and confirm the data directory supports durable same-directory replacement.
2. Configure the authenticated proxy, isolated upstream, canonical origin, and optional Google OAuth client/registered callback.
3. Deploy using `just prod-build` and `just prod-up`. Existing file sources and default General preferences continue to load without migration.
4. Verify General preferences, a CalDAV connection, and Google connect/refresh/reconnect using the documented deployment checklist.
5. To roll back, restore the prior app image and backed-up source file if needed. Browser General preferences are isolated from existing zoom/visibility keys and can be ignored by the prior version.
