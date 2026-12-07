# Proposal

## Why

Calendar preferences have no settings UI, and connecting providers currently requires manually editing server configuration. A settings dialog will make the calendar configurable in the browser and allow multiple CalDAV and Google Calendar connections to be managed without restarting the app.

## What Changes

- Add a small cog button at the bottom-right of the left calendar sidebar that opens a popup dialog with two navigation items: General and Sources. Provide an equivalent entry point when the sidebar is hidden on mobile.
- Add General controls for first day of week, System/Light/Dark theme, display time zone, and time snap interval; persist these per browser and apply them without altering existing calendar items.
- Add CalDAV and Google Calendar sections under Sources, each supporting multiple connections, connection names, editing, and local removal.
- Add CalDAV connection configuration and explicit connection testing.
- Add Sign in with Google through server-managed OAuth, including reconnecting accounts and persisted refresh credentials.
- Persist source changes server-side, retain existing source configuration compatibility, and refresh calendars and items after changes.
- Keep secrets out of source-list responses and browser storage. Rely on an authenticated reverse proxy protecting the entire app, as agreed; do not add application sign-in.
- Preserve existing calendar visibility and zoom preferences, remote calendar data, provider write semantics, and item API contracts.

## Capabilities

### New Capabilities

- `calendar-settings`: Accessible settings dialog, General preferences, browser persistence, and application of preferences to the calendar.
- `source-management`: Multiple provider connections, CalDAV configuration/testing, credential-safe source persistence, and live source refresh.
- `google-calendar-auth`: Google authorization, callbacks, credential lifecycle, reconnecting, and OAuth failure handling.

### Modified Capabilities

None. Existing `calendar-view` requirements already specify configurable week start and snapping; this change provides their controls. New preference and source-management behavior is owned by the capabilities above.

## Impact

- Route-local settings UI under `src/routes/_components`, reusable preference logic under `src/lib/calendar`, and server-only source persistence and OAuth modules under `src/lib/server`.
- New source-management and OAuth API routes; existing calendar/item response formats remain unchanged.
- Existing `data/sources.json` remains the source persistence location. Updates require atomic writes, explicit failure reporting, provider cache invalidation, and client cache reconciliation.
- Google OAuth requires deployment-level client configuration and a registered public callback URL. Production deployments exposing settings must protect the entire app, including API and callback routes, with an authenticated reverse proxy.
- Reuse the existing Google API dependency; no new dependency is planned.
- Add focused unit, Radicale integration, and browser tests. Run project operations through the justfile and update deployment/developer documentation.
