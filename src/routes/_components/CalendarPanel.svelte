<script lang="ts">
	import type { Snippet } from 'svelte';
	import AllDayRow from './AllDayRow.svelte';
	import DayHeadings from './DayHeadings.svelte';
	import TimeGrid from './TimeGrid.svelte';
	import {
		layoutAllDayItems,
		layoutTimedItems
	} from '#lib/calendar/grid/index.js';
	import {
		formatDayLabel,
		formatDayNumber,
		multiDayBarLabel,
		timedItemLabel
	} from '#lib/calendar/grid/labels.js';
	import {
		allDayPreviewGeometry as previewAllDayGeometry,
		pointerPreviewTimes as previewTimes,
		timedPreviewForDay as timedPreviewFor
	} from '#lib/calendar/grid/previews.js';
	import type { TimeFormat } from '#lib/calendar/preferences.js';
	import type {
		Calendar,
		CalendarItem,
		PlainDate
	} from '#lib/calendar/types.js';
	import type { createEditorState } from '#lib/calendar/editor-state.svelte.js';
	import type { createGridGestures } from '#lib/calendar/interaction/grid-gestures.svelte.js';

	/**
	 * The calendar grid panel: notices, day headings, the all-day row, and the
	 * time grid, plus the layout work that places visible items in them. The
	 * shell owns items, gestures, and the editor and passes them in.
	 */
	let {
		calendarPanel = $bindable(),
		scrollElement = $bindable(),
		gridRoot = $bindable(),
		hidden,
		items,
		loading,
		error,
		notice,
		preferenceError,
		calendars,
		dayDates,
		rangeStart,
		rangeEnd,
		axisZoneIds,
		displayZone,
		focusDate,
		timeFormat,
		snapMinutes,
		today,
		currentMinute,
		editor,
		gestures,
		axisHeader,
		taskCheck,
		ghostCheck
	}: {
		calendarPanel?: HTMLElement;
		scrollElement?: HTMLDivElement;
		gridRoot?: HTMLDivElement;
		hidden: boolean;
		/** Items on visible calendars for the loaded range. */
		items: CalendarItem[];
		loading: boolean;
		error: string | null;
		notice: string | null;
		preferenceError: string | null;
		calendars: Calendar[];
		dayDates: PlainDate[];
		rangeStart: PlainDate;
		rangeEnd: PlainDate;
		axisZoneIds: string[];
		displayZone: string;
		focusDate: PlainDate;
		timeFormat: TimeFormat;
		snapMinutes: number;
		today: string;
		currentMinute: number;
		editor: ReturnType<typeof createEditorState>;
		gestures: ReturnType<typeof createGridGestures>;
		axisHeader: Snippet;
		taskCheck: Snippet<[CalendarItem]>;
		ghostCheck: Snippet<[CalendarItem | null]>;
	} = $props();

	const visibleItems = $derived(items);
	const timedLayout = $derived(
		layoutTimedItems(
			visibleItems.filter((item) => !item.allDay),
			dayDates,
			displayZone,
			1
		)
	);
	const allDayLayout = $derived(
		layoutAllDayItems(visibleItems, rangeStart, rangeEnd, 3, displayZone)
	);
	const visibleAllDayBars = $derived(
		allDayLayout.items.filter((item) => !item.hidden)
	);
	const previewBar = $derived(allDayPreviewGeometry());
	const editorPreviewBar = $derived(editor.draftAllDayGeometry());

	function timedBlocksForDay(dayIndex: number) {
		return timedLayout
			.filter((item) => item.dayIndex === dayIndex)
			.map((layout) => ({ ...layout, item: itemById(layout.itemId) }));
	}

	function itemById(itemId: string): CalendarItem {
		const item = items.find((candidate) => candidate.id === itemId);
		if (!item)
			throw new Error(`Calendar item "${itemId}" disappeared during layout`);
		return item;
	}

	function hiddenAllDayItemsForDay(dayIndex: number): CalendarItem[] {
		return allDayLayout.items
			.filter(
				(item) =>
					item.hidden &&
					item.startDayIndex <= dayIndex &&
					dayIndex < item.endDayIndex
			)
			.map((item) => itemById(item.itemId));
	}

	const timedPreviewForDay = (date: PlainDate) =>
		timedPreviewFor(gestures.pointerPreview, date, displayZone, snapMinutes);
	/** The existing item behind a pointer preview, if the drag moves one. */
	function pointerPreviewItem(): CalendarItem | null {
		const itemId = gestures.pointerPreview?.itemId;
		return itemId ? (items.find((item) => item.id === itemId) ?? null) : null;
	}
	const pointerPreviewTimes = () =>
		previewTimes(gestures.pointerPreview, displayZone, timeFormat);
	function allDayPreviewGeometry() {
		return previewAllDayGeometry(
			gestures.pointerPreview,
			displayZone,
			rangeStart,
			dayDates.length
		);
	}

	function calendarColor(calendarId: string): string {
		return (
			calendars.find((calendar) => calendar.id === calendarId)?.color ??
			'var(--accent)'
		);
	}
</script>

<section
	class="calendar-panel"
	aria-label="Calendar"
	style:--axis-zone-count={axisZoneIds.length}
	{hidden}
	bind:this={calendarPanel}
	onpointerdown={gestures.handlePointerDown}
	onpointermove={gestures.handlePointerMove}
	onpointerup={gestures.handlePointerUp}
	onpointercancel={gestures.handlePointerCancel}
	onlostpointercapture={gestures.handlePointerCancel}
>
	{#if preferenceError}<div class="notice" role="alert">
			{preferenceError}
		</div>{/if}
	{#if error || notice}
		<div class="notice" role="status">
			{notice ?? error}
		</div>
	{/if}
	{#if loading && items.length === 0}
		<div class="loading" role="status">Loading calendars…</div>
	{/if}
	<DayHeadings
		{dayDates}
		{today}
		formatDayLabel={(date) => formatDayLabel(date, displayZone)}
		formatDayNumber={(date) => formatDayNumber(date, displayZone)}
		{axisHeader}
	/>

	<AllDayRow
		{dayDates}
		{allDayLayout}
		{visibleAllDayBars}
		{previewBar}
		{editorPreviewBar}
		{editor}
		{gestures}
		{calendarColor}
		multiDayBarLabel={(item) => multiDayBarLabel(item, displayZone, timeFormat)}
		{hiddenAllDayItemsForDay}
		{pointerPreviewItem}
		{pointerPreviewTimes}
		{itemById}
		{taskCheck}
		{ghostCheck}
	/>

	<TimeGrid
		bind:scrollElement
		bind:gridRoot
		{dayDates}
		{axisZoneIds}
		{displayZone}
		{focusDate}
		{timeFormat}
		{today}
		{currentMinute}
		{editor}
		{gestures}
		{timedBlocksForDay}
		timedItemLabel={(item) => timedItemLabel(item, displayZone, timeFormat)}
		{timedPreviewForDay}
		{pointerPreviewItem}
		{pointerPreviewTimes}
		{calendarColor}
		{taskCheck}
		{ghostCheck}
	/>
</section>

<style>
	.calendar-panel {
		--axis-zone-width: 44px;
		--axis-label-padding: 6px;
		--axis-zone-tracks: repeat(var(--axis-zone-count), minmax(0, 1fr));
		--axis-width: calc(var(--axis-zone-count) * var(--axis-zone-width));
		position: relative;
		display: flex;
		min-width: 0;
		min-height: 0;
		flex: 1;
		flex-direction: column;
		overflow: hidden;
		background: var(--surface);
	}

	.calendar-panel[hidden] {
		display: none;
	}

	.notice,
	.loading {
		padding: 9px 14px;
		color: var(--text-muted);
		font-size: 12px;
	}

	.notice {
		background: color-mix(in srgb, var(--danger) 12%, var(--surface));
		color: var(--text);
	}

	@media (max-width: 760px) {
		.calendar-panel {
			--axis-zone-width: 40px;
			--axis-label-padding: 3px;
			overflow-x: hidden;
		}
	}
</style>
