# Design

## Context

Reminders are a shared `{ method, minutes }` model: minutes count back from an entry's anchor and never go negative. One anchor function serves the push worker, the entry editor, and the API; CalDAV alarms are read by resolving each `VALARM` trigger against that anchor and written as a relative negative trigger. Tasks currently anchor on `DUE` (falling back to `DTSTART`) and are written with `TRIGGER;RELATED=END` whenever a `DUE` exists. Task calendar sync derives a desired Google event from each task's title, description, location, status, and projected schedule, writes those fields with `events.patch`/`insert`, and compares only those fields to decide whether an event needs a write; reminders are never read from tasks or sent to Google, so new mirrored events inherit the Google calendar's default reminders. See proposal.md for motivation and the three spec deltas for behavior.

## Goals / Non-Goals

**Goals:**

- One task anchor, the start, shared by notifications, the editor, CalDAV alarms, and mirrored Google reminders, with the due time used only when a task has no start.
- Mirror task reminders so a Google notification fires at the same instant as ZKoyomi's own notification whenever Google can express it.
- Keep every run of the sync idempotent and keep reminder comparison cheap.

**Non-Goals:**

- Propagating reminders set on mirrored events in Google back to tasks.
- Matching Google's all-day reminder semantics to each device's all-day reminder time; all-day lead times are passed through unchanged.
- Supporting negative or post-anchor offsets in the reminder model.
- Changing event reminder behavior.

## Decisions

### Anchor tasks on the start and fall back to the due time

The shared anchor becomes the task's own `DTSTART`, then `DUE`, then the item's start, for both the server-side alarm reader and the client-side reminder helpers; events are unchanged. The editor anchors on its start field except for a task whose timing is due-only, where it keeps using the due field, so month-based custom offsets and all-day summaries follow the same rule as notifications.

Alternative considered: keep due anchoring and translate offsets only inside the sync (`minutes + duration`). Rejected because the translated value depends on the task's duration, so one lead time in ZKoyomi would appear as a different lead time in Google and drift whenever the task is resized.

### Write start-relative alarms

New and rewritten task alarms use a plain relative `TRIGGER` (relative to `DTSTART`). `RELATED=END` is written only for a task that has a `DUE` and no `DTSTART`, where RFC 5545 requires it. Alarms written by the editor on creation and on patch share this rule. Reading is unchanged in mechanism: the existing resolver already turns any relative or absolute trigger into an instant and expresses it as a non-negative offset before the anchor, or returns "unrepresented" when the instant is after the anchor.

### Treat legacy due-relative alarms as managed on save

Because the resolver already handles `RELATED=END`, a legacy alarm whose instant is not after the start is read as the equivalent start-relative offset and notifies at its original instant; on the next save of the reminder field it is rewritten start-relative. A legacy alarm whose instant falls after the start cannot be represented and is omitted from `reminders`, like any post-anchor alarm today, so it produces no ZKoyomi notification and is left untouched for other clients. To stop such alarms from lingering, the alarm writer additionally removes `DISPLAY` and `EMAIL` alarms whose trigger is end-related on a task that has a `DTSTART` when the reminder field is saved; other unrepresentable alarms (audio, procedure, post-anchor start-relative) are still preserved. The reminder field is only included in a patch when the editor changed it, so untouched tasks are never rewritten.

Alternative considered: carrying a per-reminder anchor through the API and push worker so legacy alarms keep firing until edited. Rejected as disproportionate for a transitional state; the user accepted the simpler rule.

### Mirror reminders as a managed field

The sync's task field extraction gains the task's representable reminders, read from the same component whose other fields are used (the override for an exception occurrence, the master otherwise), matching how views attach reminders to occurrences. The planner records, per desired event, the shift in whole minutes between the task anchor and the projected event start: zero for every schedule except a timed due-only task, where it is the 30-minute projection. Each Google override is `max(0, min(minutes - shift, 40320))` with the method copied, so a Google notification fires at ZKoyomi's instant when possible, at the event start when the task reminder would fall inside the projected block, and 4 weeks ahead when the task reminder is further out. Date-only schedules have a zero shift and pass the lead time through.

Google write bodies gain `reminders: { useDefault: false, overrides }`, with an empty override list for tasks without reminders so events never fall back to calendar defaults. The change detector compares the override multiset (method and minutes, order-insensitive) and treats `useDefault` other than `false` as a mismatch. Colour, attendees, visibility, and availability remain unmanaged.

Alternative considered: setting reminders only on creation. Rejected because reminders edited on the task would never reach Google, which is the problem motivating the change.

### Clamp silently

Lead times beyond Google's limit are clamped without recording a connection issue. Issues are reserved for tasks the sync cannot mirror; a clamped reminder is still delivered, and the limit is documented.

## Risks / Trade-offs

- **Legacy alarms stop notifying in ZKoyomi until saved** → Only alarms whose instant falls after the task start are affected; they remain in CalDAV for other clients and are replaced by the next reminder save. Documented in the user guide and release notes.
- **Every mirrored event is rewritten on the first run after upgrade** → Existing events have `useDefault` unset, so the detector schedules one patch per event. Writes are sequential and resume across runs, the same as the initial mirror.
- **Users lose reminders they set on mirrored events in Google** → Already the documented one-way contract; the description note and confirmation text are updated to name reminders among the overwritten fields.
- **Google all-day reminders use midnight semantics** → An all-day task with an At time of task reminder notifies at midnight in Google and at the device's all-day time in ZKoyomi. Accepted; documented as a Google difference.
- **Double notifications** → A device registered for ZKoyomi reminders that also receives Google notifications for the mirrored calendar is alerted twice. Documented; users can disable one side.

## Migration Plan

No data migration. On upgrade, the server reads existing alarms with the new anchor, the editor shows start-relative reminders, and the first sync run per connection rewrites mirrored events with explicit reminders. Rolling back restores due anchoring for reading and writing; events already given explicit reminders keep them until the user changes them in Google, and the old detector ignores reminders, so no further writes occur.
