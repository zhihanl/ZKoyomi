<script lang="ts">
	import type { Snippet } from 'svelte';
	import RepeatIcon from './RepeatIcon.svelte';
	import { isRecurring } from '#lib/calendar/recurrence.js';
	import type { CalendarItem, PlainDate } from '#lib/calendar/types.js';
	import type { AllDayLayout } from '#lib/calendar/grid/index.js';
	import type { createEditorState } from '#lib/calendar/editor-state.svelte.js';
	import type { createGridGestures } from '#lib/calendar/interaction/grid-gestures.svelte.js';

	/**
	 * The all-day row: date-only entries, multi-day bars, overflow popovers,
	 * and the drag and draft ghosts that land there. Layout, gestures, and the
	 * editor are owned by the shell and passed in.
	 */
	let {
		dayDates,
		allDayLayout,
		visibleAllDayBars,
		previewBar,
		editorPreviewBar,
		editor,
		gestures,
		calendarColor,
		multiDayBarLabel,
		hiddenAllDayItemsForDay,
		pointerPreviewItem,
		pointerPreviewTimes,
		itemById,
		taskCheck,
		ghostCheck
	}: {
		dayDates: PlainDate[];
		allDayLayout: AllDayLayout;
		visibleAllDayBars: AllDayLayout['items'];
		previewBar: { startDayIndex: number; endDayIndex: number } | null;
		editorPreviewBar: { startDayIndex: number; endDayIndex: number } | null;
		editor: ReturnType<typeof createEditorState>;
		gestures: ReturnType<typeof createGridGestures>;
		calendarColor: (calendarId: string) => string;
		multiDayBarLabel: (item: CalendarItem) => {
			start: string | null;
			end: string | null;
			range: string | null;
		};
		hiddenAllDayItemsForDay: (dayIndex: number) => CalendarItem[];
		pointerPreviewItem: () => CalendarItem | null;
		pointerPreviewTimes: () => {
			start: string;
			end: string;
			range: string;
		} | null;
		itemById: (itemId: string) => CalendarItem;
		taskCheck: Snippet<[CalendarItem]>;
		ghostCheck: Snippet<[CalendarItem | null]>;
	} = $props();
	let overflowDay = $state<number | null>(null);
</script>

<div
	class="all-day-grid"
	style:--day-count={dayDates.length}
	style:--row-count={Math.max(1, allDayLayout.visibleRowCount)}
>
	<div class="all-day-gutter"></div>
	{#each dayDates as date, dayIndex (date.toString())}
		<button
			class="all-day-cell"
			data-day-index={dayIndex}
			style={`grid-column:${dayIndex + 2}; grid-row:1 / span ${Math.max(1, allDayLayout.visibleRowCount)}`}
			aria-label={`Create all-day entry on ${date.toString()}`}
			onclick={(event) => {
				if (event.detail !== 1)
					editor.openDraft(date, undefined, true, event.currentTarget);
			}}
		></button>
	{/each}
	{#each visibleAllDayBars as bar (`${bar.itemId}:${bar.startDayIndex}`)}
		{@const item = itemById(bar.itemId)}
		{@const times = multiDayBarLabel(item)}
		{@const barTitle = `${item.title || '(No title)'}${times.range ? `, ${times.range}` : ''}${isRecurring(item) ? ', Repeats' : ''}`}
		<button
			class="item-chip all-day-bar"
			data-item-id={bar.itemId}
			class:resizable={!item.readOnly}
			class:completed={item.task?.status === 'COMPLETED'}
			class:editing={editor.editorOpen && editor.selectedItem?.id === item.id}
			class:dragging={gestures.pointerPreview?.itemId === item.id}
			style={`--calendar-color:${calendarColor(item.calendarId)}; grid-column:${bar.startDayIndex + 2} / ${bar.endDayIndex + 2}; grid-row:${bar.row + 1};`}
			onclick={(event) => editor.openItem(item, event)}
			title={barTitle}
			aria-label={[
				bar.continuesLeft && 'Continues before visible range',
				barTitle,
				bar.continuesRight && 'Continues after visible range'
			]
				.filter(Boolean)
				.join(' ')}
		>
			{#if bar.continuesLeft}<span aria-label="Continues before visible range">
					‹
				</span>{/if}
			{@render taskCheck(item)}
			{#if times.start && !bar.continuesLeft}<span
					class="bar-time bar-time-start"
				>
					{times.start}
				</span>{/if}
			<span class="chip-title">{item.title || '(No title)'}</span>
			{#if times.end && !bar.continuesRight}<span class="bar-time bar-time-end">
					{times.end}
				</span>{/if}
			{#if isRecurring(item)}<span
					class="repeat-indicator"
					aria-label="Repeats"
					title="Repeats"
				>
					<RepeatIcon />
				</span>{/if}
			{#if bar.continuesRight}<span aria-label="Continues after visible range">
					›
				</span>{/if}
		</button>
	{/each}
	{#if previewBar && gestures.pointerPreview}
		{@const ghostItem = pointerPreviewItem()}
		{@const ghostTimes = pointerPreviewTimes()}
		<div
			class="item-chip all-day-bar all-day-ghost"
			class:completed={ghostItem?.task?.status === 'COMPLETED'}
			style={`--calendar-color:${calendarColor(gestures.pointerPreview.calendarId)}; grid-column:${previewBar.startDayIndex + 2} / ${previewBar.endDayIndex + 2}; grid-row:1`}
		>
			{@render ghostCheck(ghostItem)}
			{#if ghostTimes}<span class="bar-time bar-time-start">
					{ghostTimes.start}
				</span>{/if}
			<span class="chip-title">
				{gestures.pointerPreview.title || 'New entry'}
			</span>
			{#if ghostTimes}<span class="bar-time bar-time-end">
					{ghostTimes.end}
				</span>{/if}
			{#if ghostItem && isRecurring(ghostItem)}<span
					class="repeat-indicator"
					aria-hidden="true"
				>
					<RepeatIcon />
				</span>{/if}
		</div>
	{/if}
	{#if editorPreviewBar}
		<div
			class="all-day-ghost draft-ghost"
			data-draft-preview
			style={`--calendar-color:${calendarColor(editor.editorPreview?.calendarId ?? editor.draft.calendarId)}; grid-column:${editorPreviewBar.startDayIndex + 2} / ${editorPreviewBar.endDayIndex + 2}; grid-row:1`}
		>
			<span class="chip-title">
				{editor.editorPreview?.title || 'Draft'}
			</span>
			{#if isRecurring( { recurrence: null, recurrenceRule: editor.draft.recurrence } )}<span
					class="repeat-indicator"
					aria-label="Repeats"
				>
					<RepeatIcon />
				</span>{/if}
		</div>
	{/if}
	{#each allDayLayout.overflowCounts as count, dayIndex (dayIndex)}
		{#if count > 0}
			<button
				class="overflow-button"
				style={`grid-column:${dayIndex + 2}; grid-row:${Math.max(1, allDayLayout.visibleRowCount)}`}
				onclick={() =>
					(overflowDay = overflowDay === dayIndex ? null : dayIndex)}
			>
				+{count} more
			</button>
		{/if}
	{/each}
	{#if overflowDay !== null}
		<div
			class="overflow-popover"
			style={`grid-column:${overflowDay + 2}; grid-row:${Math.max(1, allDayLayout.visibleRowCount) + 1}`}
		>
			<button
				class="overflow-close"
				aria-label="Close overflow items"
				onclick={() => (overflowDay = null)}
			>
				×
			</button>
			{#each hiddenAllDayItemsForDay(overflowDay) as item (item.id)}
				<button
					class="item-chip"
					data-item-id={item.id}
					class:completed={item.task?.status === 'COMPLETED'}
					style:--calendar-color={calendarColor(item.calendarId)}
					aria-label={`${item.title || '(No title)'}${isRecurring(item) ? ', Repeats' : ''}`}
					onclick={(event) => editor.openItem(item, event)}
				>
					{@render taskCheck(item)}
					<span class="chip-title">{item.title || '(No title)'}</span>
					{#if isRecurring(item)}<span
							class="repeat-indicator"
							aria-hidden="true"
							title="Repeats"
						>
							<RepeatIcon />
						</span>{/if}
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	button {
		color: inherit;
		font: inherit;
	}

	.repeat-indicator {
		position: absolute;
		top: 3px;
		right: 3px;
	}

	.item-chip:has(> .repeat-indicator),
	.draft-ghost:has(> .repeat-indicator) {
		padding-right: 21px;
	}

	.all-day-grid {
		display: grid;
		grid-template-columns: var(--axis-width) repeat(
				var(--day-count),
				minmax(0, 1fr)
			);
	}

	@media (max-width: 760px) {
		.all-day-grid {
			grid-template-columns: var(--axis-width) repeat(
					var(--day-count),
					minmax(0, 1fr)
				);
		}
	}

	.all-day-grid {
		position: relative;
		grid-template-rows: repeat(var(--row-count), minmax(28px, auto));
		border-bottom: 1px solid var(--border-strong);
		background: var(--surface);
	}

	.all-day-gutter {
		grid-column: 1;
		grid-row: 1 / span var(--row-count);
		border-right: 1px solid var(--border);
	}

	.all-day-cell {
		border: 0;
		border-right: 1px solid var(--border);
		padding: 0;
		background: transparent;
		cursor: pointer;
	}

	.item-chip {
		position: relative;
		z-index: 2;
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 6px;
		overflow: hidden;
		border: 0;
		border-left: 3px solid var(--calendar-color);
		border-radius: 3px;
		margin: 0 0 2px 2px;
		padding: 3px 5px;
		background: color-mix(in srgb, var(--calendar-color) 20%, var(--surface));
		font-size: 11px;
		font-weight: 400;
		text-align: left;
		white-space: nowrap;
		cursor: pointer;
	}

	.chip-title {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.bar-time {
		flex: 0 0 auto;
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}

	.bar-time-end {
		margin-left: auto;
	}

	.all-day-bar {
		align-self: center;
		min-height: 26px;
	}

	/* Cursor affordances matching the 7px resize hit zones in pointerTargetAt. */
	.all-day-bar.resizable::after {
		position: absolute;
		content: '';
		top: 0;
		right: 0;
		bottom: 0;
		width: 7px;
		cursor: ew-resize;
	}

	.all-day-ghost,
	.item-chip.all-day-ghost {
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

	.all-day-ghost.draft-ghost {
		position: relative;
		align-self: center;
		height: 22px;
		margin: 0 0 2px 2px;
	}

	.dragging {
		opacity: 0.3;
	}

	.overflow-button {
		z-index: 3;
		align-self: center;
		justify-self: start;
		border: 0;
		padding: 3px 6px;
		background: transparent;
		color: var(--text-muted);
		font-size: 10px;
		cursor: pointer;
	}

	.overflow-popover {
		position: relative;
		z-index: 6;
		display: flex;
		max-height: 180px;
		flex-direction: column;
		gap: 3px;
		overflow-y: auto;
		overscroll-behavior: none;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 22px 4px 4px;
		background: var(--surface-raised);
		box-shadow: 0 4px 16px rgb(0 0 0 / 14%);
	}

	.overflow-close {
		position: absolute;
		top: 2px;
		right: 4px;
		border: 0;
		background: transparent;
		cursor: pointer;
	}

	.all-day-bar.editing {
		background: color-mix(in srgb, var(--calendar-color) 38%, var(--surface));
	}

	.completed {
		opacity: 0.55;
		text-decoration: line-through;
	}

	.item-chip:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
</style>
