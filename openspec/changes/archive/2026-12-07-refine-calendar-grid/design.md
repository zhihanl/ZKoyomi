# Design

## Context

See [proposal.md](./proposal.md) for motivation. The sidebar's color dot has explicit width and height but remains shrinkable inside a flex row. Timed blocks currently consume nearly all of each day's width, have 3px corner radii, and render an 11px title without a time range. The underlying creation surface sits behind those blocks.

The timed layout helpers calculate overlap lanes as fractions of a day. Pointer hit testing and snapping already operate on day columns and time coordinates. These changes must not alter provider data or turn display formatting into schedule edits.

## Goals / Non-Goals

**Goals:**

- Make a predictable, unobstructed creation target available in busy day columns.
- Improve visual hierarchy without making the item taller than its scheduled duration.
- Apply presentation consistently to events and tasks, including completed and read-only items.
- Keep existing overlap lane assignments, creation gestures, keyboard access, and move/resize semantics across all three view modes.

**Non-Goals:**

- A new layout algorithm, appearance preferences, or changes to the editor.
- Provider, OAuth, or calendar source configuration fixes.
- Inventing time ranges for all-day or date-only entries.
- Restyling dialog buttons, grid item buttons, zoom controls, or other buttons outside the calendar toolbar and sidebar Create button.

## Decisions

### One view dropdown with a focused-date three-day range

Replace the toolbar's separate Week/Day buttons with a native select labelled `Calendar view`, offering `Day`, `3 days`, and `Week`. Style it with the existing rounded button/control tokens. Native selection provides keyboard and touch support without a custom popup or duplicate view controls. Preserve the current default Week view and existing view-selection shortcuts; changing the mode updates the dropdown value as well as the grid.

The three-day range begins at the focused date in the active display timezone and ends exclusively at local midnight three calendar days later. It is not aligned to the configured week start and is not a centered yesterday/today/tomorrow window. Changing modes preserves the focused date; Week still aligns to the configured first weekday. Previous/next controls and navigation shortcuts advance by 1, 3, or 7 calendar days according to the selected mode. Today retains the mode and focuses today.

Replace binary week/day assumptions in visible dates, range headings, prefetch widths, navigation, and shared view-mode types with a single consistent 1/3/7-day mapping where practical. Derive days using calendar-day arithmetic rather than 72 elapsed hours, so DST transitions do not shift boundaries. Reuse existing multi-column timed/all-day layout for the three-day grid, including its creation gutters, overflow, and editing gestures. No new persisted preference or keyboard shortcut is required.

Alternative: keep the existing buttons and add a third. Rejected because the requested dropdown consolidates the toolbar and is more compact at narrow widths.

### Right-aligned joined date navigation

Match the supplied reference with three adjoining segments inside one rounded rectangular border: a left chevron, a wider central `Today` button without a shortcut badge, and a right chevron. Use shared borders/dividers, equal segment height, centered content, and themed surface/text colors rather than three separated buttons or a forced dark palette. Keep the existing toolbar scale rather than copying the screenshot's pixel dimensions.

Separate the date heading from the navigation group. Keep the brand/date heading on the left and a control cluster on the right, ordered left-to-right as date navigation, view dropdown, then Settings at the far right. Keep the same order in the DOM and keyboard traversal. On narrow screens allow the heading to truncate or the toolbar to reflow without clipping controls or changing their relative order.

Use three real buttons with accessible names `Previous range`, `Today`, and `Next range`, distinct hover/focus states, and rounded outer corners only. Preserve the existing T shortcut and its suppression while editing text or operating form controls, but do not display a shortcut badge. Arrow buttons retain the selected view's 1/3/7-day navigation behavior.

Alternative: absolutely position the navigation at the right edge. Rejected because a flex/reflow layout can accommodate the heading, view dropdown, and mobile controls without overlap.

### One top-right Settings entry point

Move the settings cog out of the sidebar footer and render it as the final toolbar control on desktop and narrow screens, replacing the mobile-only duplicate. Preserve the accessible name `Settings`, disabled state during interactions, dialog opening behavior, and focus restoration to this new trigger. Remove the obsolete footer and unused sidebar settings props/call sites rather than leaving a hidden duplicate.

Alternative: retain the sidebar cog in addition to the toolbar entry point. Rejected because the request relocates Settings and a single trigger avoids duplicate controls and ambiguous focus restoration.

### Shared Today-style calendar controls

Use the reference Today control as the visual baseline for every toolbar button and the sidebar Create button: a themed surface, subtle border, shared small corner radius, consistent text treatment, and matching hover, focus-visible, and disabled states. Give the view dropdown the same surface, border, radius, and control height. Keep the navigation segments joined with only outer corners rounded; standalone Settings and Create have all four corners rounded.

Reuse shared theme tokens and narrowly scoped styling rather than a global button rule, so entry editor/settings dialog actions and button-based grid entries are unaffected. Preserve the Create button's full width and suitable padding, and let icon-only navigation/Settings controls stay compact with usable hit targets. Consistency means a common visual treatment, not forcing every control to the same width.

### Non-shrinking sidebar color markers

Give the existing 9px color dot a fixed flex basis and disable shrinking. Let the calendar-name text shrink and wrap within the available row instead of borrowing the dot's width; keep the checkbox usable and the full name available to assistive technology. Apply the rule to all providers rather than adding a Google-specific workaround.

Alternative: truncate provider names or change their contents. Rejected because the problem is layout pressure, not the name or provider data.

### A rounded rectangular Create button

Replace the sidebar Create button's pill-shaped `999px` radius with the existing `--radius-small` token and the shared Today-style control treatment described above. Preserve its label, full-width layout, usable padding, focus treatment, and creation action.

### A shared right-hand gutter outside overlap lanes

Reserve a 16 CSS pixel strip at the right edge of each timed day column in week, three-day, and day views. Project the existing fractional lane positions and widths into the remaining width, retaining small inter-item spacing. Overlap expansion must stop at that usable area's edge, not fill the gutter. Do not remove the gutter on narrower columns.

Use the existing underlying creation surface for click and drag gestures in the strip. Keep ghosts and the current-time indicator from intercepting pointer input there. Item move/resize targets remain inside item bounds; a gutter gesture must draft a new entry, never move or resize its neighbor. Creation previews use the same usable horizontal region as saved blocks.

Alternative: subtract padding from every overlap lane independently. Rejected because it wastes space between lanes and does not define a consistent, continuous creation target. No change to day/time hit testing or overlap calculation is needed unless tests reveal an actual dependency.

### Rounded blocks without falsifying duration

Increase saved event/task block corner radii to 6px, including all-day bars, with matching preview styling. Retain the calendar-colored accent, completion styling, visible focus, and continuation cues. Do not introduce vertical spacing by shifting start/end positions or enlarging duration geometry. Consecutive blocks retain their true shared boundary but read as separate rounded shapes.

Alternative: insert time-like vertical gaps between entries. Rejected because that would visually misrepresent scheduled start/end boundaries.

### Title-first label with a secondary time range

Use a 13px semibold title for timed and all-day grid items, up from the existing 11px timed title. Timed entries use a stacked content region beside the task checkbox, with an 11px secondary range beneath the title. All-day row sizing must accommodate the larger title while preserving row stacking and overflow controls.

Format both endpoints from the item's actual instants in the active display timezone, using a shared formatter or the existing time utilities where suitable. Show minutes and each endpoint's meridiem, for example `9:00am - 1:20pm`; avoid concatenating provider strings or formatting in the browser's implicit timezone. Update on display-zone changes without provider writes.

For cross-midnight or multi-day items, retain the existing per-day geometry and label each segment using the full item range with date context so the end is unambiguous. All-day/date-only items remain date-based and do not receive invented midnight ranges.

For short or crowded blocks, prioritize a single readable title line, then show the range only when a second line fits; do not grow the block, overflow adjacent items, or cover completion controls. Preserve the full title and range in the accessible name and hover text even when visually clipped. Update exact-name browser locators deliberately, without removing accessible time information to keep old selectors passing.

## Risks / Trade-offs

- [The gutter reduces width in crowded week views] -> Reserve it once per day, keep lane math unchanged, and test multiple simultaneous events/tasks at desktop and narrow widths.
- [Larger text and time labels do not fit short entries] -> Prioritize the title and expose complete details through accessibility/hover text; verify minimum duration and zoom limits without increasing block height.
- [Rounded edges interfere with resize hit areas] -> Keep edge hit testing and focus styling intact and cover top/bottom resize gestures in browser tests.
- [Time labels show incorrect zones or ambiguous overnight ranges] -> Format actual instants in the display timezone, include date context across days, and cover non-UTC and DST cases.
- [Nested task controls become obscured or hard to target] -> Keep their content area separate from the stacked text and exercise completion and keyboard opening.
- [Binary week/day assumptions leave the new view partially functional] -> Cover column counts, navigation, headings, prefetch boundaries, DST, all-day spans, and timed interactions in three-day mode.
- [The right-side control cluster crowds the heading or Settings] -> Test narrow-screen reflow, right-to-left visual order of Settings/view/navigation, individual button focus, and access to all actions.
- [Moving Settings leaves stale trigger references] -> Remove obsolete sidebar wiring and verify dialog opening, interaction gating, and focus restoration from the toolbar.

## Migration Plan

This is a presentation-only change with no source configuration or data migration. Deploy and roll back with the ordinary application image. Existing provider objects must not be rewritten merely because labels or display zones change.
