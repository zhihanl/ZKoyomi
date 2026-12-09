<script lang="ts">
	import { onMount, tick } from 'svelte';
	import {
		editableRecurrence,
		isRecurring,
		recurrenceSummary
	} from '#lib/calendar/recurrence.js';
	import RepeatMenu from './RepeatMenu.svelte';
	import RepeatIcon from './RepeatIcon.svelte';
	import type {
		Calendar,
		CalendarItem,
		EventAvailability,
		EventVisibility,
		RecurrenceRule,
		Reminder,
		Participant
	} from '#lib/calendar/types.js';

	let {
		open,
		selectedItem,
		anchor,
		calendars,
		editorTitle,
		editorLocation,
		editorDescription,
		editorAvailability,
		editorVisibility,
		editorTimeZone,
		editorRecurrence,
		editorReminders,
		editorParticipants,
		editorKind,
		editorCalendarId,
		editorAllDay,
		editorNoDate,
		editorStart,
		editorEnd,
		editorCompleted,
		editorError,
		onClose,
		onSave,
		onDelete,
		onTitleChange,
		onLocationChange,
		onDescriptionChange,
		onAvailabilityChange,
		onVisibilityChange,
		onTimeZoneChange,
		onRecurrenceChange,
		onRemindersChange,
		onParticipantsChange,
		onKindChange,
		onCalendarChange,
		onAllDayChange,
		onNoDateChange,
		onStartChange,
		onEndChange,
		onCompletedChange
	}: {
		open: boolean;
		selectedItem: CalendarItem | null;
		anchor: HTMLElement | null;
		calendars: Calendar[];
		editorTitle: string;
		editorLocation: string;
		editorDescription: string;
		editorAvailability: EventAvailability;
		editorVisibility: EventVisibility;
		editorTimeZone: string;
		editorRecurrence: RecurrenceRule | null;
		editorReminders: Reminder[];
		editorParticipants: Participant[];
		editorKind: 'event' | 'task';
		editorCalendarId: string;
		editorAllDay: boolean;
		editorNoDate: boolean;
		editorStart: string;
		editorEnd: string;
		editorCompleted: boolean;
		editorError: string | null;
		onClose: () => void;
		onSave: () => Promise<void>;
		onDelete: () => Promise<void>;
		onTitleChange: (value: string) => void;
		onLocationChange: (value: string) => void;
		onDescriptionChange: (value: string) => void;
		onAvailabilityChange: (value: EventAvailability) => void;
		onVisibilityChange: (value: EventVisibility) => void;
		onTimeZoneChange: (value: string) => void;
		onRecurrenceChange: (value: RecurrenceRule | null) => void;
		onRemindersChange: (value: Reminder[]) => void;
		onParticipantsChange: (value: Participant[]) => void;
		onKindChange: (value: 'event' | 'task') => void;
		onCalendarChange: (value: string) => void;
		onAllDayChange: (value: boolean) => void;
		onNoDateChange: (value: boolean) => void;
		onStartChange: (value: string) => void;
		onEndChange: (value: string) => void;
		onCompletedChange: (value: boolean) => void;
	} = $props();

	const selectedCalendar = $derived(
		calendars.find((calendar) => calendar.id === editorCalendarId) ?? null
	);
	const completingOccurrence = $derived(
		Boolean(
			selectedItem?.task &&
			selectedItem.task.status !== 'COMPLETED' &&
			editorCompleted &&
			isRecurring(selectedItem)
		)
	);
	const timeZones = $derived(
		[
			editorTimeZone,
			'UTC',
			...(typeof Intl.supportedValuesOf === 'function'
				? Intl.supportedValuesOf('timeZone')
				: [])
		].filter((value, index, values) => values.indexOf(value) === index)
	);
	function changeParticipants(value: string): void {
		onParticipantsChange(
			value
				.split(/[,\n]/)
				.map((email) => email.trim())
				.filter(Boolean)
				.map((email) => ({ email }))
		);
	}
	let panelElement = $state<HTMLElement | null>(null);
	let titleInput = $state<HTMLInputElement | null>(null);
	let position = $state<{
		top: number;
		left: number;
		mode: 'anchored' | 'fallback';
	}>({ top: 16, left: 16, mode: 'fallback' });
	let returnFocus: HTMLElement | null = null;

	function visibleAnchorBounds(element: HTMLElement | null): DOMRect | null {
		if (!element?.isConnected || element.getClientRects().length === 0)
			return null;
		const bounds = element.getBoundingClientRect();
		let top = Math.max(0, bounds.top);
		let right = Math.min(window.innerWidth, bounds.right);
		let bottom = Math.min(window.innerHeight, bounds.bottom);
		let left = Math.max(0, bounds.left);
		const scrollContainer = element.closest<HTMLElement>('.time-scroll');
		if (scrollContainer) {
			const scrollBounds = scrollContainer.getBoundingClientRect();
			top = Math.max(top, scrollBounds.top + scrollContainer.clientTop);
			bottom = Math.min(
				bottom,
				scrollBounds.top +
					scrollContainer.clientTop +
					scrollContainer.clientHeight
			);
			left = Math.max(left, scrollBounds.left + scrollContainer.clientLeft);
			right = Math.min(
				right,
				scrollBounds.left +
					scrollContainer.clientLeft +
					scrollContainer.clientWidth
			);
		}
		return right > left && bottom > top
			? new DOMRect(left, top, right - left, bottom - top)
			: null;
	}

	function positionPanel(): void {
		if (!panelElement || !open) return;
		const draftAnchor = document.querySelector<HTMLElement>(
			'[data-draft-preview]'
		);
		const anchorBounds = visibleAnchorBounds(draftAnchor ?? anchor);
		const panelBounds = panelElement.getBoundingClientRect();
		const margin = 12;
		const gap = 12;
		let mode: 'anchored' | 'fallback' = 'fallback';
		let left = (window.innerWidth - panelBounds.width) / 2;
		let top = (window.innerHeight - panelBounds.height) / 2;
		if (anchorBounds) {
			const rightFits =
				anchorBounds.right + gap + panelBounds.width <=
				window.innerWidth - margin;
			const leftFits = anchorBounds.left - gap - panelBounds.width >= margin;
			if (rightFits) {
				mode = 'anchored';
				left = anchorBounds.right + gap;
				top = anchorBounds.top;
			} else if (leftFits) {
				mode = 'anchored';
				left = anchorBounds.left - panelBounds.width - gap;
				top = anchorBounds.top;
			}
		}
		left = Math.max(
			margin,
			Math.min(left, window.innerWidth - panelBounds.width - margin)
		);
		position = {
			mode,
			left,
			top: Math.max(
				margin,
				Math.min(top, window.innerHeight - panelBounds.height - margin)
			)
		};
	}

	onMount(() => {
		const updatePosition = () => positionPanel();
		window.addEventListener('resize', updatePosition);
		window.addEventListener('scroll', updatePosition, true);
		return () => {
			window.removeEventListener('resize', updatePosition);
			window.removeEventListener('scroll', updatePosition, true);
		};
	});

	$effect(() => {
		if (!open) return;
		returnFocus =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		void tick().then(() => {
			positionPanel();
			titleInput?.focus();
		});
		const onPointerDown = (event: PointerEvent) => {
			if (
				event.target instanceof Node &&
				!(event.target instanceof Element && event.target.closest('dialog')) &&
				!panelElement?.contains(event.target)
			) {
				onClose();
			}
		};
		document.addEventListener('pointerdown', onPointerDown);
		return () => {
			document.removeEventListener('pointerdown', onPointerDown);
			const target = returnFocus;
			if (target?.isConnected) void tick().then(() => target.focus());
		};
	});

	$effect(() => {
		if (!open) return;
		const previewInputs = [editorStart, editorEnd, editorAllDay, editorNoDate];
		void previewInputs;
		void tick().then(positionPanel);
	});

	$effect(() => {
		if (!open || !panelElement) return;
		const observer = new ResizeObserver(positionPanel);
		observer.observe(panelElement);
		if (anchor) observer.observe(anchor);
		const draftAnchor = document.querySelector<HTMLElement>(
			'[data-draft-preview]'
		);
		if (draftAnchor) observer.observe(draftAnchor);
		return () => observer.disconnect();
	});
</script>

{#if open}
	<aside
		bind:this={panelElement}
		class="entry-panel"
		data-position-mode={position.mode}
		style={`top:${position.top}px; left:${position.left}px`}
		aria-label="Entry editor"
	>
		<form
			onsubmit={(event) => {
				event.preventDefault();
				void onSave();
			}}
		>
			<header class="entry-header">
				<div class="calendar-choice">
					<span
						class="calendar-dot"
						style:--calendar-color={calendars.find(
							(calendar) => calendar.id === editorCalendarId
						)?.color ?? 'var(--accent)'}
					></span>
					<label class="visually-hidden" for="entry-calendar">Calendar</label>
					<select
						id="entry-calendar"
						aria-label={`Calendar ${calendars.find((calendar) => calendar.id === editorCalendarId)?.name ?? ''}`}
						value={editorCalendarId}
						onchange={(event) => onCalendarChange(event.currentTarget.value)}
						disabled={selectedItem?.readOnly ?? false}
					>
						{#each calendars.filter((calendar) => (calendar.id === selectedItem?.calendarId || !calendar.readOnly) && (editorKind === 'event' ? calendar.supports.events : calendar.supports.tasks)) as calendar (calendar.id)}
							<option value={calendar.id}>{calendar.name}</option>
						{/each}
					</select>
				</div>
				<div class="header-actions">
					{#if !selectedItem}
						<label class="visually-hidden" for="entry-kind">Type</label>
						<select
							id="entry-kind"
							aria-label="Type"
							value={editorKind}
							onchange={(event) =>
								onKindChange(event.currentTarget.value as 'event' | 'task')}
						>
							<option value="event">Event</option>
							<option value="task">Task</option>
						</select>
					{:else}
						<span class="entry-kind">
							{editorKind === 'event' ? 'Event' : 'Task'}
						</span>
					{/if}
					<button
						type="button"
						class="icon-button"
						aria-label="Close entry editor"
						onclick={onClose}
					>
						×
					</button>
				</div>
			</header>

			<label class="title-field">
				<span class="visually-hidden">Title</span>
				<input
					bind:this={titleInput}
					aria-label="Title"
					placeholder="Add title"
					value={editorTitle}
					oninput={(event) => onTitleChange(event.currentTarget.value)}
					disabled={selectedItem?.readOnly ?? false}
				/>
			</label>

			<section class="field-group" aria-label="Schedule">
				{#if editorKind === 'task'}
					<label class="field-row checkbox-row">
						<span class="field-icon" aria-hidden="true">∅</span>
						<input
							type="checkbox"
							checked={editorNoDate}
							disabled={(selectedItem?.readOnly ?? false) ||
								(selectedItem?.recurrence ?? null) !== null ||
								editorRecurrence !== null}
							onchange={(event) => onNoDateChange(event.currentTarget.checked)}
						/>
						<span>No date</span>
					</label>
				{/if}
				{#if !editorNoDate || editorKind !== 'task'}
					<label class="field-row">
						<span class="field-icon" aria-hidden="true">◷</span>
						<span class="visually-hidden">Starts</span>
						<input
							aria-label="Starts"
							type={editorAllDay ? 'date' : 'datetime-local'}
							value={editorStart}
							oninput={(event) => onStartChange(event.currentTarget.value)}
							disabled={selectedItem?.readOnly ?? false}
						/>
					</label>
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
							disabled={selectedItem?.readOnly ?? false}
						/>
					</label>
					<label class="field-row checkbox-row">
						<span class="field-icon" aria-hidden="true">▦</span>
						<input
							type="checkbox"
							checked={editorAllDay}
							disabled={selectedItem?.readOnly ?? false}
							onchange={(event) => onAllDayChange(event.currentTarget.checked)}
						/>
						<span>All day</span>
					</label>
				{/if}
				{#if !editorAllDay && !(editorNoDate && editorKind === 'task') && selectedCalendar?.capabilities?.timeZone === 'read-write'}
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
				{#if !completingOccurrence && ((selectedItem && isRecurring(selectedItem)) || (editorRecurrence && (editorRecurrence.frequency !== 'none' || editorRecurrence.custom)))}
					<p class="field-row recurrence-summary">
						<span aria-hidden="true"><RepeatIcon /></span>
						{recurrenceSummary(
							editableRecurrence(editorRecurrence, editorTimeZone) ??
								editorRecurrence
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
								(editorKind === 'task' && editorNoDate)}
						/>
					</div>
				{/if}
				{#if editorKind === 'task' && (selectedItem?.task || !selectedItem)}
					<label class="field-row checkbox-row">
						<span class="field-icon" aria-hidden="true">✓</span>
						<input
							type="checkbox"
							checked={editorCompleted}
							aria-describedby={completingOccurrence
								? 'completion-hint'
								: undefined}
							onchange={(event) =>
								onCompletedChange(event.currentTarget.checked)}
							disabled={selectedItem?.readOnly ?? false}
						/>
						<span>Completed</span>
					</label>
					{#if completingOccurrence}
						<p id="completion-hint" class="completion-hint">
							On save, this becomes an independent completed task. Other edits
							apply only to this task, not the series.
						</p>
					{/if}
				{/if}
			</section>

			{#if selectedCalendar?.capabilities?.location === 'read-write' || selectedCalendar?.capabilities?.description === 'read-write' || selectedCalendar?.capabilities?.participants === 'read-write' || selectedCalendar?.capabilities?.reminders === 'read-write' || (editorKind === 'event' && (selectedCalendar?.capabilities?.availability === 'read-write' || selectedCalendar?.capabilities?.visibility === 'read-write'))}
				<section class="field-group detail-group" aria-label="Details">
					{#if selectedCalendar.capabilities?.location === 'read-write'}
						<label class="field-row">
							<span class="field-icon" aria-hidden="true">⌖</span>
							<span class="visually-hidden">Location</span>
							<input
								aria-label="Location"
								placeholder="Add location"
								value={editorLocation}
								oninput={(event) => onLocationChange(event.currentTarget.value)}
								disabled={selectedItem?.readOnly ?? false}
							/>
						</label>
					{/if}
					{#if selectedCalendar.capabilities?.description === 'read-write'}
						<label class="field-row description-row">
							<span class="field-icon" aria-hidden="true">≡</span>
							<span class="visually-hidden">Description</span>
							<textarea
								aria-label="Description"
								placeholder="Add description"
								value={editorDescription}
								oninput={(event) =>
									onDescriptionChange(event.currentTarget.value)}
								disabled={selectedItem?.readOnly ?? false}></textarea>
						</label>
					{/if}
					{#if selectedCalendar.capabilities?.participants === 'read-write' && editorKind === 'event'}
						<label class="field-row description-row">
							<span class="field-icon" aria-hidden="true">♧</span>
							<span class="visually-hidden">Participants</span>
							<textarea
								aria-label="Participants"
								placeholder="Participant emails, separated by commas"
								value={editorParticipants
									.map((participant) => participant.email)
									.join(', ')}
								oninput={(event) =>
									changeParticipants(event.currentTarget.value)}
								disabled={selectedItem?.readOnly ?? false}></textarea>
						</label>
					{/if}
					{#if selectedCalendar.capabilities?.reminders === 'read-write'}
						<label class="field-row">
							<span class="field-icon" aria-hidden="true">◴</span>
							<span class="visually-hidden">Reminder</span>
							<select
								aria-label="Reminder"
								value={String(editorReminders[0]?.minutes ?? '')}
								onchange={(event) =>
									onRemindersChange(
										event.currentTarget.value
											? [
													{
														method: 'popup',
														minutes: Number(event.currentTarget.value)
													}
												]
											: []
									)}
								disabled={selectedItem?.readOnly ?? false}
							>
								<option value="">No reminder</option>
								<option value="10">10 minutes before</option>
								<option value="15">15 minutes before</option>
								<option value="30">30 minutes before</option>
								<option value="60">1 hour before</option>
							</select>
						</label>
					{/if}
					{#if editorKind === 'event' && selectedCalendar.capabilities?.availability === 'read-write'}
						<label class="field-row">
							<span class="field-icon" aria-hidden="true">◉</span>
							<span class="visually-hidden">Availability</span>
							<select
								aria-label="Availability"
								value={editorAvailability}
								onchange={(event) =>
									onAvailabilityChange(
										event.currentTarget.value as EventAvailability
									)}
								disabled={selectedItem?.readOnly ?? false}
							>
								<option value="busy">Busy</option>
								<option value="free">Free</option>
							</select>
						</label>
					{/if}
					{#if editorKind === 'event' && selectedCalendar.capabilities?.visibility === 'read-write'}
						<label class="field-row">
							<span class="field-icon" aria-hidden="true">◉</span>
							<span class="visually-hidden">Visibility</span>
							<select
								aria-label="Visibility"
								value={editorVisibility}
								onchange={(event) =>
									onVisibilityChange(
										event.currentTarget.value as EventVisibility
									)}
								disabled={selectedItem?.readOnly ?? false}
							>
								<option value="default">Default</option>
								<option value="public">Public</option>
								<option value="private">Private</option>
								<option value="confidential">Confidential</option>
							</select>
						</label>
					{/if}
				</section>
			{/if}

			{#if editorError}
				<p class="inline-error" role="alert">{editorError}</p>
			{/if}
			<footer class="entry-actions">
				{#if selectedItem && !selectedItem.readOnly}
					<button
						type="button"
						class="delete-button"
						onclick={() => void onDelete()}
					>
						Delete entry
					</button>
				{/if}
				<button
					type="submit"
					class="save-button"
					disabled={selectedItem?.readOnly ?? false}
				>
					Save
				</button>
			</footer>
		</form>
	</aside>
{/if}

<style>
	button,
	input,
	select {
		color: inherit;
		font: inherit;
	}

	.entry-panel {
		position: fixed;
		z-index: 9;
		width: min(300px, calc(100vw - 24px));
		max-height: min(620px, calc(100vh - 24px));
		overflow: auto;
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 10px 12px 8px;
		background: var(--surface-raised);
		box-shadow: 0 12px 40px rgb(0 0 0 / 22%);
		font-size: 13px;
	}

	.entry-header,
	.calendar-choice,
	.header-actions,
	.entry-actions {
		display: flex;
		align-items: center;
	}

	.entry-header {
		justify-content: space-between;
		gap: 10px;
	}

	.calendar-choice {
		min-width: 0;
		gap: 8px;
	}

	.calendar-choice select,
	.header-actions select {
		max-width: 230px;
		border: 0;
		background: transparent;
		font-size: 12px;
	}

	.calendar-choice select {
		min-width: 0;
		font-weight: 600;
	}

	.header-actions {
		gap: 8px;
	}

	.entry-kind {
		color: var(--text-muted);
		font-size: 12px;
	}

	.calendar-dot {
		width: 10px;
		height: 10px;
		flex: 0 0 auto;
		border-radius: 50%;
		background: var(--calendar-color);
	}

	.icon-button {
		width: 28px;
		height: 28px;
		border: 0;
		border-radius: var(--radius-small);
		background: transparent;
		cursor: pointer;
		font-size: 20px;
		line-height: 1;
	}

	.title-field {
		display: block;
		margin: 8px 0 6px;
		padding: 0 0 6px 29px;
		border-bottom: 1px solid var(--border);
	}

	.title-field input {
		width: 100%;
		border: 0;
		outline: 0;
		background: transparent;
		font-size: 18px;
		font-weight: 500;
	}

	.title-field input::placeholder {
		color: var(--text-muted);
	}

	.field-group {
		display: flex;
		flex-direction: column;
		gap: 2px;
		border-bottom: 1px solid var(--border);
		padding: 2px 0 6px;
	}

	.field-row {
		display: flex;
		min-height: 30px;
		align-items: center;
		gap: 10px;
		color: var(--text-muted);
		font-size: 12px;
	}

	.field-icon {
		width: 19px;
		flex: 0 0 19px;
		color: var(--text-muted);
		font-size: 15px;
		text-align: center;
	}

	.field-row input:not([type='checkbox']) {
		min-width: 0;
		border: 0;
		border-radius: 4px;
		padding: 6px;
		background: transparent;
		color: var(--text);
	}

	.field-row select {
		min-width: 0;
		border: 0;
		border-radius: 4px;
		padding: 6px;
		background: transparent;
		color: var(--text);
	}

	.description-row {
		align-items: flex-start;
	}

	.description-row .field-icon {
		padding-top: 6px;
	}

	.description-row textarea {
		width: 100%;
		min-height: 48px;
		resize: vertical;
		border: 0;
		border-radius: 4px;
		padding: 6px;
		background: transparent;
		color: var(--text);
		font: inherit;
	}

	.description-row textarea:focus {
		background: var(--surface);
		outline: 2px solid var(--accent);
	}

	.field-row input:not([type='checkbox']):focus {
		background: var(--surface);
		outline: 2px solid var(--accent);
	}

	.field-row select:focus {
		background: var(--surface);
		outline: 2px solid var(--accent);
	}

	.checkbox-row {
		color: var(--text);
	}

	.checkbox-row input {
		accent-color: var(--accent);
	}

	.completion-hint {
		margin: 4px 0;
		padding-left: 29px;
		color: var(--text-muted);
		font-size: 12px;
		line-height: 1.4;
	}

	.inline-error {
		padding: 8px 12px;
		color: var(--danger);
		font-size: 12px;
	}

	.entry-actions {
		position: sticky;
		z-index: 2;
		bottom: -8px;
		justify-content: space-between;
		gap: 10px;
		border-top: 1px solid var(--border);
		padding-top: 10px;
		padding-bottom: 2px;
		background: var(--surface-raised);
	}

	.save-button,
	.delete-button {
		border-radius: var(--radius-small);
		padding: 6px 12px;
		cursor: pointer;
	}

	.save-button {
		margin-left: auto;
		border: 0;
		background: var(--accent);
		color: var(--accent-foreground);
	}

	.save-button:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	.delete-button {
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--danger);
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		clip-path: inset(50%);
	}

	@media (max-width: 640px) {
		.entry-panel {
			position: fixed;
			top: auto !important;
			right: 12px;
			bottom: 12px;
			left: 12px !important;
			width: auto;
			max-height: min(75vh, 620px);
			padding: 12px 14px 10px;
		}
	}
</style>
