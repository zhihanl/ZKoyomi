<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { isRecurring } from '#lib/calendar/recurrence.js';
	import DetailFields from './entry-panel/DetailFields.svelte';
	import RawData from './entry-panel/RawData.svelte';
	import RsvpRow from './entry-panel/RsvpRow.svelte';
	import ScheduleFields from './entry-panel/ScheduleFields.svelte';
	import type { TimeFormat } from '#lib/calendar/preferences.js';
	import type {
		Calendar,
		CalendarItem,
		EventAvailability,
		EventVisibility,
		InvitationResponse,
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
		editorStart,
		editorEnd,
		editorCompleted,
		editorError,
		allDayReminderTime,
		timeFormat,
		showSource = false,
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
		onStartChange,
		onEndChange,
		onCompletedChange,
		onRespond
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
		editorStart: string;
		editorEnd: string;
		editorCompleted: boolean;
		editorError: string | null;
		allDayReminderTime: string;
		timeFormat: TimeFormat;
		/** Offers the provider's stored data for saved entries (a debugging preference). */
		showSource?: boolean;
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
		onStartChange: (value: string) => void;
		onEndChange: (value: string) => void;
		onCompletedChange: (value: boolean) => void;
		onRespond: (response: InvitationResponse) => Promise<void>;
	} = $props();

	const selectedCalendar = $derived(
		calendars.find((calendar) => calendar.id === editorCalendarId) ?? null
	);
	/** A task whose Starts field is empty has no date. */
	const undated = $derived(editorKind === 'task' && editorStart === '');
	/** The signed-in account's own attendee entry on a Google invitation. */
	const selfParticipant = $derived(
		editorKind === 'event'
			? (selectedItem?.participants?.find((entry) => entry.self) ?? null)
			: null
	);
	// Reminders count back from the start, or from a due-only task's due time.
	const reminderAnchor = $derived.by(() => {
		if (
			editorKind === 'task' &&
			!editorAllDay &&
			selectedItem?.task?.timing === 'due-only'
		)
			return editorEnd;
		return editorAllDay ? editorStart.slice(0, 10) : editorStart;
	});
	const remindersAvailable = $derived(
		selectedCalendar?.capabilities?.reminders === 'read-write' && !undated
	);
	const completingOccurrence = $derived(
		Boolean(
			selectedItem?.task &&
			selectedItem.task.status !== 'COMPLETED' &&
			editorCompleted &&
			isRecurring(selectedItem)
		)
	);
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
		const previewInputs = [editorStart, editorEnd, editorAllDay];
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

			<ScheduleFields
				{selectedItem}
				{selectedCalendar}
				{editorKind}
				{editorAllDay}
				{editorStart}
				{editorEnd}
				{editorTimeZone}
				{editorRecurrence}
				{editorCompleted}
				{undated}
				{completingOccurrence}
				{onAllDayChange}
				{onStartChange}
				{onEndChange}
				{onTimeZoneChange}
				{onRecurrenceChange}
				{onCompletedChange}
			/>

			{#if selectedCalendar?.capabilities?.location === 'read-write' || selectedCalendar?.capabilities?.description === 'read-write' || selectedCalendar?.capabilities?.participants === 'read-write' || selectedCalendar?.capabilities?.reminders === 'read-write' || (editorKind === 'event' && (selectedCalendar?.capabilities?.availability === 'read-write' || selectedCalendar?.capabilities?.visibility === 'read-write'))}
				<DetailFields
					{selectedItem}
					{selectedCalendar}
					{editorKind}
					{editorAllDay}
					{editorReminders}
					{editorLocation}
					{editorDescription}
					{editorParticipants}
					{editorAvailability}
					{editorVisibility}
					{reminderAnchor}
					{remindersAvailable}
					{allDayReminderTime}
					{timeFormat}
					{onRemindersChange}
					{onLocationChange}
					{onDescriptionChange}
					{onParticipantsChange}
					{onAvailabilityChange}
					{onVisibilityChange}
				/>
			{/if}

			{#if selfParticipant}
				<RsvpRow {selfParticipant} {onRespond} />
			{/if}

			{#if showSource && selectedItem}
				<RawData {selectedItem} />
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
	.entry-panel {
		--field-icon-width: 19px;
		--field-gap: 10px;
		--field-padding: 6px;
		position: fixed;
		z-index: 9;
		width: min(300px, calc(100vw - 24px));
		max-height: min(620px, calc(100vh - 24px));
		overflow: auto;
		overscroll-behavior: none;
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
		/* Text starts where the field inputs' text starts: icon column, gap, input padding. */
		padding: 0 0 6px
			calc(var(--field-icon-width) + var(--field-gap) + var(--field-padding));
		border-bottom: 1px solid var(--border);
	}

	.title-field input {
		width: 100%;
		border: 0;
		outline: 0;
		padding: 0;
		background: transparent;
		font-size: 18px;
		font-weight: 500;
	}

	.title-field input::placeholder {
		color: var(--text-muted);
	}

	.inline-error {
		padding: 8px 12px;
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
