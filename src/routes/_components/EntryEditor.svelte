<script lang="ts">
	import EntryPanel from './EntryPanel.svelte';
	import RecurrenceDialog from './RecurrenceDialog.svelte';
	import type { createEditorState } from '#lib/calendar/editor-state.svelte.js';
	import type { GeneralPreferences } from '#lib/calendar/preferences.js';
	import type { Calendar } from '#lib/calendar/types.js';

	/**
	 * Binds the entry editor state to the floating panel and the recurrence
	 * scope dialog, so the shell only supplies the state, calendars, and the
	 * delete action.
	 */
	let {
		editor,
		calendars,
		preferences,
		onDelete
	}: {
		editor: ReturnType<typeof createEditorState>;
		calendars: Calendar[];
		preferences: GeneralPreferences;
		onDelete: () => Promise<void>;
	} = $props();

	/** Only calendars from the open item's source can receive it. */
	const editorCalendars = $derived.by(() => {
		const selectedCalendarId = editor.selectedItem?.calendarId;
		const itemCalendar = selectedCalendarId
			? calendars.find((calendar) => calendar.id === selectedCalendarId)
			: null;
		return calendars.filter((calendar) =>
			itemCalendar ? calendar.sourceId === itemCalendar.sourceId : true
		);
	});
</script>

{#if editor.scopeDialog}
	<RecurrenceDialog
		{...editor.scopeDialog}
		onChoose={editor.finishRecurrenceScope}
	/>
{/if}

<EntryPanel
	open={editor.editorOpen}
	selectedItem={editor.selectedItem}
	anchor={editor.editorAnchor}
	calendars={editorCalendars}
	editorTitle={editor.draft.title}
	editorLocation={editor.draft.location}
	editorDescription={editor.draft.description}
	editorAvailability={editor.draft.availability}
	editorVisibility={editor.draft.visibility}
	editorTimeZone={editor.draft.timeZone}
	editorRecurrence={editor.draft.recurrence}
	editorReminders={editor.draft.reminders}
	editorParticipants={editor.draft.participants}
	editorKind={editor.draft.kind}
	editorCalendarId={editor.draft.calendarId}
	editorAllDay={editor.draft.allDay}
	editorStart={editor.draft.start}
	editorEnd={editor.draft.end}
	editorCompleted={editor.draft.completed}
	editorError={editor.editorError ?? editor.editorDateError}
	allDayReminderTime={preferences.allDayReminderTime ?? '08:00'}
	timeFormat={preferences.timeFormat}
	showSource={preferences.showEntrySource ?? false}
	onClose={editor.closeEditor}
	onSave={editor.saveEntry}
	{onDelete}
	onTitleChange={editor.changeEditorTitle}
	onLocationChange={(value) => (editor.draft.location = value)}
	onDescriptionChange={(value) => (editor.draft.description = value)}
	onAvailabilityChange={(value) => (editor.draft.availability = value)}
	onVisibilityChange={(value) => (editor.draft.visibility = value)}
	onTimeZoneChange={editor.changeEditorTimeZone}
	onRecurrenceChange={(value) => (editor.draft.recurrence = value)}
	onRemindersChange={(value) => (editor.draft.reminders = value)}
	onParticipantsChange={(value) => (editor.draft.participants = value)}
	onKindChange={editor.changeEditorKind}
	onCalendarChange={editor.changeEditorCalendar}
	onAllDayChange={editor.changeEditorAllDay}
	onStartChange={editor.changeEditorStart}
	onEndChange={editor.changeEditorEnd}
	onCompletedChange={(value) => (editor.draft.completed = value)}
	onRespond={editor.respondToInvitation}
/>
