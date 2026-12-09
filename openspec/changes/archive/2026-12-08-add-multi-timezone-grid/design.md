# Design

## Context

The calendar grid is rendered in `AppShell.svelte` as three aligned CSS grids (day headings, all-day row, timed grid) with a single 58px time-axis column. The timed grid's hour labels are positioned from local-midnight minutes, while `formatTimedRange` in `src/lib/calendar/time.ts` hard-codes 12-hour output. General preferences are validated and persisted in `src/lib/calendar/preferences.ts`; task list times are separately formatted in `TaskListView.svelte`. See `proposal.md` and the spec deltas for user-facing behavior.

## Goals / Non-Goals

**Goals:**
- Keep the day columns and all timed interactions anchored to the configured display zone while presenting secondary zone labels alongside it.
- Keep time formatting consistent across app-rendered clock labels and preserve existing 12-hour output for users who have not changed the setting.
- Keep both preference sets local to the browser and compatible with existing saved values.

**Non-Goals:**
- Changing the event editor's browser-native date/time controls, whose clock format is controlled by the browser or operating system.
- Changing how provider dates, times, or time zones are stored or synchronized.

## Decisions

1. **Keep the display zone as the grid's coordinate system.** The axis continues to have one row per hour in the display zone. For each visible row, project its corresponding instant on the focused calendar date into each secondary zone. This preserves current event geometry and avoids implying that secondary zones affect entry positions. The alternative—reprojecting each day column independently—cannot be represented by one shared axis and would make the labels inconsistent across a week.

2. **Store secondary axis configuration separately from General preferences.** Persist the ordered zone IDs and collapsed flag under a dedicated localStorage key, while adding the time-format choice to `GeneralPreferences`. This keeps transient grid presentation separate from the existing settings record and avoids broadening its validation contract unnecessarily. The time-format field is optional when reading legacy version-1 preference objects and resolves to 12-hour; newly saved objects include it. Do not bump the preference schema version.

3. **Use one explicit clock formatter for app-rendered times.** Extend the existing time formatting helpers to accept the selected format and route time-axis labels, event/task ranges, and task-list times through shared formatters that specify the time zone and hour cycle explicitly. In 12-hour mode preserve the current compact lowercase-meridiem entry-range style; in 24-hour mode use two-digit hours and minutes without meridiem. Locale-dependent task-list output is replaced with the same explicit format. The alternative—relying on browser locale defaults—would not make the preference predictable across the app.

4. **Build the axis picker from the platform's IANA time-zone support.** Use `Intl.supportedValuesOf('timeZone')` for available zones and `Intl.DateTimeFormat` for offsets and names. Prefer short names in the column headers; when Intl returns only a short offset, abbreviate the long name if available. Derive a representative city from the zone identifier and present a region-suggested subset before the complete list. Avoid introducing a time-zone data dependency.

5. **Extend the existing shared grid rather than creating a parallel time gutter.** Parameterize the first grid track by the number and width of configured zone columns and render the clock labels within the time-axis area. Keep day headings, all-day cells, and timed columns aligned by applying the same track definition to all three grids. Center labels with balanced padding in a compact header row, without reserved icon space. Manage adding, removing, and collapsing zones in Settings > Time zones. Clicking the primary header or pressing Z in the calendar toggles collapse; ignore the shortcut while editing, interacting, or using Settings. Preserve pointer drag and keyboard-operable reorder alternatives for accessibility. The alternative of a separate grid would risk horizontal alignment drift.

## Risks / Trade-offs

- [The focused date's offset may differ from other dates shown in a week around a daylight-saving transition] → Use the focused date consistently as the axis reference and keep the day columns' actual entries and interactions in the display zone; changing focus refreshes the projected labels.
- [A large number of added zones can make columns and headers difficult to read, especially on narrow screens] → Preserve the calendar's existing horizontal scrolling/minimum-width behavior and keep secondary columns compact; do not constrain how many zones a user may add.
- [IANA zone support and display labels can vary by browser] → Validate saved zone IDs at load, omit unsupported saved entries without blocking calendar use, and use the zone identifier as a stable fallback label.
- [The native entry editor may show a different hour cycle than the app setting] → Explicitly exclude its browser-controlled inputs from the preference contract and explain the limitation in the user guide.

## Migration Plan

No server-side migration is needed. Old General preference records load with 12-hour formatting; saving any General setting adds the new field. Missing axis configuration loads as an expanded axis with no secondary zones. Malformed or unavailable saved secondary zones are omitted; preserve valid zone order and report storage read/write failures through the existing preference error path. Rollback removes the new controls and ignores the new localStorage key; existing provider data and settings remain readable.
