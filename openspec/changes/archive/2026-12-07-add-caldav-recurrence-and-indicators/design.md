# Design

## Context

See [proposal.md](./proposal.md) for motivation. `TaskListView.svelte` already displays a repeat symbol, but grid blocks and the shared editor do not consistently identify recurrence. The editor gates repeat controls on provider capabilities; CalDAV advertises recurrence as read-only and rejects recurrence patches.

The existing item model separates occurrence identity (`recurrence`) from a representable rule (`recurrenceRule`). CalDAV parses RRULEs and expands events/tasks using `ical.js`; its time guard accepts both dates and date-times, so the earlier exploration's suspected date-only guard limitation is not established. The write layer already handles occurrence overrides and exclusions, but creation omits recurrence and patching cannot change rules. Editor creation also needs to forward the selected recurrence. Editor saves currently target the series and send scheduling/status fields even when unchanged.

## Goals / Non-Goals

**Goals:** Reuse the provider-backed occurrence model, write recurrence losslessly when unchanged, and make explicit replacements safe and visible across all three surfaces.

**Non-Goals:** No new recurrence engine, arbitrary rule editor, new interval or end-condition controls, "this and following" editing or series splitting, completion-relative scheduling, or changes to unrelated CalDAV capabilities. Retain the existing common repeat choices; replace modifier-based scope commits with explicit prompts.

## Decisions

### Use one recurrence identity and visual treatment

Use occurrence metadata to identify recurring entries, including exceptions without their own RRULE, and a nonempty recurrence set for series/drafts. Preserve series rule context when reading an override; do not report it as non-repeating simply because the override lacks an RRULE.

Reuse the existing task-row repeat symbol and accessible wording in timed blocks, all-day bars, overflow entries, and editor summaries. Integrate its wording into grid accessible names because explicit labels can hide child labels. Keep the symbol non-interactive, non-shrinking, and outside title truncation; preserve completion and resize hit targets. Prefer existing Svelte snippets/styles; extract a small shared component only if needed across components rather than introducing an icon package or subsystem.

The editor shows the common frequency, retained interval when present, or a custom-pattern summary. Read-only entries retain a summary even without an editable selector. A draft's editor and existing single draft preview reflect the selected repeat; do not generate multiple unsaved preview occurrences.

### Extend the existing CalDAV create and patch pipeline

Use `ical.js` for typed RRULE construction and parsing, reusing the existing recurrence request fields and frequency/interval model. Implement recurrence serialization in the shared iCalendar writer for both VEVENT and VTODO; avoid interpolating unvalidated raw rule strings into calendar text. Retain compatibility with the existing `recurrence` alias and prefer `recurrenceRule` when both are supplied, consistent with the existing Google provider.

Omission preserves recurrence. Null or frequency `none` explicitly removes the recurrence set. Structured rules support interval, weekly BYDAY, monthly BYDAY/BYSETPOS, COUNT, and inclusive local-date UNTIL. Use the same typed serializer for CalDAV and Google creation/replacement, converting timed endings to UTC at the end of the local day. Raw custom strings remain preservation-only. Reject malformed fields, simultaneous count/end date, occurrence-scoped rule changes, and unscheduled recurring tasks before a remote write.

### Date-based repeat menu and custom popup

Replace the native select with an accessible, top-layer radio menu showing the selected checkmark and muted date-specific descriptions. Offer no repeat, daily, weekdays, weekly, fortnightly, monthly date, monthly weekday position, yearly, and Custom. Derive descriptions from the editor start date. Use the existing theme colors, and keep the menu within the viewport.

Custom opens a compact centered modal with interval/unit, weekly day toggles, monthly date/weekday choice, and Never/On/After endings. Done validates and changes only the editor draft; closing or Escape discards popup edits and returns focus to Repeat without closing the editor. Preserve imported patterns the controls cannot represent with an explicit explanation. An unchanged representable imported pattern returns the original rule rather than rewriting it. Completion detachment still disables Repeat.
The menu uses a 280px maximum width, 30px rows and uniform 6px outer padding. The popup uses a 320px maximum width and uniform 12px padding, with the editor's 13px body, 12px controls, 6px control padding and compact buttons. Both retain the editor's raised surface and theme colors, and fit narrow viewports without horizontal scrolling. Done validates and changes only the editor draft; closing or Escape discards popup edits and returns focus to Repeat without closing the editor. Preserve imported patterns the controls cannot represent with an explicit explanation. An unchanged representable imported pattern returns the original rule rather than rewriting it. Completion detachment still disables Repeat.

Enable CalDAV's recurrence capability only alongside complete create/patch behavior. Forward recurrence on editor creation, and send changed fields rather than blindly resending synthetic schedule/status values on unrelated saves. Reuse existing validation and writer helpers rather than adding a parallel provider implementation.

### Compact Settings controls

Settings follows the same compact editor treatment: a centered 480px maximum-width dialog with 12px header, navigation and content padding, a raised surface, 10px corners, 13px body text and a 28px close icon. General and Sources use 12px labels/controls, 6px input padding and compact buttons. Mobile navigation remains horizontal, and long connection forms scroll within the viewport without horizontal overflow. Preference persistence, source operations and modal focus behavior remain unchanged.

The app uses locally bundled Varela Round with system sans-serif fallbacks and `font-display: swap`. Settings, repeat controls and the editor inherit the same font without runtime requests to a third-party font service. The SIL Open Font License ships in the public assets.

### Separate series rule changes from occurrence changes

After a recurring move/resize is dropped, or before saving changed fields in the shared editor, open an accessible scope dialog with "This occurrence", "All occurrences", and Cancel. Do not issue a write until the user chooses; Ctrl/Cmd must not bypass the dialog or commit a default scope. Apply this behavior to grid and task-row editor entry points. Cancel restores gesture previews or keeps unsaved editor values and restores focus. Scope prompts do not appear for merely opening an editor, saving unchanged values, non-recurring entries, or task completion checkboxes.

Task completion checkboxes, including the editor completion checkbox, complete only the selected occurrence without a scope prompt and detach it as an independent completed task. Reopening the independent task does not rejoin the series. A save combining completion with other changes sends one occurrence patch; all other changes apply only to the independent completed task, without a repeat rule. The editor disables Repeat and explains this behavior. Otherwise, rule changes require "All occurrences" or Cancel, and other changed fields use the selected scope.

Choosing This occurrence for an edit detaches it completely: create a new standalone UID/provider event ID with the selected displayed schedule, properties, and completion state, then conditionally exclude/delete the original occurrence by its original recurrence position. Remove all recurrence metadata and rules from the copy. Later edits/deletes of either the copy or original series cannot affect the other. Completion-only actions also detach the selected task; status-only reopening of an imported linked override retains its link. Existing imported exceptions are not migrated.

CalDAV writes the copy to a separate resource, preserving timezone components and untouched properties, then conditionally updates the source resource with EXDATE and removal of the selected override. A compatible destination calendar within the same source receives the independent copy while exclusion still updates the original collection. Google inserts a writable-property copy and conditionally deletes the selected instance, leaving the master recurrence unchanged. Require loaded applicable versions, remove the copy on a rejected exclusion when possible, and report uncertain writes or failed cleanup explicitly. These operations are not atomic; invalidate caches after creating the copy and refresh actual state after failures before retrying.

Resolve the master and selected occurrence separately. Unchanged occurrence dates must not re-anchor the master on title or repeat-only saves. Explicit series moves use the selected occurrence's delta, not an absolute replacement of the original master date, and preserve local recurrence semantics. Preserve existing due-only, start-only, start-duration, and date-only task shapes unless the user changes the schedule. A new recurring task requires an explicit start anchor; reject a repeat change on an imported due-only task until a start is supplied rather than silently treating a synthesized grid start as DTSTART.

### Add history-preserving scoped deletion

Use the same accessible dialog for recurring deletion from the editor and keyboard delete actions. Offer "This occurrence", "All occurrences", "This and future occurrences", and Cancel for both CalDAV events/tasks and Google events. Explain that all-occurrence deletion includes history, while this-and-future deletion preserves earlier occurrences and completed-task history. Keep destructive recurrence-replacement confirmation separate from deletion scope selection.

Introduce a typed deletion scope contract through client requests, the items API, calendar service, and providers. Keep omitted scope behavior compatible with existing API clients; the app always supplies a selected scope for a recurring delete. Require the current ETag and propagate provider errors. This-occurrence deletion uses existing exception/exclusion handling; all-occurrence deletion resolves and removes the series, not merely the clicked instance.

For this-and-future deletion, use the selected occurrence's original recurrence identity as the inclusive boundary, not its moved display time or the current date. Truncate generated rules and added dates at that boundary, reconcile exclusions/overrides, and remove open future instances while retaining all earlier instances and completed task records with their original completion timestamps. Preserve compatible custom recurrence, date types, TZID/VTIMEZONE, and unrelated UIDs. Do not delete the whole object when it contains retained history, including when the first generated occurrence is selected. Ensure the history read path can return retained completed overrides after truncation even if no generated open occurrences remain.

CalDAV can persist the bounded recurrence set and retained overrides in one conditional object update. Google must shorten the master recurrence and reconcile future detached exceptions without changing earlier ones; use provider-supported operations with preconditions, surface partial failures explicitly, and refresh before retry rather than claiming atomicity across multiple remote requests. No new future series is created: truncation is deletion, not "this and following" editing.

### Make incompatible exception changes an explicit destructive operation

The user selected confirmation-based removal of affected exception/history data. Compare the existing recurrence set and overrides with the proposed rule. Preserve overrides and exclusions that remain compatible; changes to recurrence alone must not blindly delete all exceptions.

When a change would remove or orphan overrides, exclusions, or completed-task history, show the affected dates/counts and clearly disclose history loss before issuing the destructive save. Carry explicit confirmation in an optional typed API field and require it server-side when necessary. Bind confirmation to the current ETag and proposed edit; a conflict invalidates it. Cancellation retains editor values and makes no destructive request.

Removing recurrence retains the selected occurrence as a single non-recurring master with its displayed schedule and completion state, removes its recurrence set and same-series overrides only after required confirmation, and preserves unrelated UIDs and provider properties. Replacing a rule retains compatible recurrence data and removes only the disclosed incompatible data. Read-only calendars never offer this operation.

This is preferable to silently discarding data or permanently prohibiting legitimate rule changes. No provider-independent history store is introduced; the confirmation must state when remote completion history will be removed.

### Refresh series snapshots, not just the edited item

A recurrence mutation or scoped deletion can add/remove occurrences and change identities. After persistence, refresh the active grid range and task snapshot, remove stale series instances, and invalidate affected loaded completed-history pages without dropping retained history. Apply the same synchronization when mutations originate in task views or the grid.

Keep existing optimistic rollback and ETag handling. Surface refresh failures with retry rather than reporting fully synchronized success or silently swallowing an error. Reload bounded provider ranges rather than materializing infinite series in the browser. Confirm recurrence context on Google instances as well, so indicators do not accidentally clear a Google master rule on an unrelated editor save.

## Risks / Trade-offs

- [Detached exceptions may not carry the master rule] -> Retain series context independently of the override's own properties; cover moved and completed overrides.
- [Rule replacement can remove completion history] -> Show affected data, require explicit server-enforced consent, and invalidate consent on conflicts.
- [Future deletion can remove historical moved exceptions or completed records] -> Use original recurrence identity for the cutoff and explicitly retain completed records; verify history reads after provider refresh.
- [Multi-request Google deletion can partially succeed] -> Report the failure, refresh actual provider state, and make retry reconcile only remaining work.
- [Editor writes can re-anchor a series or complete all occurrences] -> Send only changed values and separate occurrence completion from series rule mutations.
- [DST and date-only recurrence have different semantics] -> Preserve DTSTART date type, TZID/VTIMEZONE, local recurrence anchors, and task timing shape; test DST and all-day round trips.
- [Unchanged complex rules are flattened by simple controls] -> Preserve untouched RRULE/RDATE/EXDATE and overrides; require explicit replacement instead of rewriting summaries.
- [Occurrence expansion is bounded] -> Reuse existing iteration limits and task windows; test exact expected visible occurrences rather than asserting merely that a rule was written.
- [A saved mutation can leave stale views after a failed reload] -> Show refresh failure and retry; do not drop saved provider data or silently present obsolete snapshots.

## Migration Plan

No local data migration or new dependency is planned. Deploy optional API confirmation/deletion-scope support, provider writes, and UI together. Existing remote objects are not rewritten until explicitly edited. Validate against seeded Radicale before enabling the capability. Rollback restores the previous application version; recurring CalDAV data remains readable, but recurrence editing returns to read-only and scope selection returns to the old behavior. Destructively removed remote history cannot be restored by rolling back, which must be disclosed before all-occurrence deletion or destructive recurrence replacement.
