# Calendar source configuration

[Back to README](../README.md)

Use **Settings -> Sources** to manage connections through the UI. The server
reads `data/sources.json` when it first handles an API request. The file is
ignored by git because it may contain provider credentials. It must be a JSON
array; each entry has a stable `id`, a `provider` (`caldav` or `google`), and a
display `name`.

Choose CalDAV or Google Calendar to open that provider's connections. Use the
rename icon next to a connection name to edit it in place; click away or press
Enter to save. Use **Choose calendars** to open the color-coded list; changes
are saved immediately for everyone. Reopen it to re-enable a disabled
calendar. Use the x icon to remove a connection after confirmation. To change
CalDAV connection details, remove and re-add the
connection; the new connection has a new identity and does not inherit its
previous selections. Removal never deletes remote data.

For the seeded development Radicale server, the app uses
`CALDAV_URL=http://radicale:5232/` as a development source when
`data/sources.json` is absent. To configure it explicitly, create:

```json
[
	{
		"id": "radicale-dev",
		"provider": "caldav",
		"name": "Radicale development",
		"url": "http://radicale:5232/",
		"authMethod": "Basic",
		"username": "dev",
		"password": "dev",
		"calendars": [
			{
				"name": "Calendar",
				"url": "calendar/",
				"components": ["VEVENT", "VTODO"]
			}
		]
	}
]
```

CalDAV entries accept `url`, optional `username` / `password`, `authMethod`
(`Basic`, `Digest`, or `Bearer`), and optional `accessToken` and
`displayTimeZone`. Optional `calendars` can pin calendar name, URL, supported
`components`, color, and read-only state; this is useful for minimal servers
such as the seeded Radicale instance. Google entries accept `accessToken` or
`refreshToken`, and optional `clientId` / `clientSecret`. Existing credentials
remain supported; new Google connections use
[Sign in with Google](./google-calendar.md). A missing source file without
`CALDAV_URL` means no configured sources; malformed JSON or invalid fields
produce a server configuration error.

The first settings save writes the effective connection list (including the
development Radicale fallback, unless removed) to `data/sources.json`. The
file then becomes authoritative. Existing IDs and optional pinned calendar
metadata are preserved on edits. Run only one app instance writing this file,
and coordinate manual edits with the running app. Back up the file before
deployment changes. Writes use restrictive file permissions and atomic
same-directory replacement; ensure the app user can write the mounted data
directory and the filesystem supports file/directory flushing. Credentials
remain plaintext server-side in this file: protect mounted data and backups.

Each connection can store `disabledCalendarIds`, a list of source-qualified
calendar IDs disabled for everyone using the app. An absent or empty list
enables every discovered calendar, including calendars discovered later.
Temporarily unavailable disabled calendars retain their selection. These IDs
are managed through Sources and are separate from browser-local grid visibility.

## Reminders on CalDAV entries

Reminders set in the editor are written to the CalDAV object as `VALARM`
components with `ACTION:DISPLAY` (or `EMAIL` for preserved email reminders), a
relative negative `TRIGGER`, and the entry title as `DESCRIPTION`. Events and
tasks trigger relative to `DTSTART`; tasks with a `DUE` but no `DTSTART` use
`TRIGGER;RELATED=END` so the reminder follows the due time. Saving replaces
only alarms that the editor represents; audio
and procedure alarms, and alarms whose trigger cannot be expressed as a
positive offset before the anchor, are carried through unchanged. Display and
email alarms with `RELATED=END` on a task that has a `DTSTART` (as written by
earlier ZKoyomi versions) are read as the equivalent start-relative offset when
their trigger is not after the start, are otherwise omitted, and are replaced
whenever the reminder is saved. Existing
relative alarms keep their offsets when an entry moves. Series edits write
the alarm on the master and its exceptions; editing a single occurrence writes
it only on the detached copy. Other CalDAV clients see the same alarm, but how
they display all-day alarms varies; ZKoyomi always notifies at the device's
All-day reminder time.

## Task calendar sync

The **Settings -> Sync** section can mirror an enabled task-capable CalDAV
collection, including a read-only one, into one writable Google calendar. A
CalDAV calendar can be used in only one sync connection. ZKoyomi identifies the
collection by its normalized URL; if the same collection is published under
multiple URL aliases, it cannot automatically detect that they refer to the
same calendar. Use one canonical collection URL and do not pair aliases of that
URL separately.

Mirroring is one-way and never writes to CalDAV. The sync worker requires a
complete CalDAV task snapshot before updating Google; provider errors or an
unavailable collection pause that run and are shown in the connection health
without treating the collection as empty. Undated and unsupported tasks are
reported on the connection card. Representable task `VALARM`s (see above) are
mirrored as Google reminders. See the [user guide](./user-guide.md#settings)
for status emojis, recurrence, reminders, overwrite, and removal behavior.
for matching, status emojis, deletion propagation, and removal behavior.
