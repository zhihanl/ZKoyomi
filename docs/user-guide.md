# Entry editor and settings

[Back to README](../README.md)

## Calendar grid

The time axis uses 12-hour labels such as `1 PM`.

Use the sidebar toggle immediately before the date to hide or reopen the
sidebar. On narrow screens it opens a drawer over the calendar; use the same
toggle or Escape to close it. The Calendar and Tasks buttons are placeholders:
Calendar is the current view, and switching to a task list is not yet available.
Connected calendars and their visibility controls remain in the sidebar.

Choose Day, 3 days, or Week from the Calendar view dropdown. Day and 3 days
start at the focused date; three-day ranges show that date and the next two
local calendar dates. Week ranges continue to follow the configured first
weekday. Previous/next moves by the selected range, while Today keeps the
current view. Use the clear 16px strip at the right edge of a timed day column
to create an entry even when the rest of the column is occupied.
You can also click or drag in the grid or all-day row, or press C outside an
input or dialog to create an entry.

Timed entries show a title and, when the block has room, a time range in the
active display time zone (for example, `9:00am - 1:20pm`).
Overnight or multi-day entries include dates on both endpoints. Short or
crowded blocks prioritize the title; the complete title and range remain
available on hover and to assistive technology. All-day entries remain
date-based and do not show clock times.

## Entry editor

Creating or opening an entry shows a floating editor near its calendar block
when space allows, with a viewport-centered fallback when no visible block is
available. The calendar stays visible, and the unsaved block reflects valid
title and schedule edits; invalid or incomplete date/time values keep the last
valid preview and show validation feedback. Click outside the editor or press
Escape to close it.

The editor supports title, calendar, event/task type for new entries, all-day
status, start/end, location, and description where the selected provider
supports them, plus task completion. Google events also support availability
and visibility controls; these are event-only and are unavailable for CalDAV
calendars. Blank location and description fields clear those values; omitted
API patch fields preserve existing values. Existing entry types cannot be
changed.

Google events expose time-zone, common recurrence, reminder, and participant
controls where supported. Their time fields use the editor's selected zone;
CalDAV time fields use the calendar display zone. Editing text preserves the
scheduled instants. Time-zone changes preserve the represented instant;
all-day entries remain date-based. Supported recurrence choices cover daily,
weekly, monthly, and yearly rules; complex provider rules remain read-only and
are preserved unless explicitly replaced. CalDAV VEVENT/VTODO fields and
VALARM data are preserved, while unsupported controls are omitted or identified
as provider limitations.

Participant changes are kept separate from ordinary event edits. Google sends
no participant notification unless the editor explicitly confirms the change;
the confirmation explains that invitations or updates may be sent. CalDAV
participant scheduling is not controlled by this app. Declining confirmation
keeps the draft and issues no notification-triggering provider operation.

## Settings

Open Settings using the cog at the far right of the calendar toolbar. The
toolbar groups previous, Today, and next navigation beside the Calendar view
dropdown, with Settings last. The controls remain available on narrow screens.
The popup has General and Sources sections; Escape closes it and calendar
shortcuts are suspended while it is open.

General preferences apply immediately and persist only in the current
browser. Defaults are Monday week start, System theme, Automatic browser time
zone, and 15-minute snapping. Choose any weekday, System/Light/Dark, an IANA
display time zone, or 5/10/15/30/60-minute snapping. A zone change changes
display, not stored event instants or all-day dates. Snapping applies to
creation/movement/resizing; the minimum resize length is one interval.
Existing zoom and visibility preferences are retained. Invalid saved
preferences or unavailable browser storage produce a visible warning; valid
in-memory preferences remain usable.

Sources manages multiple named CalDAV and Google Calendar connections shared
by everyone using the app. CalDAV supports Basic, Digest, and Bearer
authentication. Edit credentials using explicit Keep/Replace/Clear actions;
stored secrets are never shown. Test connection checks the draft without
saving it. Save applies configuration without a restart. Removal requires
confirmation and only removes local configuration and cached data, never
remote calendars, events, or tasks.

Source mutations use configuration revisions. If another save wins, reload
Sources before retrying the edit. A save can succeed while provider refresh
fails; the UI distinguishes those outcomes and prunes affected stale items.
Reload Sources reloads the configuration list; close/reopen or reload the
calendar to retry a failed provider refresh.

See [source configuration](./calendar-sources.md) for persistence, credential
storage, and manual configuration, and [Google Calendar OAuth](./google-calendar.md)
for Google setup.
