<script lang="ts">
	import {
		editableRecurrence,
		isRecurring,
		recurrenceSummary
	} from '#lib/calendar/recurrence.js';
	import RepeatMenu from '../RepeatMenu.svelte';
	import RepeatIcon from '../RepeatIcon.svelte';
	import type {
		Calendar,
		CalendarItem,
		RecurrenceRule
	} from '#lib/calendar/types.js';

	/** The Schedule section of the entry editor: dates, time zone, repeat, and completion. */
	let {
		selectedItem,
		selectedCalendar,
		editorKind,
		editorAllDay,
		editorStart,
		editorEnd,
		editorTimeZone,
		editorRecurrence,
		editorCompleted,
		undated,
		completingOccurrence,
		onAllDayChange,
		onStartChange,
		onEndChange,
		onTimeZoneChange,
		onRecurrenceChange,
		onCompletedChange
	}: {
		selectedItem: CalendarItem | null;
		selectedCalendar: Calendar | null;
		editorKind: 'event' | 'task';
		editorAllDay: boolean;
		editorStart: string;
		editorEnd: string;
		editorTimeZone: string;
		editorRecurrence: RecurrenceRule | null;
		editorCompleted: boolean;
		/** A task whose Starts field is empty has no date. */
		undated: boolean;
		/** Saving marks one occurrence of a recurring task complete. */
		completingOccurrence: boolean;
		onAllDayChange: (value: boolean) => void;
		onStartChange: (value: string) => void;
		onEndChange: (value: string) => void;
		onTimeZoneChange: (value: string) => void;
		onRecurrenceChange: (value: RecurrenceRule | null) => void;
		onCompletedChange: (value: boolean) => void;
	} = $props();

	const timeZones = $derived(
		[
			editorTimeZone,
			'UTC',
			...(typeof Intl.supportedValuesOf === 'function'
				? Intl.supportedValuesOf('timeZone')
				: [])
		].filter((value, index, values) => values.indexOf(value) === index)
	);
</script>

<section class="field-group" aria-label="Schedule">
	<div class="field-row">
		<span class="field-icon" aria-hidden="true">◷</span>
		<span class="visually-hidden">Starts</span>
		<input
			aria-label="Starts"
			type={editorAllDay ? 'date' : 'datetime-local'}
			value={editorStart}
			oninput={(event) => onStartChange(event.currentTarget.value)}
			disabled={selectedItem?.readOnly ?? false}
		/>
		<button
			type="button"
			class="all-day-toggle"
			aria-label="All day"
			aria-pressed={editorAllDay}
			title={editorAllDay ? 'All day (on)' : 'All day'}
			disabled={selectedItem?.readOnly ?? false}
			onclick={() => onAllDayChange(!editorAllDay)}
		>
			<svg
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<circle cx="12" cy="12" r="4" />
				<path
					d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
				/>
			</svg>
		</button>
	</div>
	<label class="field-row">
		<span class="field-icon" aria-hidden="true">↦</span>
		<span class="visually-hidden">
			Ends {editorAllDay ? '(exclusive)' : ''}
		</span>
		<input
			aria-label={`Ends${editorAllDay ? ' (exclusive)' : ''}`}
			type={editorAllDay ? 'date' : 'datetime-local'}
			value={editorEnd}
			oninput={(event) => onEndChange(event.currentTarget.value)}
			disabled={(selectedItem?.readOnly ?? false) || undated}
		/>
	</label>
	{#if !editorAllDay && !undated && selectedCalendar?.capabilities?.timeZone === 'read-write'}
		<label class="field-row">
			<span class="field-icon" aria-hidden="true">◎</span>
			<span class="visually-hidden">Time zone</span>
			<select
				aria-label="Time zone"
				value={editorTimeZone}
				onchange={(event) => onTimeZoneChange(event.currentTarget.value)}
				disabled={selectedItem?.readOnly ?? false}
			>
				{#each timeZones as zone (zone)}
					<option value={zone}>{zone}</option>
				{/each}
			</select>
		</label>
	{/if}
	{#if !completingOccurrence && selectedCalendar?.capabilities?.recurrence !== 'read-write' && ((selectedItem && isRecurring(selectedItem)) || (editorRecurrence && (editorRecurrence.frequency !== 'none' || editorRecurrence.custom)))}
		<p class="field-row recurrence-summary">
			<span class="field-icon" aria-hidden="true"><RepeatIcon /></span>
			{recurrenceSummary(
				editableRecurrence(editorRecurrence, editorTimeZone) ?? editorRecurrence
			)}
		</p>
	{/if}
	{#if selectedCalendar?.capabilities?.recurrence === 'read-write'}
		<div class="field-row">
			<span class="field-icon" aria-hidden="true"><RepeatIcon /></span>
			<span class="visually-hidden">Repeat</span>
			<RepeatMenu
				value={completingOccurrence ? null : editorRecurrence}
				start={editorStart}
				timeZone={editorTimeZone}
				onChange={onRecurrenceChange}
				disabled={(selectedItem?.readOnly ?? false) ||
					completingOccurrence ||
					undated}
			/>
		</div>
	{/if}
	{#if editorKind === 'task' && (selectedItem?.task || !selectedItem)}
		<label class="field-row checkbox-row">
			<span class="field-icon" aria-hidden="true">✓</span>
			<input
				type="checkbox"
				checked={editorCompleted}
				aria-describedby={completingOccurrence ? 'completion-hint' : undefined}
				onchange={(event) => onCompletedChange(event.currentTarget.checked)}
				disabled={selectedItem?.readOnly ?? false}
			/>
			<span>Completed</span>
		</label>
		{#if completingOccurrence}
			<p id="completion-hint" class="completion-hint">
				On save, this becomes an independent completed task. Other edits apply
				only to this task, not the series.
			</p>
		{/if}
	{/if}
</section>

<style>
	.checkbox-row {
		color: var(--text);
	}

	.checkbox-row input {
		margin: 0 0 0 6px;
		accent-color: var(--accent);
	}

	.recurrence-summary {
		margin: 0;
		padding-left: 6px;
		color: var(--text);
	}

	.all-day-toggle {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		flex: 0 0 28px;
		margin-left: auto;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
	}

	.all-day-toggle:hover:not(:disabled) {
		background: var(--surface);
	}

	.all-day-toggle[aria-pressed='true'] {
		background: color-mix(in srgb, var(--accent) 20%, transparent);
		color: var(--accent);
	}

	.all-day-toggle:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.all-day-toggle:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	.completion-hint {
		margin: 4px 0;
		padding-left: 29px;
		color: var(--text-muted);
		font-size: 12px;
		line-height: 1.4;
	}
</style>
