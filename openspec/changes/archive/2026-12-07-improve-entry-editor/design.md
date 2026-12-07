# Design

## Context

See the proposal for motivation. `CalendarView` currently clears the gesture preview on release and passes editor state into a fixed, backdrop-covered `EntryPanel`. Existing item normalization exposes only basic fields; API validation rejects extra properties. Google supports events only; CalDAV calendars advertise VEVENT and VTODO support, and existing CalDAV task timing can be due-only, start-only, duration-based, or date-only.

## Goals / Non-Goals

**Goals:**
- Keep the unsaved draft independent from provider state, while allowing both new and existing entries to use the same anchored editor.
- Add field support end to end without losing provider-specific data or assuming that every provider can send invitations.

**Non-Goals:**
- Convert an existing event into a task or vice versa.
- Implement arbitrary recurrence rules, Google Tasks, or a new provider-independent data store.

## Decisions

### Separate gesture preview from editable draft

Retain gesture previews for move/resize and create a distinct editor draft on gesture commit or grid click. Derive its geometry, title, and color from valid editor fields and the current range rather than retaining stale pointer coordinates. Render it in the same grid layers as other items, with an unsaved style; do not insert it into the item store. A failed save keeps the draft; successful save and all closing paths clear it. Invalid or incomplete date input leaves the last valid preview visible and displays validation feedback. This avoids treating an unsaved draft as a persisted item and supports all-day and timed changes.

### Anchor with a usable fallback

Anchor to the rendered draft or clicked item block, including all-day bars and overflow entries. Measure viewport-relative bounds after rendering; prefer the right side, then left, and clamp vertically. Reposition after relevant scrolling, zooming, layout and viewport changes. When the anchor is unavailable or the viewport cannot accommodate both, use an accessible viewport-constrained fallback with internal scrolling rather than letting controls become unreachable. Toolbar and shortcut creation use that fallback if no visible block is available. Replace the dimming backdrop with outside-dismiss handling; preserve keyboard focus, Escape, read-only state, and focus restoration. An always-fixed side panel is simpler but does not preserve the requested visual connection.

### Reference-oriented visual layout

Use the supplied image as the visual target rather than retaining the current vertically stacked labeled form. At desktop sizes, present a rounded floating card about 600 CSS pixels wide, capped by the available viewport, with a subtle border/shadow and an opaque themed surface. Match the reference's dark charcoal surface and muted icons/text in dark mode, with an equivalent accessible light theme rather than forcing dark mode. Keep the calendar visible and undimmed behind the card.

- Header: selected calendar color swatch and compact calendar/task-list selector at the upper left; event/task selector at the upper right, followed by any functional overflow actions and the close button. Show the fixed kind for existing entries. Do not add a nonfunctional overflow button.
- Title: a prominent borderless title field directly below the header, aligned with the field content rather than the icons, followed by a horizontal divider.
- Schedule: vertically stacked, icon-led start and end rows, then time zone and recurrence. Place the all-day control within this group without obscuring the other values.
- Details: after a divider, show supported location, participants, and description rows with the same left icon gutter and aligned content. After another divider, show supported event availability and visibility side by side where space allows, followed by reminders; show task completion and task-relevant supported fields in corresponding groups instead of event-only fields.
- Actions: keep explicit Save, Delete where applicable, errors, and notification confirmation accessible even though they are not visible in the reference crop. Use a footer or functional overflow menu as appropriate; never hide the only save or close action.
- Draft: use the calendar color for a translucent fill and dashed outline, and show its time range and title or a draft label when space permits, as in the reference. All-day drafts use the same visual language across their selected days.

Use consistent row spacing, dividers, and muted line icons; keep controls keyboard-accessible with programmatic labels, visible focus, and sufficient contrast. Omit unsupported rows or identify unavailable fields as specified instead of drawing inactive imitation controls. On narrow screens reflow paired controls and constrain card height with internal scrolling; prioritize usable controls over exact desktop proportions.

### Provider capabilities and normalized fields

Extend typed read, create, and patch contracts with optional fields and explicit capability/unsupported states. Define presence semantics so an omitted patch preserves data, while an explicit clear removes it; reject unsupported writes instead of silently ignoring them. Pass provider capabilities to the editor and filter writable destination calendars by kind. On type or calendar changes, select a compatible destination or block save with an explanation. Common controls are shown for events and tasks where supported; availability and visibility are event-only, completion task-only. Existing item type is displayed but not convertible.

Implement and test Google event mapping for supported fields, and CalDAV VEVENT/VTODO properties and VALARM where safely representable; do not claim support for scheduling or other provider features merely because iCalendar has a property. Preserve untouched properties, parameters, alarms, attendees, recurrence exceptions, and complex values on patch. A field that cannot be represented losslessly must be marked unsupported or read-only, not flattened and rewritten. Keep existing API clients compatible by making extensions optional and preserving existing time and task timing semantics.

### Recurrence and time zones

Offer none, daily, weekly, monthly, and yearly rules using a restricted, losslessly representable subset. Show complex rules as custom/read-only; leave the underlying rule untouched unless the user explicitly replaces it. Existing occurrence versus series behavior must remain intact, and recurrence-rule changes apply to the series with clear UI. Timed zone changes initially preserve instants and re-express local times; edits thereafter use the selected zone. All-day values remain dates. Preserve task due/start/duration shapes unless the user explicitly changes timing.

### Participant notifications require informed consent

Distinguish participant data editing from scheduling delivery. Before any operation that will send invitations or updates, explain the action and ask for confirmation; decline keeps the draft and issues no notification-triggering request. Where a provider cannot reliably control or report notification behavior, disclose that limitation and do not claim delivery or allow an unconfirmed notification-triggering write. Preserve attendees and response metadata when unrelated fields change. Provider-specific scheduling and Google notification options require integration and mocked tests; CalDAV property storage alone is not proof of scheduling.

## Risks / Trade-offs

- [Complex recurrence, reminders, or provider-specific fields may not map to simple controls] → Preserve raw data and expose a non-destructive unsupported state; test unrelated edits.
- [Provider invitation behavior varies] → Explicit consent and conservative capability gating; document tested behavior and avoid delivery claims without evidence.
- [Floating editor can cover its anchor or be clipped] → Measure, flip, clamp, and use a narrow-screen fallback; exercise scrolling and resizing in browser tests.
- [Provider write or concurrent-update failures] → Keep the editor and draft, report errors, retain ETag/conflict behavior, and avoid success-shaped fallbacks.
- [Task dates may be synthesized for display] → Retain original timing shape so unrelated changes do not materialize synthetic fields.

## Migration Plan

Deploy compatible optional API and model extensions with the editor; no stored-data migration is required. Existing remote objects are read without rewriting them. Roll back by redeploying the prior version; provider data already written remains on the provider, though older versions cannot edit the added fields.
