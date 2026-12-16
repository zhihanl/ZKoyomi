## Why

Recurring CalDAV tasks hosted on sabre/dav servers (Nextcloud, Baikal) vanish from the calendar grid while still appearing in task views and in their mirrored Google events, because the grid query relies on server-side VTODO time-range matching that those servers only apply to the series master. At the same time the phone experience has gaps: the app always opens on the calendar, focusing quick add magnifies the page on iOS and the page can be pinch-zoomed anywhere, the grid cannot be swiped between dates, and there is no way to inspect what a provider actually stores for an entry when diagnosing problems like this one.

## What Changes

- Load CalDAV tasks for the calendar grid without a server-side time range and expand recurring occurrences locally, so recurring tasks appear on the grid for every CalDAV server; share one cached task download between the grid and task views.
- Add a Startup screen preference in Settings > General so the app can open on the calendar or on the Inbox, Today, or Tomorrow task view.
- Stop iOS from magnifying the page when quick add or another field is focused and block page pinch and double-tap zoom everywhere, keeping two-finger pinch for the time grid only.
- Let touchscreen users swipe the time grid left or right to move to the previous or next range, and step the three-day view by one day instead of three.
- Add a Show raw entry data debugging preference that reveals a Raw data section in the entry editor with the provider's stored iCalendar (CalDAV) or event JSON (Google), served by a new `GET /api/items/:id/source` endpoint.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `calendar-view`: swipe navigation, one-day stepping in three-day view, page zoom locked outside the time grid, Raw data section in the entry editor, and recurring CalDAV tasks guaranteed on the grid.
- `calendar-settings`: Startup screen preference and a Debugging group with Show raw entry data.
- `quick-entry`: focusing the quick-add field never magnifies the page on touch devices.
- `source-management`: CalDAV task queries never depend on server-side VTODO time-range filtering.

## Impact

CalDAV provider range fetching and caches, a new item-source API route and calendar-service function for both providers, general preferences schema and Settings panel, app shell startup routing, touch handling and CSS on the time grid, the viewport meta tag and root styles, the quick-add field styles, the entry panel, unit/integration/browser tests, and the user guide and API docs. No data migrations; saved preferences without the new keys keep today's behaviour.
