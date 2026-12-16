<script lang="ts">
	import type { Snippet } from 'svelte';
	import RepeatIcon from './RepeatIcon.svelte';
	import { isRecurring } from '#lib/calendar/recurrence.js';
	import { formatClockTime } from '#lib/calendar/time.js';
	import type { TimeFormat } from '#lib/calendar/preferences.js';
	import type { CalendarItem, PlainDate } from '#lib/calendar/types.js';
	import type { createEditorState } from '#lib/calendar/editor-state.svelte.js';
	import type { createGridGestures } from '#lib/calendar/interaction/grid-gestures.svelte.js';
	import type { TimedLayoutItem } from '#lib/calendar/grid/index.js';

	/**
	 * The scrollable hour grid: time axis, day columns, timed blocks, drag and
	 * draft ghosts, and the current-time line. Gestures and the editor are
	 * owned by the shell and passed in; this component only renders them.
	 */
	let {
		scrollElement = $bindable(),
		gridRoot = $bindable(),
		dayDates,
		axisZoneIds,
		displayZone,
		focusDate,
		timeFormat,
		today,
		currentMinute,
		editor,
		gestures,
		timedBlocksForDay,
		timedItemLabel,
		timedPreviewForDay,
		pointerPreviewItem,
		pointerPreviewTimes,
		calendarColor,
		taskCheck,
		ghostCheck
	}: {
		scrollElement?: HTMLDivElement;
		gridRoot?: HTMLDivElement;
		dayDates: PlainDate[];
		axisZoneIds: string[];
		displayZone: string;
		focusDate: PlainDate;
		timeFormat: TimeFormat;
		today: string;
		currentMinute: number;
		editor: ReturnType<typeof createEditorState>;
		gestures: ReturnType<typeof createGridGestures>;
		timedBlocksForDay: (
			dayIndex: number
		) => (TimedLayoutItem & { item: CalendarItem })[];
		timedItemLabel: (item: CalendarItem) => {
			label: string;
			title: string;
			start: string;
			range: string;
		};
		timedPreviewForDay: (
			date: PlainDate
		) => { top: number; height: number } | null;
		pointerPreviewItem: () => CalendarItem | null;
		pointerPreviewTimes: () => {
			start: string;
			end: string;
			range: string;
		} | null;
		calendarColor: (calendarId: string) => string;
		taskCheck: Snippet<[CalendarItem]>;
		ghostCheck: Snippet<[CalendarItem | null]>;
	} = $props();
</script>

<div
	class="time-scroll"
	bind:this={scrollElement}
	onwheel={gestures.handleZoomWheel}
>
	<div
		class="time-grid"
		bind:this={gridRoot}
		style:--day-count={dayDates.length}
		style:--px-per-min={gestures.pxPerMin}
	>
		<div class="time-axis">
			{#each axisZoneIds as timeZone (timeZone)}
				<div class="hour-column">
					{#each Array.from({ length: 23 }, (_, index) => index + 1) as hour (hour)}
						{#if gestures.pxPerMin >= 0.75 || hour % 2 === 0}
							{@const projectedTime = focusDate
								.toZonedDateTime({
									timeZone: displayZone,
									plainTime: `${hour.toString().padStart(2, '0')}:00`
								})
								.withTimeZone(timeZone)}
							<div
								class="hour-label"
								data-time-zone={timeZone}
								data-hour={hour}
								style:--hour={hour}
							>
								{formatClockTime(projectedTime, timeZone, timeFormat, 'axis')}
							</div>
						{/if}
					{/each}
				</div>
			{/each}
		</div>
		{#each dayDates as date, dayIndex (date.toString())}
			{@const timePreview = timedPreviewForDay(date)}
			{@const editorTimePreview = editor.draftTimedGeometry(date)}
			<div
				class:today={date.toString() === today}
				class="day-column"
				data-day-index={dayIndex}
			>
				<button
					class="create-space"
					data-day-index={dayIndex}
					aria-label={`Create entry on ${date.toString()}`}
					onclick={(event) => gestures.createAtPointer(date, event)}
				></button>
				<div class="timed-content-area">
					{#each timedBlocksForDay(dayIndex) as block (`${block.item.id}:${block.startMinute}`)}
						{@const label = timedItemLabel(block.item)}
						<button
							class="timed-item"
							data-item-id={block.item.id}
							class:resizable={!block.item.readOnly}
							class:completed={block.item.task?.status === 'COMPLETED'}
							class:editing={editor.editorOpen &&
								editor.selectedItem?.id === block.item.id}
							class:dragging={gestures.pointerPreview?.itemId === block.item.id}
							style={`--calendar-color:${calendarColor(block.item.calendarId)}; --top-min:${block.top}; --height-min:${block.height}; --left-frac:${block.leftFraction}; --width-frac:${block.widthFraction};`}
							title={label.label}
							aria-label={label.label}
							onclick={(event) => editor.openItem(block.item, event)}
						>
							{@render taskCheck(block.item)}
							<span class="timed-item-content">
								<span class="timed-title">
									{label.title}<span class="start-suffix">
										, {label.start}
									</span>
								</span>
								<span class="time-range">{label.range}</span>
							</span>
							{#if isRecurring(block.item)}<span
									class="repeat-indicator"
									aria-hidden="true"
									title="Repeats"
								>
									<RepeatIcon />
								</span>{/if}
						</button>
					{/each}
					{#if timePreview && gestures.pointerPreview}
						{@const ghostItem = pointerPreviewItem()}
						{@const ghostTimes = pointerPreviewTimes()}
						<div
							class="timed-item timed-ghost"
							class:completed={ghostItem?.task?.status === 'COMPLETED'}
							style={`--calendar-color:${calendarColor(gestures.pointerPreview.calendarId)}; --top-min:${timePreview.top}; --height-min:${timePreview.height}; --left-frac:0; --width-frac:1;`}
						>
							{@render ghostCheck(ghostItem)}
							<span class="timed-item-content">
								<span class="timed-title">
									{gestures.pointerPreview.title ||
										'New entry'}{#if ghostTimes}<span class="start-suffix">
											, {ghostTimes.start}
										</span>{/if}
								</span>
								{#if ghostTimes}<span class="time-range">
										{ghostTimes.range}
									</span>{/if}
							</span>
							{#if ghostItem && isRecurring(ghostItem)}<span
									class="repeat-indicator"
									aria-hidden="true"
								>
									<RepeatIcon />
								</span>{/if}
						</div>
					{/if}
					{#if editorTimePreview}
						<div
							class="timed-ghost draft-ghost"
							data-draft-preview
							style={`--calendar-color:${calendarColor(editor.editorPreview?.calendarId ?? editor.editorCalendarId)}; --top-min:${editorTimePreview.top}; --height-min:${editorTimePreview.height};`}
						>
							<span class="chip-title">
								{editor.editorPreview?.title || 'Draft'}
							</span>
							{#if isRecurring( { recurrence: null, recurrenceRule: editor.editorRecurrence } )}<span
									class="repeat-indicator"
									aria-label="Repeats"
								>
									<RepeatIcon />
								</span>{/if}
						</div>
					{/if}
				</div>
				{#if dayDates.some((day) => day.toString() === today)}
					<div
						class="current-time"
						class:today={date.toString() === today}
						style={`--current-minute:${currentMinute}`}
					></div>
				{/if}
			</div>
		{/each}
	</div>
</div>

<style>
	.time-scroll {
		min-height: 0;
		flex: 1;
		overflow: auto;
		/* Vertical panning stays native; sideways moves remain cancelable so a swipe can navigate. */
		touch-action: pan-y;
		overscroll-behavior: none;
		overscroll-behavior-y: none;
		/* No visible scrollbar: a classic one would narrow the grid and misalign its columns from the fixed day headings. */
		scrollbar-width: none;
	}

	.time-scroll::-webkit-scrollbar {
		display: none;
	}

	.time-grid {
		--hour-height: calc(60px * var(--px-per-min));
		position: relative;
		min-height: calc(1440px * var(--px-per-min));
	}

	.time-axis,
	.day-column {
		position: relative;
		min-height: calc(1440px * var(--px-per-min));
	}

	.time-axis {
		display: grid;
		grid-template-columns: var(--axis-zone-tracks);
		border-right: 1px solid var(--border);
		background: var(--surface);
	}

	.hour-column {
		position: relative;
	}

	.hour-label {
		position: absolute;
		top: calc(var(--hour) * var(--hour-height) - 7px);
		inset-inline: 0;
		padding-inline: var(--axis-label-padding);
		color: var(--text-muted);
		font-size: 10px;
		line-height: 14px;
		text-align: center;
		white-space: nowrap;
	}

	.day-column {
		border-right: 1px solid var(--border);
		background-image: repeating-linear-gradient(
			to bottom,
			transparent 0,
			transparent calc(var(--hour-height) - 1px),
			var(--border) calc(var(--hour-height) - 1px),
			var(--border) var(--hour-height)
		);
	}

	.create-space {
		position: absolute;
		z-index: 0;
		inset: 0;
		width: 100%;
		height: 100%;
		border: 0;
		padding: 0;
		background: transparent;
		cursor: crosshair;
	}

	.timed-content-area {
		position: absolute;
		inset: 0 6px 0 0;
		pointer-events: none;
	}

	.day-column.today {
		background-color: color-mix(in srgb, var(--accent) 3%, var(--surface));
	}

	.timed-item {
		position: absolute;
		z-index: 1;
		top: calc(var(--top-min) * 1px * var(--px-per-min));
		left: calc(var(--left-frac) * 100% + 2px);
		display: flex;
		width: calc(var(--width-frac) * 100% - 2px);
		/* Top padding shrinks toward 1px so short blocks keep their title visible. */
		--pad-top: clamp(
			1px,
			calc((var(--height-min) * 1px * var(--px-per-min) - 20px) / 3),
			4px
		);
		height: max(16px, calc(var(--height-min) * 1px * var(--px-per-min) - 2px));
		min-height: 16px;
		align-items: flex-start;
		gap: 6px;
		overflow: hidden;
		border: 0;
		border-left: 3px solid var(--calendar-color);
		border-radius: 3px;
		padding: var(--pad-top) 4px 1px;
		background: color-mix(in srgb, var(--calendar-color) 20%, var(--surface));
		text-align: left;
		cursor: pointer;
		pointer-events: auto;
	}

	.timed-item {
		container-type: size;
	}

	.timed-item-content {
		display: flex;
		min-width: 0;
		flex-direction: column;
	}

	.timed-title {
		display: block;
		overflow: hidden;
		font-size: 11px;
		font-weight: 400;
		line-height: 15px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.time-range {
		display: none;
		overflow: hidden;
		font-size: 11px;
		font-weight: 400;
		line-height: 13px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	@container (min-height: 31px) and (min-width: 96px) {
		.timed-item .time-range {
			display: block;
		}

		.timed-item .start-suffix {
			display: none;
		}
	}

	.timed-item.editing {
		background: color-mix(in srgb, var(--calendar-color) 38%, var(--surface));
	}

	.timed-item :global(.task-check) {
		margin-top: 1.5px;
	}

	.completed {
		opacity: 0.55;
		text-decoration: line-through;
	}

	.current-time {
		position: absolute;
		z-index: 2;
		top: calc(var(--current-minute) * 1px * var(--px-per-min));
		right: 0;
		left: 0;
		height: 2px;
		background: var(--danger);
		pointer-events: none;
	}

	.current-time.today::before {
		position: absolute;
		top: -4px;
		left: -5px;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--danger);
		content: '';
	}

	button {
		color: inherit;
		font: inherit;
	}

	.repeat-indicator {
		position: absolute;
		top: 3px;
		right: 3px;
	}

	.timed-item:has(> .repeat-indicator),
	.draft-ghost:has(> .repeat-indicator) {
		padding-right: 21px;
	}

	.chip-title {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.timed-item.resizable::before,
	.timed-item.resizable::after {
		position: absolute;
		right: 0;
		left: 0;
		height: 7px;
		cursor: ns-resize;
		content: '';
	}

	.timed-item.resizable::before {
		top: 0;
	}

	.timed-item :global(.task-check) {
		position: relative;
		z-index: 1;
	}

	.timed-item.resizable::after {
		bottom: 0;
	}

	.timed-ghost,
	.timed-item.timed-ghost {
		z-index: 4;
		pointer-events: none;
	}

	/* Unsaved editor drafts keep a dashed outline; drag previews look like the real block. */
	.draft-ghost {
		display: flex;
		gap: 6px;
		overflow: hidden;
		border: 1px dashed var(--calendar-color);
		border-radius: 3px;
		padding: 4px;
		background: color-mix(in srgb, var(--calendar-color) 20%, var(--surface));
		color: var(--text);
		font-size: 11px;
	}

	.timed-ghost.draft-ghost {
		position: absolute;
		top: calc(var(--top-min) * 1px * var(--px-per-min));
		left: 2px;
		width: calc(100% - 2px);
		height: calc(var(--height-min) * 1px * var(--px-per-min));
	}

	.dragging {
		opacity: 0.3;
	}

	.completed {
		opacity: 0.55;
		text-decoration: line-through;
	}

	.timed-item:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}

	.time-grid {
		display: grid;
		grid-template-columns: var(--axis-width) repeat(
				var(--day-count),
				minmax(0, 1fr)
			);
	}

	@media (max-width: 760px) {
		.time-scroll {
			padding-bottom: var(--dock-clearance);
		}

		.time-grid {
			grid-template-columns: var(--axis-width) repeat(
					var(--day-count),
					minmax(0, 1fr)
				);
		}
	}
</style>
