# Google Calendar OAuth

[Back to README](../README.md)

Configure a Google OAuth web client and enable the Google Calendar API.
Provide `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `ORIGIN` as runtime
environment variables (or in an ignored `.env` file for production Compose).
`ORIGIN` is the canonical public origin, for example
`https://calendar.example.com`, without a trailing slash or path. Register exactly:

```text
https://calendar.example.com/api/sources/google/callback
```

The app requests `https://www.googleapis.com/auth/calendar.calendarlist.readonly`
and `https://www.googleapis.com/auth/calendar.events` for existing discovery
and event writes, plus offline access and renewed consent. Configure the
consent screen and allowed test users as required by Google. A testing-mode
consent app may have expiring grants. In Sources, choose Sign in with Google
for each new connection; use Reconnect to retain a connection's ID and name.
Tokens stay server-side, refresh updates are persisted, and revoked grants
require reconnection. Removing a local connection does not revoke unrelated
Google grants.

## Task calendar sync

The **Settings -> Sync** section mirrors one CalDAV task calendar into an
enabled, writable Google calendar. It uses the existing `calendar.events`
permission; no additional Google OAuth scope is requested. Each task's state is
shown by ⬜ NEEDS-ACTION, 🔄 IN-PROCESS, or ✅ COMPLETED at the start of the
event title; cancelled tasks have no mirrored event. Each mirrored event's
description ends with a managed-by-ZKoyomi note.

Mirroring is one-way: edits or deletions made to mirrored events in Google are
overwritten on the next full reconciliation and never change the task. API
usage is change-driven: scheduled runs poll the CalDAV calendar every minute
and only call Google (`events.list` plus one write per differing event) when a
task changed, or when the configurable reconciliation interval (default 15
minutes) has elapsed since the last full pass; calendar identities are
resolved once per source configuration rather than on every run. A quiet
connection therefore costs about four Google reads per hour. The sync manages the
title, description, location, schedule, status, and reminders of each
mirrored event; colour and other Google-only fields are left as set in Google.
Reminders are written as explicit overrides (`useDefault: false`) with the
task's lead time before the event start, clamped to Google's 4-week limit and
five-override maximum. Mirrored events are
identified by private extended properties and deterministic event IDs; other
Google events are never changed. Recurring tasks are mirrored as their next 7
occurrences, and past mirrored occurrences are kept. Removing the sync
connection keeps the mirrored events.

Production **must** sit behind an authenticated HTTPS reverse proxy protecting
the entire app, including all API routes and the Google callback. Prevent
direct access to the upstream; production Compose binds port 3000 to localhost.
There is no application sign-in or per-user source ownership. The app rejects
cross-origin settings mutations in addition to proxy authentication; arbitrary
forwarded hosts are not trusted for OAuth redirects. CalDAV endpoints may be
private-network servers, so only trusted administrators should manage sources.
For development the default OAuth origin is `http://localhost:5173`. Source
settings also accept `http://127.0.0.1:5173` when `ORIGIN` is unset. Configure
`ORIGIN` to use another OAuth origin or to restrict settings to a single origin.

See [self-hosting](./self-hosting.md) for deployment instructions.

## Live deployment checklist

Requires real credentials and a Google account:

1. Confirm an unauthenticated request to the app, source APIs, and callback
   is denied by the proxy; confirm the upstream is not publicly reachable.
2. Connect Google, confirm calendars/events load, and rename the connection.
3. Confirm token refresh persists and the account remains usable after restart.
4. Reconnect and verify the source ID/name are unchanged; add a second account.
5. Cancel consent and verify existing connections remain unchanged. Revoke a
   grant in Google and verify the app reports reconnection is needed.
6. Remove one local connection and verify remote events are unchanged.

Automated tests mock Google authorization and token responses; they do not
verify live consent, Google's deployment configuration, or proxy authentication.
