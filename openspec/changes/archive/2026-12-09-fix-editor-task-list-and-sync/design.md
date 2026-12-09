# Design

## Context

See proposal.md for motivation. Relevant current state:

- `EntryPanel.svelte` renders the title in a `.title-field` with zero horizontal padding, while every `.field-row` input sits after a 19px icon column, a 10px gap, and 6px of input padding (35px from the panel edge). `AppShell.svelte` owns the editor state: `editorNoDate` is a separate boolean, undated tasks get hidden default times through `setDefaultEditorTimes`, and `changeEditorStart` only overwrites `editorStart`.
- `TaskListView.svelte` rows are a flex `li` with `align-items: center`: the checkbox is centred on the 42px row (21px line box + 10px padding each side + 1px border) rather than on the title glyphs, and when the title or date text wraps the row grows and the checkbox drifts to the middle.
- `CalendarSidebar.svelte` renders both modes from the same `sections` (ungrouped + groups) derived from the shared `CalendarPresentation` (`version: 1`, `ungrouped`, `groups`, `overrides`), filtered by `supports.tasks` in Tasks mode, including group headers, group eyes and menus, and Add group.
- `CalendarToolbar.svelte` sizes the view dropdown with a hidden sizer span in an `inline-grid` wrapper and overlays an `appearance: none` select with `position: absolute; inset: 0`. The shared rule `button:focus-visible, .view-select:focus-visible { position: relative; ... }` wins over `.view-select { position: absolute }` by specificity, so the focused select drops out of the overlay into the grid flow below the sizer (first Windows screenshot), and on Windows Chromium the select's rendered text is wider than the sizer measured, so the label clips (second screenshot).
- `planTaskMirror` in `src/lib/server/task-sync/mirror.ts` calls `caldavTaskSchedule(master)` before it checks `fields.status === 'CANCELLED'`, and `recurringEvents` computes each occurrence's schedule before checking the occurrence's status. `componentForItem` in `src/lib/server/ical/parse.ts` hides CANCELLED components from every view, and deleting a series from its first occurrence (`src/lib/server/ical/recurrence.ts`) marks the master CANCELLED instead of removing the resource. A cancelled task with `DUE <= DTSTART` therefore shows up as "Unsupported item or schedule: Schedule end must follow start" for a task the user cannot see anywhere. `SyncIssueDetail` only carries `taskId`, `title`, and `reason`.

## Goals / Non-Goals

**Goals:**

- Fix each defect with the smallest behavioural change and make the fixes verifiable in the browser tests.
- Keep the task sidebar's order durable and shared without coupling it to calendar groups.
- Make a sync issue self-locating without exposing anything beyond what the CalDAV resource already contains.

**Non-Goals:**

- No change to how the calendar sidebar's groups are stored or edited in Calendar mode.
- No change to the mirrored event format or to which tasks are mirrored, apart from skipping cancelled ones earlier.
- No attempt to mirror timed tasks whose due is not after their start; they remain unsupported but are now identifiable.

## Decisions

### Title indent

Give `.title-field` the same left inset as the field text (`padding-left: 35px`, derived from the icon column width, gap, and input padding, expressed with CSS custom properties shared with `.field-row` so the two cannot drift). Alternative: move the title into a `.field-row` with an empty icon slot — rejected because the title keeps its larger font and divider and should not pick up the row's 30px min-height.

### Undated tasks without a checkbox

Replace `editorNoDate` with a derived condition: a task is undated when `editorStart === ''`. `onStartChange('')` on a task clears `editorEnd`, empties reminders, and leaves the preview `null`; entering a start on an empty schedule sets the end to the default duration. For events an empty start falls through to the existing "Enter a valid start and end date/time." validation. Opening an undated task leaves both fields empty instead of filling hidden defaults; `setDefaultEditorTimes` is removed. The Ends input is disabled while Starts is empty so the user cannot create an end-only task. The native date inputs' clear affordances differ per browser (Chromium Windows/Linux and Firefox show a clear button; Safari and Chromium macOS clear by deleting segments), so the browser test clears via `fill('')`.

### Duration-preserving start edits

`changeEditorStart(value)` computes the previous duration from the previous `editorStart`/`editorEnd` (minutes for timed, days for all-day) before assigning, and sets `editorEnd = newStart + duration` when both previous values parse and the new value parses; otherwise it falls back to the default duration when the previous schedule was empty, or leaves the end alone when the new start is not yet a complete value (datetime-local emits '' while partially edited). `changeEditorEnd` is unchanged. Alternative: preserve the end and only clamp when it falls before the start — rejected because the user asked for the offset to be preserved, matching drag-to-move behaviour on the grid.

### Checkbox on the title line

Switch `.task-row` to `align-items: flex-start`, place the checkbox and dot on the first line with `margin-top` computed from the row padding and the title line height (`calc(10px + (1lh - var(--task-check-size)) / 2)` on the checkbox; the `.task-open` button keeps `align-items: flex-start` so `.task-meta` and its dot also stay on the first line). Set an explicit `line-height` on `.task-open` so `1lh` is deterministic across engines. Add a 1px optical correction upward: Varela Round's glyphs sit above the line-box centre, which is what the user's screenshot shows at desktop width. Alternative: `align-items: baseline` — rejected because an `appearance: none` input has no text baseline and engines synthesise it differently.

### Separate flat task sidebar

Add an optional `taskOrder: string[]` to `CalendarPresentation` (still `version: 1`; `validatePresentation` accepts a missing field as `[]`, so existing `calendar-presentation.json` files load unchanged) and a `move-task-calendar { id, beforeId }` mutation handled by `mutatePresentation`, validated by `parsePresentationMutation`, and reconciled by `reconcilePresentation` (drop IDs that no longer exist). The displayed Tasks list is `taskOrder` filtered to enabled task-capable calendars, followed by the remaining task-capable calendars in the calendar sidebar's flat order. Rendering: `CalendarSidebar.svelte` renders a single headingless section in Tasks mode with the existing calendar-row markup, drag copy, insertion line, keyboard move, and announcements, but with group targets, group headers, group eyes/menus, collapse state, and Add group omitted; drops in Tasks mode issue `move-task-calendar` instead of `move-calendar`. Alternative: derive the task order from the flattened calendar organisation and translate Tasks drops into `move-calendar` — rejected because a drop beside a calendar in another group would silently change group membership, and the user asked for the two sidebars to stay separate. Alternative: a new `TaskSidebar.svelte` — acceptable if the shared component's branching becomes unreadable; the decision is left to implementation, with the drag machinery reused either way.

### View dropdown

Stop overlaying the select. Put the sizer and the select in the same grid cell (`grid-area: 1 / 1`) so the column's width is the larger of the select's own intrinsic width and the sizer; make the sizer stack all three labels so the width is constant and equals the longest option, and keep the chevron absolutely positioned with `pointer-events: none`. Because the select is no longer `position: absolute`, the shared `:focus-visible { position: relative }` rule can no longer pull it out of place. Keep `appearance: none` with explicit zero inline padding plus the same `padding: 0 26px 0 9px` as the sizer. Verification on Windows is by the user, since the dev containers only run Linux browsers; the Linux Chromium, Firefox, and WebKit measurement is automated.

### Location field and maps link

Turn the Location input into an auto-growing textarea using the existing `autoGrow` action from the description field, so long addresses wrap. Add a map-pin icon link at the row's right end (`target="_blank" rel="noopener noreferrer"`) pointing at `https://www.google.com/maps/search/?api=1&query=<encodeURIComponent(location)>`, shown only when the trimmed location is non-empty; for read-only entries render the text itself as that link in place of the disabled field. Alternative: open maps when the field text is clicked — rejected because clicking an editable field must place the caret.

### Invitation responses

Google marks the signed-in account's attendee entry with `self: true`, and an attendee may update their own `responseStatus` through `events.patch` even on events they cannot otherwise edit, provided the attendee list is sent back with only that entry changed. Expose `self?: boolean` on `Participant`, add `responseStatus?: 'accepted' | 'declined' | 'tentative'` to `ItemPatch`, and handle it in `patchGoogleItem` as a standalone operation before the read-only check: resolve the occurrence or master as the existing scope logic does, verify versions, copy `current.attendees` replacing the self entry's `responseStatus`, and `events.patch` with `sendUpdates: 'all'` so the organizer receives the RSVP as Google's own UI does. A response patch combined with other fields, a patch for an event without a self attendee, or a response for a CalDAV item is rejected with 400. The editor shows a Going? row (three `aria-pressed` buttons) as the last group above the Save footer when `selectedItem.participants` contains a self entry; choosing one reuses the recurrence scope dialog for recurring items and `updateItem` for the request, so stores refresh as for any patch. No participant-notification confirmation is requested: responding is itself the notification.

### Sync: skip cancelled first, then describe

In `planTaskMirror`, read `caldavTaskFields(master).status` before computing the schedule and `continue` on CANCELLED (the UID stays in `taskUids` so orphans are still deleted); in `recurringEvents`, compute the occurrence's fields first and skip CANCELLED occurrences before calling `caldavTaskSchedule`. Extend `SyncIssueDetail` with optional `url`, `status`, `start`, `due`, `duration`, and `occurrence`, all strings (`start`/`due`/`duration` are the raw iCalendar values via `toString()` or `'none'`), populated at every `unsupportedTask`/`undated` push; `validateIssueDetails` accepts the new fields when present and absent (older stored state). The task calendar is not repeated per detail because the card and the log line are already per connection. `logIssueChanges` passes them as `key=value` details through the structured logger, and `TaskSyncSettings.svelte` lists them under the reason as a small definition list. Alternative: also accept `DUE == DTSTART` timed tasks by mirroring a zero-length-as-30-minute event — deferred; it changes the mirroring contract and is not needed once cancelled tasks are skipped and the remaining cases are identifiable.

## Risks / Trade-offs

- [Removing `editorNoDate` touches many editor paths (reminders default, recurrence disabling, save)] → keep a single derived `editorUndated` helper and run the full tasks and reminders browser specs, which exercise the former "No date" flows.
- [`1lh` is unsupported in older engines] → fall back to a fixed `21px` line height via `@supports not (margin-top: 1lh)`.
- [A saved `taskOrder` can reference calendars that no longer exist or become ungrouped/regrouped] → reconcile on load and tolerate unknown IDs; order is additive, never authoritative for membership.
- [Constant dropdown width changes the toolbar layout slightly] → the longest label is "3 days", two characters wider than "Week"; the existing toolbar height assertion and narrow-screen reflow scenario still hold.
- [Google may refuse a response on events where the account is not an attendee or the calendar is a secondary one without RSVP rights] → the provider surfaces Google's error unchanged and the editor keeps the previous response; the row is only offered when a self attendee exists.
- [The reported prod issue might not be a cancelled task] → the enriched details (status, raw schedule, occurrence, URL) make the next report self-locating even if the cause differs.

## Migration Plan

No data migration. `calendar-presentation.json` gains `taskOrder` on the first task-sidebar reorder; files without it load as before. Stored sync issues without the new fields keep displaying until the next run replaces them. Rollback is a code revert: the current `validatePresentation` ignores unknown keys and rebuilds the object from known fields, so an older build loads a file containing `taskOrder` and simply drops it on its next write.
