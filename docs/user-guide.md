# Entry editor and settings

[Back to README](../README.md)

On iPhone or iPad, use Safari's **Share > Add to Home Screen** to save ZKoyomi
as a web app. Keep **Open as Web App** on if offered. If an existing shortcut
opens in Safari or still shows the old icon, remove it and add it again.

On iOS and iPadOS 16.4 or later, open ZKoyomi from its Home Screen icon and
choose **Settings > General > Enable Home Screen badge**. Allow notifications
when prompted; the badge itself never sends a notification. The icon shows
the overdue task count and clears at zero. The count refreshes while ZKoyomi
is open, not while the app is closed. Reminder notifications are separate and
arrive even when the app is closed once **Settings > Reminders > Enable
reminder notifications** is turned on; see [Reminders and notifications](#reminders-and-notifications).

## Phones and narrow screens

On screens up to 760px wide ZKoyomi uses a phone layout. The calendar shows
one day at a time, fitted to the screen width, so nothing scrolls sideways;
the view dropdown and the W shortcut are unavailable, and the saved default
view is used again as soon as the window is wider. The toolbar keeps the
sidebar toggle, previous/Today/next, search, and Settings on one row with
larger touch targets. The date remains in the grid's day heading and is
available as a full heading to assistive technology, without repeating it
visually in the toolbar. Task-view titles remain visible.

A floating pill at the bottom switches between **Calendar** and **Tasks**
(with the overdue count), and the round **+** beside it opens an add sheet
with the [quick add](#quick-add) field: from the calendar it adds an event on
the shown date, from a task view it adds a task where that view's own quick
add would. The pill slides away while you scroll down through entries or
tasks and returns when you scroll up, stays out of the way while the editor,
a sheet, or the sidebar drawer is open, and always appears when it has
keyboard focus. Both controls float 32px above the browser's bottom safe area,
and the last hour and the last task can be scrolled clear of them.

Touch scrolling stops exactly at the ends of the grid, the drawer, task lists,
sheets, and menus; the page itself never bounces or zooms: pinching or
double-tapping outside the time grid and focusing a text field (including
quick add, which uses 16px text on touch devices) keep the page at its normal
scale, while two fingers on the time grid still resize its hour rows.
Operating-system text scaling continues to apply. In Safari and when opened
from the iOS Home Screen, the app fills the available viewport and keeps
its controls within the device's safe areas. iOS manages the status bar;
the app still supplies the active theme colour for supported browser chrome.

To open the app on a task view instead of the calendar, choose Inbox, Today,
or Tomorrow as the **Startup screen** in Settings > General; the Calendar pill
still returns to the grid, and reminder links that carry a date open the
calendar on that date regardless.

## Calendar grid

The time axis uses 12-hour labels such as `1 PM` by default. Choose 24-hour
time in General settings to show labels such as `13:00` instead. Midnight
labels at the top and bottom edges are hidden. Scrolling stops at midnight, with
the first clock labels fully visible below the top edge. Horizontal grid lines
mark each hour; the time snap interval is configured separately.

The time-axis header shows short names such as `JST` for the display time zone
and any extra zones. Open **Settings > Time zones** to add or remove zones,
search by name, city, or GMT offset, or collapse secondary columns. Regional
suggestions appear first. Drag secondary zone headers to reorder them, or focus
a header and press Alt+Left or Alt+Right. The primary display time zone stays on
the right and is changed in **Settings > General**.

Click the primary time-zone header or press **Z** (see
[Shortcuts](#shortcuts)) in the calendar to hide or restore secondary
columns. The shortcut is inactive while editing or using
Settings. The zone list, its order, and the collapsed state are remembered in
this browser. Secondary labels are for comparing clock times only; the grid
and its interactions continue to use the display time zone.

Use the sidebar toggle immediately before the date to hide or reopen the
sidebar. On narrow screens it opens a drawer over the calendar; use the same
toggle or Escape to close it. Use the Calendar and Tasks links at the top of
the sidebar to switch between the calendar grid and the task views (on
narrow screens this switch lives in the floating pill instead; see
[Phones and narrow screens](#phones-and-narrow-screens)). In
Calendar mode the sidebar lists enabled calendars with their visibility
controls. Calendars not assigned to a group appear first, without a heading.
Use **Add group** at the bottom to create a named group. Groups can mix calendars
from any connection.

In Calendar mode, the month card above the groups lets you choose a day to
focus in the grid without changing the current view. Its arrows browse months
without moving the grid; select the month and year to open a date picker for
a quick jump. The card follows the configured first weekday and display time
zone. Drag an editable grid event or task onto a day in the card to move its
start to that date while keeping its time, duration, and all-day status. A
multi-day entry starts on the chosen date. Recurring entries still ask which
occurrences to change.

The **Current times** card below the month calendar shows live clocks for the
primary and all configured secondary time zones, even when the grid's secondary
columns are collapsed. The clocks follow the time format in General settings.

Drag anywhere on a calendar row or group header except its eye or **...**
button to reorder it. While you drag, a copy of the row follows the pointer
and a thin line shows where it will land; nothing moves until you release.
Drop on the upper half of a row to go above it or the lower half to go below
it. Calendars can move between groups and the ungrouped area; drop on a
group's header to add a calendar to an empty or collapsed group, or just above
the first group to make it ungrouped. Groups and rows sit flush against each
other with no spacing. With a calendar name or group name focused, press
Alt+Space to start moving, use the arrow keys (or Home/End) to choose an
insertion point (the line shows each step), and press Space or Enter to save;
Escape cancels. On touch devices, briefly hold a row before
dragging; ordinary swipes scroll. Click a group name to collapse or expand its
rows; this does not hide its calendar entries. Collapse is remembered in this
browser.

Hover or focus a calendar row to reveal an eye and **...** button on its right;
on touch devices these controls remain available. Click the eye to show or hide
that calendar on the grid, not its name. Hidden calendars have faded names and
colour dots and a crossed-out eye. Group headers have the same controls: the
group eye hides all enabled members if any is visible, or shows all if every
member is hidden. Showing a group does not restore an earlier mixed selection.
Visibility is remembered per browser, independently of group membership.

The **...** menu opens to the right of its button when space permits.
For calendars, it offers **Rename**, **Change colour**, and text identifying
the owning connection. Rename edits the display name in place; Enter or leaving
the field saves, and Escape cancels. Change colour opens a list of named swatches
matched to the active theme, with the selected choice marked. The 14 choices
are Rosewater, Flamingo, Pink, Purple, Red, Maroon, Orange, Yellow, Green,
Teal, Sky, Sapphire, Blue, and Lavender. Orange and Purple use Catppuccin's
Peach and Mauve accents. The same choice adapts when the theme changes; an
untouched calendar keeps its provider colour. Choose **Use provider colour**
to remove a colour override and follow the provider's colour again, without
clearing a custom name. Read-only calendars can also be customised.

Group menus offer **Rename** and **Delete**. Deleting a group moves all its
calendars to the end of the ungrouped area in their existing order, preserving
their visibility and customisations; it does not delete remote data.
Groups, order, display names, and colour choices are shared across ZKoyomi
browsers on refresh. They do not rename, recolour, or move remote calendars.
Failed or conflicting saves report an error; review the refreshed sidebar
before retrying a conflict.

Choose Day, 3 days, or Week from the Calendar view dropdown. Day and 3 days
start at the focused date; three-day ranges show that date and the next two
local calendar dates. Week ranges continue to follow the configured first
weekday. Previous/next moves a whole week in Week view and a single day in
3 days and Day views, so a three-day range slides one day at a time; Today
keeps the current view. On touchscreens, swipe the time grid left for the
next range or right for the previous one; a mostly vertical drag still
scrolls the grid, and a swipe never navigates more than once. Use the clear 6px strip just inside the right divider of a timed
day column to create an entry even when the rest of the column is occupied.
You can also double-click (or double-tap) or drag in the grid or all-day row,
or press C outside an input or dialog to create an entry. A single click on
empty space does nothing, which avoids accidental drafts. New drafts open as
whichever type, event or task, you last chose for a draft in this browser, in
your default task list when that is a task; if no writable task list exists
they open as events.

### Searching for entries

Use the magnifying glass beside the date navigation, or press **/** outside an
input, to search every enabled calendar by title. Results update as you type
and include entries from any year and from calendars hidden on the grid.
Events show their calendar-colored dot; tasks show a calendar-colored checkbox
that you can check or uncheck right there to complete or reopen the task, with
completed tasks struck through. Tasks with no date come first, followed by the
newest entries. Each recurring series appears once, dated by its next
occurrence (or its last one when the series has ended). Use Up/Down and Enter
or click a result to open it: dated entries move the calendar to their date in
the current view and open the editor, and undated tasks open in the Inbox task
view. Press Escape or click outside to close. If a calendar cannot be searched,
the other results still appear with a notice. The search is unavailable in
task views.

Timed entries show a title and, when the block has room, a time range in the
active display time zone (for example, `9:00am - 1:20pm`). When a block is too
short for that second line, because the entry is brief or the grid is zoomed
out, the start time is appended to the title instead (for example,
`Standup, 9:00am`). Overnight entries include dates on both endpoints. Short or
crowded blocks prioritize the title; the complete title and range remain
available on hover and to assistive technology. All-day entries remain
date-based and do not show clock times.

Timed events and tasks that touch three or more calendar dates in the display
time zone move out of the day columns into the all-day row, so a long trip no
longer blocks out whole days. Their bar shows the start time at its left edge
and the end time at its right edge (each omitted when that end is outside the
visible range) and the full date range on hover. Dragging such a bar along the
all-day row moves it by whole days and dragging its right edge changes the end
date, keeping the clock times in both cases; dropping it into a day column
turns it into a default-length timed entry at that time, as for an all-day
entry. Entries touching only two dates, such as one ending at 2am, keep their
overnight segments in the day columns.

Hold Ctrl (Cmd on macOS) and scroll, or pinch on a trackpad, to zoom the time
grid around the pointer. On touchscreens, pinch with two fingers on the time
grid to resize its hour rows around the midpoint between your fingers; use
one finger to scroll. Zooming out stops once the full day fits the grid's
visible height, and the zoom is raised automatically if the window grows past
that point. The grid, toolbar, and all-day row fill the window without page
scrolling, and a long calendar list scrolls within the sidebar on its own.

Recurring events and tasks show a monochrome, unboxed two-arrow repeat icon on timed blocks, all-day
bars, overflow entries, task rows, and in the editor. On calendar entries it is
right-aligned with equal top and right spacing; on task rows it is vertically
centred with the title at the row's right edge, in line with the calendar dot
of other rows. The indicator remains visible for completed
tasks and read-only entries.

## Tasks

Select Tasks in the sidebar to open the task views. The sidebar then lists
Inbox, Today, and Tomorrow, followed by every enabled calendar that supports tasks
as one flat list with the same names, colours, eyes, and menus as Calendar.
Groups, group eyes and menus, and **Add group** belong to Calendar mode and are
not shown here. The task list has its own order: drag a calendar (or focus its
name, press Space, choose a position with the arrow keys, and press Space
again) to reorder it. That order is shared across browsers but independent of
the calendar sidebar's groups; calendars you have not placed follow the placed
ones in the calendar sidebar's order. Clicking a calendar's name opens its task
list; the eye still controls only grid visibility.
Each view has its own address (for example `/tasks/today`),
so back/forward and bookmarks work. Tasks reopens the last task view you used;
Calendar returns to the grid with its date, view, zoom, scroll position, and
calendar visibility unchanged. The toolbar's date navigation and view dropdown
are hidden in task views. On narrow screens, choosing a view closes the drawer.

- **Inbox** lists open tasks that have no date.
- **Today** starts with a collapsible Overdue section, followed by today's
  open tasks in time order. Timed tasks become overdue at their due time;
  date-only tasks become overdue after their day ends.
- **Tomorrow** lists tomorrow's open tasks in time order.
- **A calendar** lists its open tasks: No date first, then one heading per
  date.

Timed task rows show a start–end range in the display time zone when both times
are available, using the selected 12- or 24-hour format. Ranges that cross
midnight show both dates. Tasks with only a start or due time show that time.

Inbox, Today, and Tomorrow show a count badge for their open tasks; Today's
count description also includes the number of overdue tasks. Sidebar calendar
visibility only affects the grid: every enabled task calendar is included in
task views. Calendars disabled in Sources are excluded throughout the app.
The sidebar's **Tasks** button shows the overdue count in both Calendar and
Tasks, and hides the badge when no tasks are overdue.

Tick a row's checkbox to complete or reopen it, or select the row to open it
in the entry editor. The checkbox is outlined in the task's calendar color and
fills with that color when completed, matching task blocks on the calendar grid
and search results. Completing one occurrence of a recurring task completes
only that occurrence and removes it from the series as an independent completed
task. It loses the repeat indicator, and reopening it keeps it independent.
Future occurrences remain open, and each recurring series appears once per list.
Read-only calendars show their tasks with a disabled checkbox.

Today, Tomorrow, and calendar lists end with a collapsed Completed section.
Today and Tomorrow show completed tasks scheduled for that day. A calendar list shows
tasks completed in the last 30 days and loads older completed tasks as you
scroll to the end of the section; use Retry if loading fails.

### Quick add

Use the field at the top of a task view to quick-add a task: type a title
and press Enter. Press C outside an input or dialog to focus it. Inbox adds
an undated task, Today and Tomorrow add a task due that day, and a writable
calendar list adds an undated task to that calendar. Inbox, Today, and
Tomorrow add to the Default task list chosen in Settings; when it is unset or
unavailable, the first writable task calendar is used. The same field is in
the **+** sheet on phones, where it can also add events to the calendar.

The field understands plain English. Anything it recognises is highlighted in
the text, colour-coded by the field it sets, and listed as a chip under the
field together with the title that will be saved, so you can check the
interpretation before pressing Enter. Tap a chip to remove that part of the
text. Words it does not recognise stay in the title; a bare number such as
`Order 3 chairs` is never treated as a time. When the same kind of clause
appears twice, the right-most one wins.

| You type           | Sets                                                                                                        | Examples                                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `#name`            | Calendar (prefix match on the display name; quote names with spaces)                                        | `#Work`, `#"Work tasks"`                                                                                                                 |
| `!task` / `!event` | Type (task views default to task, the calendar sheet to event)                                              | `Team lunch fri noon !event`                                                                                                             |
| date words         | Date                                                                                                        | `today`, `tomorrow`, `tmr`, `fri`, `next wed`, `this wed`, `next week`, `in 3 days`, `Dec 12`, `12 Dec`, `4/15`, `2026-12-25`, `the 1st` |
| clock time         | Start time; a past time without a date means tomorrow                                                       | `3pm`, `3:30pm`, `15:00`, `at 3`, `noon`, `midnight`                                                                                     |
| time range         | Start and end                                                                                               | `3-4pm`, `3pm to 4:30pm`, `13:00-16:30`                                                                                                  |
| `for …`            | Duration (otherwise the default duration)                                                                   | `for 45 min`, `for 1.5h`, `for 2 hours`                                                                                                  |
| `every …`          | Repeat                                                                                                      | `daily`, `every weekday`, `every mon, wed`, `every 3 days`, `every other week`, `monthly`                                                |
| `remind …`         | Reminder (otherwise the Settings default; the Reminder button shows which applies and can pick No reminder) | `remind 10 min before`, `remind 1 day before`, `remind at 8am` (timed entries only)                                                      |

A bare weekday means its next occurrence; today counts only when the time you
give is still ahead. Dates and times use the display time zone. A task with
a time gets a start and the default duration; a task with only a date is due
that day; an event without a date goes on the shown date as all-day. Date-only
entries keep the app's all-day reminder time, so `remind at` is left in the
title for them.

Below the field, small buttons set **Date**, **Time**, **Calendar**, **Type**,
**Repeat**, and **Reminder** directly through pickers, using the same repeat
and reminder menus as the editor. A value chosen with a button wins over
typed text for that field: the chip shows the chosen value and the typed
words stay highlighted but struck through. Removing the chip restores the
typed value; removing it again deletes the words. Each button's tooltip
names the words it stands for, and the **?** button shows a legend of all
symbols. Typing `#` or `!` offers suggestions — your writable calendars or
task/event — under the field; use the arrow keys and Enter or Tab to insert
one, or Escape to dismiss them.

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

Tasks can be undated. Clear the **Starts** field (with its clear button, or by
deleting its value) to remove a task's start and due times; **Ends** empties,
reminders and repeat become unavailable, and after saving the task moves to
the Inbox and to its calendar's No date section. Enter a start to give the
task a date again; Ends is filled in after it. Events always need a start, and
a repeating task cannot be made undated.

Google events expose time-zone, common recurrence, reminder, and participant
controls where supported. Their time fields use the editor's selected zone;
CalDAV time fields use the calendar display zone. Editing text preserves the
scheduled instants. Time-zone changes preserve the represented instant;
all-day entries remain date-based. The Repeat menu offers every day, weekdays,
every week, every two weeks, monthly by date or weekday position, and every year.
Its weekday/date descriptions follow the entry's start date. **Custom...** opens
a centered popup: choose an interval and unit, weekly days, and **Never**, **On**
an inclusive end date, or **After** a number of occurrences. **Done** updates
the editor draft; **Save** persists it. Closing the popup or pressing Escape
discards only the popup's unsaved changes. Supported imported patterns can be
edited here; patterns the controls cannot represent stay preserved and show an
explanation rather than being simplified. Both writable CalDAV events/tasks and
Google events support these repeat choices. A recurring task needs an explicit
start schedule; undated tasks cannot repeat. CalDAV VEVENT/VTODO fields and
alarms the editor does not manage are preserved, while unsupported controls
are omitted or identified as provider limitations.

Use the sun icon at the right of the **Starts** row to switch an entry between
timed and all-day; it highlights when all-day is on. For an all-day entry,
**Ends** is the last day it covers, so the same date in Starts and Ends is a
one-day entry. Switching a timed entry to all-day keeps the dates it touched;
an end exactly at midnight does not count that day. Changing **Starts** moves
**Ends** by the same amount so the entry keeps its length; change **Ends** to
set a new length. A recurring entry shows its pattern in the Repeat row itself.

The **Reminder** row, shown first in the details group above Location, is
available for writable CalDAV events and tasks and Google events. It opens a menu with **No reminder**, **At time of event** or **At time of
task**, **5**, **10**, and **30 minutes before**, **1 hour before**, **1 day
before**, and **Custom...**, which
opens a centered popup with a whole-number amount and a unit of minutes,
hours, days, or months before. Months count back by calendar from the entry's
date, so one month before March 31 is February 28. The row summarizes the
lead time in the largest exact unit; after an entry moves, a month-based lead
time that no longer matches a calendar month is shown in days. Reminders
count back from the entry's start (a task with only a due time counts back
from that due time), follow the entry when
it moves, and are stored on the provider entry, so other calendar clients see
the same alarm. Google reminders cannot be more than 4 weeks before; CalDAV
reminders can be up to 12 months before. Undated tasks have no reminder. The
editor manages one popup reminder; extra provider reminders, such as email
reminders, are preserved and counted in the row. Task reminders saved by
earlier ZKoyomi versions counted back from the due time; they keep notifying
at the same moment when that moment is not after the task's start, and are
rewritten relative to the start the next time the reminder is saved.

For all-day entries the menu offers only days and months in **Custom...**, and
every reminder arrives at the **All-day reminder time** from General settings
(8:00 AM unless changed): reminders shorter than one day arrive at that time
on the entry's date, and longer reminders arrive at that time the matching
number of days earlier. The row and menu show when the notification will
arrive.

Moving, resizing, or saving changed fields on a recurring entry opens a scope
dialog: choose **This occurrence**, **All occurrences**, or **Cancel**.
**This occurrence** removes the selected entry from its series and saves it as
an independent event or task. It no longer shows the repeat indicator or prompts
for series actions. Later edits to either it or the original series do not
affect the other. Other occurrences and completion history stay intact.
Dragging an all-day entry into the timed grid and choosing **All occurrences**
converts the series to timed entries at the dropped local time. The selected
occurrence's relative date position, repeat pattern, exclusions, and linked
exceptions are preserved.
Ctrl/Cmd does not skip this choice. Changing the repeat rule or destination
calendar applies to the series, so the dialog explains why only All occurrences
is available, except when completing a recurring task. Completion saves an
independent task without a scope prompt. If you also edit other fields, those
edits apply only to the completed task, including its destination calendar.
Repeat is disabled because the completed task will not repeat. Reopening it
does not rejoin the original series.

Deleting a repeating event or task additionally offers **This and future
occurrences**. This stops the series at the selected occurrence's original
recurrence position, even if it was moved, and preserves earlier occurrences
and completed-task history. **All occurrences** removes the series and its
linked history. Independent completed tasks survive deletion of the original
series. Cancel makes no provider change.

Replacing or removing a repeat can invalidate exceptions or completed-task
history. The app lists the affected data and requires explicit confirmation
before removing it. Declining keeps your unsaved editor values. If the provider
reports a concurrent change, reload the entry and confirm the revised impact
before retrying. If a saved series cannot refresh, use **Retry refresh**.

Participant changes are kept separate from ordinary event edits. Google sends
no participant notification unless the editor explicitly confirms the change;
the confirmation explains that invitations or updates may be sent. CalDAV
participant scheduling is not controlled by this app. Declining confirmation
keeps the draft and issues no notification-triggering provider operation.

When a Google event lists your own account among its participants, the editor
shows a **Going?** row with **Yes**, **No**, and **Maybe**. Choosing one records
your response on Google right away, even for invitations you cannot otherwise
edit, and Google notifies the organizer as its own calendar does. For a
recurring invitation you are asked whether the response applies to this
occurrence or to all occurrences.

The **Location** field grows to show its whole text. When it is not empty, the
map-pin link at its right opens the location as a Google Maps search in a new
tab; on read-only entries the location text itself is that link.

## Settings

Open Settings using the cog at the far right of the calendar toolbar. The
toolbar groups previous, Today, and next navigation, then the search button,
beside the Calendar view dropdown, with Settings last. The controls remain
available on narrow screens, where the view dropdown is omitted because only
the Day view is shown.
The popup has General, Time zones, Reminders, Shortcuts, Sources, and Sync
sections; it grows with the window (up to 880×720px) so longer sections fit.
Escape closes it and calendar shortcuts are suspended while it is open.

General preferences apply immediately and persist only in the current
browser. Defaults are Monday week start, System theme, Automatic browser time
zone, 12-hour time, Week view, and 15-minute snapping. Choose any weekday, System/Light/Dark
or Catppuccin Latte/Frappé/Macchiato/Mocha, an IANA display time zone,
12-hour or 24-hour clock, Day/3 days/Week as the view shown when the app opens
(changing it also switches the current view), Calendar/Inbox/Today/Tomorrow as
the Startup screen the app opens on (Calendar by default; it applies the next
time the app is opened at `/` without a date or settings link), or
5/10/15/30/60-minute snapping.
The chosen clock format applies to calendar axis labels, timed entry ranges,
and task-list times. Native date/time editor controls continue to follow the
browser and operating system. System follows the
operating system; the other themes override it for all surfaces and highlights,
including overdue tasks and the calendar's current-time indicator. Catppuccin theme colours are
from the MIT-licensed Catppuccin palette (https://github.com/catppuccin/catppuccin).
When a writable event calendar exists, Default event calendar
chooses where new events and tasks created on the grid are saved; if it is
hidden or no longer writable, the first visible writable calendar is used
instead. When a writable task
calendar exists, Default task list chooses where Inbox, Today, and Tomorrow
quick-add new tasks; each option shows the calendar and its source name.
A zone change changes
display, not stored event instants or all-day dates. Snapping applies to
creation/movement/resizing; the minimum resize length is one interval.
Existing zoom and visibility preferences are retained. Invalid saved
preferences or unavailable browser storage produce a visible warning; valid
in-memory preferences remain usable.

General ends with a **Debugging** group. Ticking **Show raw entry data** adds a
collapsed **Raw data** section to the editor of every saved entry; opening it
fetches and shows exactly what the provider stores — the complete iCalendar
object for CalDAV entries (including the series master and any overrides) or
the event JSON for Google entries — with its content type, URL, and version
tag, plus a Copy button. Nothing is fetched until the section is opened, and
drafts have no Raw data section. Use it to see why an entry renders the way it
does or to attach the stored data to a bug report.

### Shortcuts

Keyboard shortcuts work when no text field, menu, or dialog has focus. The
**Shortcuts** section of Settings lists them all with their current keys:

| Action            | Default | Where                                                               |
| ----------------- | ------- | ------------------------------------------------------------------- |
| Today             | T       | Calendar                                                            |
| Previous range    | ←       | Calendar                                                            |
| Next range        | →       | Calendar                                                            |
| Day view          | D       | Calendar                                                            |
| 3-day view        | 3       | Calendar                                                            |
| Week view         | W       | Calendar                                                            |
| Create entry      | C       | Calendar opens a new entry; task views focus quick add              |
| Quick add         | Q       | Opens the quick add sheet, or focuses a task view's quick add field |
| Search            | /       | Calendar                                                            |
| Toggle time zones | Z       | Calendar                                                            |
| Toggle sidebar    | S       | Everywhere                                                          |

Choose **Change** beside a shortcut and press the new key or key combination
(for example Shift+N or Ctrl+K). A key another shortcut already uses, or a
fixed key such as Escape, is refused with an explanation. Backspace while
changing clears the shortcut so no key triggers it, Escape keeps the current
key, **Reset** returns one shortcut to its default, and **Reset all** restores
every default. Changes apply immediately and are remembered in this browser.
Escape, Delete, Enter, and the arrow keys inside menus have fixed meanings
and are listed below the table for reference. View shortcuts are inactive on
phones, where only the Day view is shown.

## Reminders and notifications

**Settings > Reminders** holds the reminder preferences for this browser.
**Default event reminder** and **Default task reminder** (None by default;
choose At time of event/task or a lead time) pre-fill the Reminder row for new
events and dated tasks drafted on calendars that support reminders, including
quick-added tasks with a date; change or remove the reminder before saving.
Existing entries are not changed. **All-day reminder time** (8:00 AM by
default) is when all-day reminders arrive on this device, shown in the
selected clock format.

**Enable reminder notifications** in the same section registers the current
browser or installed app to receive a notification when a reminder is due,
even while ZKoyomi is closed. Allow notifications when prompted. The control
shows whether notifications are enabled, blocked in the browser, unsupported,
or require adding ZKoyomi to the Home Screen first (iOS and iPadOS 16.4 or
later). Each notification shows the entry title, its time in this device's
display zone, and the calendar name; activating it opens or focuses ZKoyomi on
the entry's date. **Send test notification** pushes a sample reminder to this
device only, so you can confirm delivery. **Disable reminder notifications**
unregisters the device.

Under **Reminder notifications > Choose calendars**, check the calendars whose
push reminders this device should receive. All calendars are checked by default,
including newly added calendars. Uncheck a calendar to mute it on this device
only; its entries stay visible and its saved reminders and other devices are
unchanged. Choices survive reloads and disabling/re-enabling notifications, and
apply while the app is closed. Rechecking resumes future reminders without
replaying reminders already skipped. Test notifications are not muted.
If server synchronization fails, the saved choices remain in this browser and
an error offers **Retry calendar notification settings**.

ZKoyomi has no accounts; opt in only on devices that should be notified.
Reminders are computed from the latest provider data on the server, so
moving, changing, or deleting an entry updates its notification within a few
minutes. Each reminder is delivered at most once per device, and reminders
missed while the server was unavailable are sent only if they are less than
ten minutes old. Email reminders and reminders on completed or cancelled tasks
do not produce notifications. The display time zone and All-day reminder time
set in this browser are sent with the registration whenever they change.

Sources manages multiple named CalDAV and Google Calendar connections shared
by everyone using the app. Select a provider to show its connections and use
the pencil icon next to a name to edit it in place. Click away or press Enter
to save, or press Escape to cancel. To change an existing CalDAV URL
or credentials, remove the connection and add it again; the replacement has a
new identity and does not inherit the old connection's selections. CalDAV
supports Basic, Digest, and Bearer authentication. Test connection checks the
draft in the add-connection dialog without saving it. For Basic or Digest,
enter a password if needed; leave it blank if none is required. Stored secrets
are never shown.

Use **Choose calendars** in a connection's box to open its color-coded list.
Each selection is saved immediately; press Escape to close the list. Disabled
calendars remain in that list for re-enabling
but are hidden from calendar and task views and cannot be selected as
destinations. Newly discovered calendars are enabled automatically. This
selection applies to everyone; sidebar visibility choices remain per browser
and apply only to the grid. The trash icon in a connection card's corner
opens a confirmation dialog before removing a connection. Removal only affects local configuration and cached
data, never remote calendars, events, or tasks.

Source mutations use configuration revisions. If another save wins, reload
Sources before retrying the edit. A save can succeed while provider refresh
fails; the UI distinguishes those outcomes and prunes affected stale items.
Reload Sources reloads the configuration list; close/reopen or reload the
calendar to retry a failed provider refresh.

Sync mirrors an enabled CalDAV task calendar into an enabled writable Google
calendar. The CalDAV calendar may be read-only. Each calendar may be used in
only one connection; each connection has its own card, health, issues, and
**Sync now** action. Removing a connection stops mirroring but keeps all tasks
and the mirrored Google events.

Mirroring is one-way. Each scheduled task becomes a Google event whose title
starts with its state: ⬜ NEEDS-ACTION, 🔄 IN-PROCESS, or ✅ COMPLETED. A
cancelled task has no mirrored event; cancelling a task deletes its event and
reopening it creates the event again. The event's description, location,
schedule, and reminders follow the task, and the description ends with a note
that the event is managed by ZKoyomi. Edits made to mirrored events in Google,
including time or reminder changes or deletions, are overwritten on the next
full reconciliation and never update the task. Deleting a task or removing its
schedule deletes its mirrored event. Google events that ZKoyomi did not create
are never changed.

Sync runs in the background while the server is running and can also be
started manually. Every minute the server re-reads the CalDAV calendar and,
when any task changed, reconciles with Google, writing only the events that
differ. When nothing changed it makes no Google requests until the **Reconcile
with Google every** interval in Settings -> Sync has passed (default 15
minutes, 1 to 1440); that periodic full reconciliation is what reverts edits
made in Google, so a longer interval means fewer Google API requests but a
longer wait before such edits are undone. **Sync now** always reconciles
fully.

Mirrored reminders keep the task's lead time before the event start (for a
task with only a due time, the lead time is measured from the 30-minute block
that ends at the due time). Google allows at most 4 weeks and five reminders
per event, so longer lead times are shortened to 4 weeks and extra reminders
are dropped; a task without reminders produces an event without reminders,
regardless of the Google calendar's defaults. Google notifies for all-day
reminders at its own time of day rather than the All-day reminder time. If a
device receives both ZKoyomi reminder notifications and Google notifications
for the mirrored calendar, it is alerted twice; turn off one of them.

Recurring tasks are mirrored as individual events for their next 7 upcoming
occurrences; occurrences already mirrored stay in Google after they pass.
Undated tasks and tasks that cannot be expanded are listed as issues on the
connection card; expand an issue to see each task's title, UID (or resource
URL when it could not be read), the reason it was skipped, and the values that
locate it: its status, its start, due, and duration as written in CalDAV, the
occurrence when only one occurrence of a series is affected, and the resource
URL. Cancelled tasks (for example a series deleted from its first occurrence,
which other clients may keep as a cancelled master) are never mirrored and
never listed. The server log records each unsynced task with the same details
the first time it is seen and when it clears. Both the task and its mirrored
event appear on the calendar grid when both calendars are visible; hide one
calendar to avoid the duplicate display.

See [source configuration](./calendar-sources.md) for persistence, credential
storage, and manual configuration, and [Google Calendar OAuth](./google-calendar.md)
for Google setup.
