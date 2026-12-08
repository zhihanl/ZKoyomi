<script lang="ts">
	import { Temporal } from 'temporal-polyfill';
	import type { PlainDate } from '#lib/calendar/types.js';

	let {
		focusDate,
		today,
		firstDayOfWeek,
		displayZone,
		dropDate,
		onSelect
	}: {
		focusDate: PlainDate;
		today: PlainDate;
		firstDayOfWeek: number;
		displayZone: string;
		dropDate: string | null;
		onSelect: (date: PlainDate) => void;
	} = $props();

	let month = $derived(focusDate.with({ day: 1 }));
	let dateInput: HTMLInputElement;
	let monthTitle: HTMLButtonElement;
	let pickerOpen = $state(false);

	const dates = $derived.by(() => {
		const offset = (month.dayOfWeek - firstDayOfWeek + 7) % 7;
		const first = month.subtract({ days: offset });
		return Array.from({ length: 42 }, (_, index) => first.add({ days: index }));
	});
	const formatter = $derived(
		new Intl.DateTimeFormat(undefined, {
			month: 'long',
			year: 'numeric',
			timeZone: displayZone
		})
	);
	const weekdayFormatter = $derived(
		new Intl.DateTimeFormat(undefined, {
			weekday: 'short',
			timeZone: displayZone
		})
	);
	const dateFormatter = $derived(
		new Intl.DateTimeFormat(undefined, {
			weekday: 'long',
			year: 'numeric',
			month: 'long',
			day: 'numeric',
			timeZone: displayZone
		})
	);

	function instant(date: PlainDate): number {
		return date.toZonedDateTime({ timeZone: displayZone, plainTime: '12:00' })
			.epochMilliseconds;
	}

	function openPicker(): void {
		pickerOpen = true;
		dateInput.focus();
		if (typeof dateInput.showPicker === 'function') dateInput.showPicker();
	}

	function chooseDate(value: string): void {
		if (!value) return;
		onSelect(Temporal.PlainDate.from(value));
		pickerOpen = false;
		monthTitle.focus();
	}

	function stopArrowShortcut(event: KeyboardEvent): void {
		if (event.key.startsWith('Arrow')) event.stopPropagation();
	}
</script>

<section class="mini-calendar" aria-label="Month calendar">
	<div class="month-header">
		<div class="month-selector">
			<button
				bind:this={monthTitle}
				class="month-title"
				type="button"
				aria-label={`Choose a date, ${formatter.format(instant(month))}`}
				aria-expanded={pickerOpen}
				onclick={openPicker}
				onkeydown={stopArrowShortcut}
			>
				{formatter.format(instant(month))}
			</button>
			<input
				bind:this={dateInput}
				class:open={pickerOpen}
				type="date"
				aria-label="Jump to date"
				aria-hidden={!pickerOpen}
				tabindex={pickerOpen ? 0 : -1}
				value={focusDate.toString()}
				onchange={(event) => chooseDate(event.currentTarget.value)}
				onkeydown={(event) => {
					if (event.key === 'Escape') {
						event.preventDefault();
						event.stopPropagation();
						pickerOpen = false;
						monthTitle.focus();
					}
				}}
			/>
		</div>
		<button
			class="month-arrow"
			type="button"
			aria-label="Previous month"
			onclick={() => (month = month.subtract({ months: 1 }))}
			onkeydown={stopArrowShortcut}
		>
			‹
		</button>
		<button
			class="month-arrow"
			type="button"
			aria-label="Next month"
			onclick={() => (month = month.add({ months: 1 }))}
			onkeydown={stopArrowShortcut}
		>
			›
		</button>
	</div>
	<div class="month-grid">
		{#each dates.slice(0, 7) as date (date.toString())}
			<span class="weekday" aria-label={weekdayFormatter.format(instant(date))}>
				{weekdayFormatter.format(instant(date)).slice(0, 1)}
			</span>
		{/each}
		{#each dates as date (date.toString())}
			<button
				type="button"
				class="date"
				class:outside={date.month !== month.month}
				class:selected={date.equals(focusDate)}
				class:drop-target={dropDate === date.toString()}
				aria-label={dateFormatter.format(instant(date))}
				aria-pressed={date.equals(focusDate)}
				aria-current={date.equals(today) ? 'date' : undefined}
				data-mini-date={date.toString()}
				onclick={() => onSelect(date)}
				onkeydown={stopArrowShortcut}
			>
				{date.day}
			</button>
		{/each}
	</div>
</section>

<style>
	.mini-calendar {
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		margin: 0 4px 20px;
		padding: 10px 6px;
		background: var(--surface-raised);
	}
	.month-header {
		display: flex;
		align-items: center;
		margin-bottom: 6px;
	}
	.month-selector {
		position: relative;
		min-width: 0;
		flex: 1;
	}
	button,
	input {
		color: var(--text);
		font: inherit;
	}
	button {
		border: 0;
		background: transparent;
		cursor: pointer;
	}
	.month-title {
		max-width: 100%;
		overflow: hidden;
		padding: 4px;
		font-size: 13px;
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	input[type='date'] {
		position: absolute;
		z-index: 1;
		top: 100%;
		left: 0;
		width: 150px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-small);
		padding: 4px;
		background: var(--surface);
		opacity: 0;
		pointer-events: none;
	}
	input[type='date'].open {
		opacity: 1;
		pointer-events: auto;
	}
	.month-arrow {
		width: 25px;
		height: 28px;
		font-size: 22px;
		line-height: 1;
	}
	.month-grid {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 2px 0;
		text-align: center;
	}
	.weekday {
		padding: 5px 0;
		color: var(--text-muted);
		font-size: 11px;
	}
	.date {
		aspect-ratio: 1;
		width: 100%;
		border-radius: 50%;
		padding: 0;
		font-size: 12px;
	}
	.date.outside {
		color: var(--text-muted);
	}
	.date.selected {
		background: var(--accent);
		color: var(--surface);
	}
	.date.drop-target {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	button:hover {
		background: color-mix(in srgb, var(--accent) 18%, transparent);
	}
	button:focus-visible,
	input:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
</style>
