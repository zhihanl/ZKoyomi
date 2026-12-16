<script lang="ts">
	import ReminderMenu from '../ReminderMenu.svelte';
	import type { TimeFormat } from '#lib/calendar/preferences.js';
	import type {
		Calendar,
		CalendarItem,
		EventAvailability,
		EventVisibility,
		Participant,
		Reminder
	} from '#lib/calendar/types.js';

	/** The Details section of the entry editor: reminder, location, description, participants, and event options. */
	let {
		selectedItem,
		selectedCalendar,
		editorKind,
		editorAllDay,
		editorReminders,
		editorLocation,
		editorDescription,
		editorParticipants,
		editorAvailability,
		editorVisibility,
		reminderAnchor,
		remindersAvailable,
		allDayReminderTime,
		timeFormat,
		onRemindersChange,
		onLocationChange,
		onDescriptionChange,
		onParticipantsChange,
		onAvailabilityChange,
		onVisibilityChange
	}: {
		selectedItem: CalendarItem | null;
		selectedCalendar: Calendar;
		editorKind: 'event' | 'task';
		editorAllDay: boolean;
		editorReminders: Reminder[];
		editorLocation: string;
		editorDescription: string;
		editorParticipants: Participant[];
		editorAvailability: EventAvailability;
		editorVisibility: EventVisibility;
		/** The date-time reminders count back from. */
		reminderAnchor: string;
		remindersAvailable: boolean;
		allDayReminderTime: string;
		timeFormat: TimeFormat;
		onRemindersChange: (value: Reminder[]) => void;
		onLocationChange: (value: string) => void;
		onDescriptionChange: (value: string) => void;
		onParticipantsChange: (value: Participant[]) => void;
		onAvailabilityChange: (value: EventAvailability) => void;
		onVisibilityChange: (value: EventVisibility) => void;
	} = $props();

	/** Google Maps search for the current location, or null when it is empty. */
	const mapsUrl = $derived(
		editorLocation.trim()
			? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(editorLocation.trim())}`
			: null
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
	/** Keeps a textarea one row tall, growing only as far as its content needs. */
	function autoGrow(textarea: HTMLTextAreaElement, value: string) {
		const resize = () => {
			textarea.style.height = 'auto';
			textarea.style.height = `${textarea.scrollHeight}px`;
		};
		// Reading the bound text makes Svelte re-run `update` whenever it changes.
		void value;
		resize();
		textarea.addEventListener('input', resize);
		return {
			update: resize,
			destroy() {
				textarea.removeEventListener('input', resize);
			}
		};
	}
</script>

<section class="field-group detail-group" aria-label="Details">
	{#if selectedCalendar.capabilities?.reminders === 'read-write'}
		<div class="field-row">
			<span class="field-icon" aria-hidden="true">◴</span>
			<span class="visually-hidden">Reminder</span>
			<ReminderMenu
				value={editorReminders}
				anchor={reminderAnchor}
				kind={editorKind}
				allDay={editorAllDay}
				{allDayReminderTime}
				{timeFormat}
				limit={selectedCalendar.capabilities?.reminderLimitMinutes}
				disabled={(selectedItem?.readOnly ?? false) || !remindersAvailable}
				onChange={onRemindersChange}
			/>
		</div>
	{/if}
	{#if selectedCalendar.capabilities?.location === 'read-write'}
		<div class="field-row description-row location-row">
			<span class="field-icon" aria-hidden="true">⌖</span>
			{#if selectedItem?.readOnly}
				<span class="visually-hidden">Location</span>
				{#if mapsUrl}
					<a
						class="location-text"
						href={mapsUrl}
						target="_blank"
						rel="external noopener noreferrer"
						title="Open in Google Maps"
					>
						{editorLocation}
					</a>
				{:else}
					<span class="location-text muted">No location</span>
				{/if}
			{:else}
				<label class="location-field">
					<span class="visually-hidden">Location</span>
					<textarea
						aria-label="Location"
						placeholder="Add location"
						rows="1"
						use:autoGrow={editorLocation}
						value={editorLocation}
						oninput={(event) =>
							onLocationChange(
								event.currentTarget.value.replace(/\r?\n/g, ' ')
							)}
						onkeydown={(event) => {
							// Locations are one line: Enter saves like the other fields.
							if (event.key === 'Enter' && !event.shiftKey) {
								event.preventDefault();
								event.currentTarget.form?.requestSubmit();
							}
						}}></textarea>
				</label>
				{#if mapsUrl}
					<a
						class="maps-link"
						href={mapsUrl}
						target="_blank"
						rel="external noopener noreferrer"
						aria-label="Open in Google Maps"
						title="Open in Google Maps"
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
							<path d="M12 21s-6-5.33-6-10a6 6 0 0 1 12 0c0 4.67-6 10-6 10z" />
							<circle cx="12" cy="11" r="2" />
						</svg>
					</a>
				{/if}
			{/if}
		</div>
	{/if}
	{#if selectedCalendar.capabilities?.description === 'read-write'}
		<label class="field-row description-row">
			<span class="field-icon" aria-hidden="true">≡</span>
			<span class="visually-hidden">Description</span>
			<textarea
				aria-label="Description"
				placeholder="Add description"
				rows="1"
				use:autoGrow={editorDescription}
				value={editorDescription}
				oninput={(event) => onDescriptionChange(event.currentTarget.value)}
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
				rows="1"
				use:autoGrow={editorParticipants
					.map((participant) => participant.email)
					.join(', ')}
				value={editorParticipants
					.map((participant) => participant.email)
					.join(', ')}
				oninput={(event) => changeParticipants(event.currentTarget.value)}
				disabled={selectedItem?.readOnly ?? false}></textarea>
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
					onAvailabilityChange(event.currentTarget.value as EventAvailability)}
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
					onVisibilityChange(event.currentTarget.value as EventVisibility)}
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

<style>
	.description-row {
		align-items: flex-start;
	}

	.description-row .field-icon {
		min-height: 30px;
	}

	.description-row textarea {
		width: 100%;
		box-sizing: border-box;
		min-height: 30px;
		max-height: 40dvh;
		resize: none;
		overflow: hidden;
		border: 0;
		border-radius: 4px;
		padding: 6px;
		background: transparent;
		color: var(--text);
		font: inherit;
		line-height: 18px;
	}

	.location-row {
		gap: var(--field-gap);
	}

	.location-field {
		display: flex;
		min-width: 0;
		flex: 1;
	}

	.location-text {
		min-width: 0;
		flex: 1;
		padding: var(--field-padding);
		color: var(--text);
		line-height: 18px;
		overflow-wrap: anywhere;
	}

	.location-text.muted {
		color: var(--text-muted);
	}

	a.location-text {
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	.maps-link {
		display: inline-flex;
		width: 28px;
		height: 28px;
		flex: 0 0 28px;
		align-items: center;
		justify-content: center;
		border-radius: 4px;
		color: var(--text-muted);
	}

	.maps-link:hover {
		background: var(--surface);
		color: var(--accent);
	}

	.maps-link:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.description-row textarea:focus {
		background: var(--surface);
		outline: 2px solid var(--accent);
	}
</style>
