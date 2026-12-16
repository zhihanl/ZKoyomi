<script lang="ts">
	import { Temporal } from 'temporal-polyfill';
	import type { TimeFormat } from '#lib/calendar/preferences.js';
	import {
		fieldHints as hints,
		type Chip
	} from '#lib/calendar/quick-entry/present.js';
	import type {
		QuickEntryField,
		ResolvedQuickEntry
	} from '#lib/calendar/quick-entry/index.js';
	import type {
		Calendar,
		RecurrenceRule,
		Reminder
	} from '#lib/calendar/types.js';
	import RepeatMenu from '../RepeatMenu.svelte';
	import ReminderMenu from '../ReminderMenu.svelte';

	/** The quick-add button row: date, time, calendar, type, repeat, reminder, and help. */
	let {
		resolved,
		chips,
		dateLabel,
		timeLabel,
		startZoned,
		anchorDate,
		selectedCalendar,
		kindCalendars,
		reminderValue,
		timeZone,
		allDayReminderTime,
		timeFormat,
		busy,
		busyLabel,
		legendId,
		legendOpen = $bindable(),
		onPickDate,
		onPickTime,
		onPickCalendar,
		onToggleKind,
		onPickRepeat,
		onPickReminder
	}: {
		resolved: ResolvedQuickEntry;
		/** Recognised fields; a button is active when its field has a chip. */
		chips: Chip[];
		dateLabel: string | null;
		timeLabel: string | null;
		startZoned: Temporal.ZonedDateTime | null;
		anchorDate: Temporal.PlainDate;
		selectedCalendar: Calendar | null;
		kindCalendars: Calendar[];
		reminderValue: Reminder[];
		timeZone: string;
		allDayReminderTime: string;
		timeFormat: TimeFormat;
		busy: boolean;
		busyLabel: string;
		legendId: string;
		legendOpen: boolean;
		onPickDate: (value: string) => void;
		onPickTime: (value: string) => void;
		onPickCalendar: (value: string) => void;
		onToggleKind: () => void;
		onPickRepeat: (rule: RecurrenceRule | null) => void;
		onPickReminder: (reminders: { minutes: number }[]) => void;
	} = $props();

	let dateInput = $state<HTMLInputElement | null>(null);
	let timeInput = $state<HTMLInputElement | null>(null);
	const active = $derived<QuickEntryField[]>(chips.map((chip) => chip.field));

	function openPicker(input: HTMLInputElement | null): void {
		if (!input) return;
		try {
			input.showPicker();
		} catch {
			input.focus();
		}
	}
</script>

{#snippet svg(children: import('svelte').Snippet)}
	<svg
		width="16"
		height="16"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.8"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		{@render children()}
	</svg>
{/snippet}

{#snippet dateGlyph()}
	<rect x="3" y="5" width="18" height="16" rx="2" />
	<path d="M3 10h18M8 3v4M16 3v4" />
{/snippet}

{#snippet timeGlyph()}
	<circle cx="12" cy="12" r="9" />
	<path d="M12 7v5l3 2" />
{/snippet}

{#snippet eventGlyph()}
	<rect x="3" y="4" width="18" height="17" rx="2" />
	<path d="M3 9h18" />
	<path d="M8 13h8M8 17h5" />
{/snippet}

{#snippet taskGlyph()}
	<rect x="4" y="4" width="16" height="16" rx="3" />
	<path d="m8 12 3 3 5-6" />
{/snippet}

<div class="tools">
	<div class="buttons" role="group" aria-label="Entry fields">
		<button
			type="button"
			class="tool"
			class:active={active.includes('date')}
			aria-label={`Date${dateLabel ? `: ${dateLabel}` : ''}`}
			title={`Date · ${hints.date}`}
			onclick={() => openPicker(dateInput)}
		>
			{@render svg(dateGlyph)}
			<input
				bind:this={dateInput}
				type="date"
				tabindex="-1"
				aria-hidden="true"
				value={resolved.date?.toString() ?? ''}
				onchange={(event) => onPickDate(event.currentTarget.value)}
			/>
		</button>
		<button
			type="button"
			class="tool"
			class:active={active.includes('time')}
			aria-label={`Time${timeLabel ? `: ${timeLabel}` : ''}`}
			title={`Time · ${hints.time}`}
			onclick={() => openPicker(timeInput)}
		>
			{@render svg(timeGlyph)}
			<input
				bind:this={timeInput}
				type="time"
				tabindex="-1"
				aria-hidden="true"
				value={resolved.startTime?.toString({ smallestUnit: 'minute' }) ?? ''}
				onchange={(event) => onPickTime(event.currentTarget.value)}
			/>
		</button>
		<button
			type="button"
			class="tool calendar-tool"
			class:active={active.includes('calendar')}
			aria-label={`Calendar${selectedCalendar ? `: ${selectedCalendar.name}` : ''}`}
			title={`Calendar · ${hints.calendar}`}
			style:--mark-color={selectedCalendar?.color ?? null}
		>
			<span class="dot" aria-hidden="true"></span>
			<span class="calendar-name">
				{selectedCalendar?.name ?? 'Calendar'}
			</span>
			<select
				class="cover"
				tabindex="-1"
				aria-hidden="true"
				value={resolved.calendarId ?? ''}
				onchange={(event) => onPickCalendar(event.currentTarget.value)}
			>
				{#each kindCalendars as calendar (calendar.id)}
					<option value={calendar.id}>{calendar.name}</option>
				{/each}
			</select>
		</button>
		<button
			type="button"
			class="tool kind"
			class:active={active.includes('kind')}
			aria-label={`Type: ${resolved.kind === 'event' ? 'Event' : 'Task'}. Switch to ${resolved.kind === 'event' ? 'task' : 'event'}`}
			title={`${resolved.kind === 'event' ? 'Event' : 'Task'} · ${hints.kind}`}
			onclick={onToggleKind}
		>
			{#if resolved.kind === 'event'}
				{@render svg(eventGlyph)}
			{:else}
				{@render svg(taskGlyph)}
			{/if}
		</button>
		<RepeatMenu
			value={resolved.recurrenceRule}
			start={anchorDate.toString()}
			{timeZone}
			disabled={busy}
			onChange={onPickRepeat}
		>
			{#snippet icon()}
				<svg
					width="16"
					height="16"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<path d="M17 2l4 4-4 4" />
					<path d="M3 11v-1a4 4 0 0 1 4-4h14" />
					<path d="M7 22l-4-4 4-4" />
					<path d="M21 13v1a4 4 0 0 1-4 4H3" />
				</svg>
			{/snippet}
		</RepeatMenu>
		<ReminderMenu
			value={reminderValue}
			anchor={startZoned
				? startZoned.toPlainDateTime().toString({ smallestUnit: 'minute' })
				: anchorDate.toString()}
			kind={resolved.kind}
			allDay={!startZoned}
			{allDayReminderTime}
			{timeFormat}
			limit={selectedCalendar?.capabilities?.reminderLimitMinutes}
			disabled={busy}
			onChange={onPickReminder}
		>
			{#snippet icon()}
				<svg
					width="16"
					height="16"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" />
					<path d="M10 21a2 2 0 0 0 4 0" />
				</svg>
			{/snippet}
		</ReminderMenu>
	</div>
	<div class="tools-end">
		{#if busy}
			<span class="status" role="status">{busyLabel}</span>
		{/if}
		<button
			type="button"
			class="tool help"
			class:active={legendOpen}
			aria-label="Quick add help"
			aria-expanded={legendOpen}
			aria-controls={legendId}
			title="What can I type?"
			onclick={() => (legendOpen = !legendOpen)}
		>
			?
		</button>
	</div>
</div>

<style>
	.tools {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.tool {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border: 1px solid var(--border);
		border-radius: 999px;
		padding: 0;
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
	}

	.tool:hover,
	.tool:focus-visible {
		border-color: var(--border-strong);
		color: var(--text);
	}

	.tool:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}

	.tool.active {
		border-color: var(--mark-color, var(--accent));
		color: var(--mark-color, var(--accent));
	}

	.tool input,
	.tool select {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		opacity: 0;
		pointer-events: none;
	}

	/* The native select opens on its own; it covers the button so a tap lands on it. */
	.tool select.cover {
		pointer-events: auto;
		cursor: pointer;
	}

	.tool .dot {
		width: 12px;
		height: 12px;
		box-shadow: 0 0 0 2px var(--surface) inset;
	}

	.tool.calendar-tool {
		width: auto;
		max-width: 180px;
		gap: 6px;
		padding: 0 10px 0 8px;
		color: var(--text);
		font: inherit;
		font-size: 12px;
	}

	.calendar-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.tools-end {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.status {
		color: var(--text-muted);
		font-size: 12px;
	}

	.tool.help {
		font-size: 14px;
		font-weight: 600;
	}

	@media (hover: none) {
		.tool {
			width: 36px;
			height: 36px;
		}
	}
</style>
