<script lang="ts">
	import type { Calendar, CalendarItem } from '#lib/calendar/types.js';

	let {
		open,
		selectedItem,
		calendars,
		editorTitle,
		editorKind,
		editorCalendarId,
		editorAllDay,
		editorStart,
		editorEnd,
		editorCompleted,
		editorError,
		onClose,
		onSave,
		onDelete,
		onTitleChange,
		onKindChange,
		onCalendarChange,
		onAllDayChange,
		onStartChange,
		onEndChange,
		onCompletedChange
	}: {
		open: boolean;
		selectedItem: CalendarItem | null;
		calendars: Calendar[];
		editorTitle: string;
		editorKind: 'event' | 'task';
		editorCalendarId: string;
		editorAllDay: boolean;
		editorStart: string;
		editorEnd: string;
		editorCompleted: boolean;
		editorError: string | null;
		onClose: () => void;
		onSave: () => Promise<void>;
		onDelete: () => Promise<void>;
		onTitleChange: (value: string) => void;
		onKindChange: (value: 'event' | 'task') => void;
		onCalendarChange: (value: string) => void;
		onAllDayChange: (value: boolean) => void;
		onStartChange: (value: string) => void;
		onEndChange: (value: string) => void;
		onCompletedChange: (value: boolean) => void;
	} = $props();
</script>

{#if open}
	<div class="panel-backdrop" role="presentation" onclick={onClose}></div>
	<aside class="entry-panel" aria-label="Entry editor">
		<div class="entry-panel-heading">
			<h2>{selectedItem ? 'Edit entry' : 'New entry'}</h2>
			<button
				class="icon-button"
				aria-label="Close entry panel"
				onclick={onClose}
			>
				×
			</button>
		</div>
		<form
			class="entry-form"
			onsubmit={(event) => {
				event.preventDefault();
				void onSave();
			}}
		>
			<label>
				<span>Title</span>
				<input
					value={editorTitle}
					oninput={(event) => onTitleChange(event.currentTarget.value)}
					disabled={selectedItem?.readOnly ?? false}
				/>
			</label>
			{#if !selectedItem}
				<label>
					<span>Type</span>
					<select
						value={editorKind}
						onchange={(event) =>
							onKindChange(event.currentTarget.value as 'event' | 'task')}
					>
						<option value="event">Event</option>
						<option value="task">Task</option>
					</select>
				</label>
			{/if}
			<label>
				<span>Calendar</span>
				<select
					value={editorCalendarId}
					onchange={(event) => onCalendarChange(event.currentTarget.value)}
					disabled={selectedItem?.readOnly ?? false}
				>
					{#each calendars.filter((calendar) => (calendar.id === selectedItem?.calendarId || !calendar.readOnly) && (editorKind === 'event' ? calendar.supports.events : calendar.supports.tasks)) as calendar (calendar.id)}
						<option value={calendar.id}>{calendar.name}</option>
					{/each}
				</select>
			</label>
			<label class="all-day-toggle">
				<input
					type="checkbox"
					checked={editorAllDay}
					disabled={selectedItem?.readOnly ?? false}
					onchange={(event) => onAllDayChange(event.currentTarget.checked)}
				/>
				<span>All day</span>
			</label>
			<label>
				<span>Starts</span>
				<input
					type={editorAllDay ? 'date' : 'datetime-local'}
					value={editorStart}
					oninput={(event) => onStartChange(event.currentTarget.value)}
					disabled={selectedItem?.readOnly ?? false}
				/>
			</label>
			<label>
				<span>Ends {editorAllDay ? '(exclusive)' : ''}</span>
				<input
					type={editorAllDay ? 'date' : 'datetime-local'}
					value={editorEnd}
					oninput={(event) => onEndChange(event.currentTarget.value)}
					disabled={selectedItem?.readOnly ?? false}
				/>
			</label>
			{#if editorKind === 'task' && (selectedItem?.task || !selectedItem)}
				<label class="all-day-toggle">
					<input
						type="checkbox"
						checked={editorCompleted}
						onchange={(event) => onCompletedChange(event.currentTarget.checked)}
						disabled={selectedItem?.readOnly ?? false}
					/>
					<span>Completed</span>
				</label>
			{/if}
			{#if editorError}
				<p class="inline-error" role="alert">{editorError}</p>
			{/if}
			<div class="entry-actions">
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
			</div>
		</form>
	</aside>
{/if}

<style>
	button {
		color: inherit;
		font: inherit;
	}

	.panel-backdrop {
		position: fixed;
		z-index: 8;
		inset: 0;
		background: rgb(0 0 0 / 20%);
	}

	.entry-panel {
		position: fixed;
		z-index: 9;
		top: 0;
		right: 0;
		bottom: 0;
		width: min(390px, 100vw);
		padding: 22px;
		background: var(--surface);
		box-shadow: 0 0 32px rgb(0 0 0 / 16%);
	}

	.entry-panel-heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.entry-panel-heading h2 {
		margin: 0;
		font-size: 18px;
	}

	.icon-button {
		width: 32px;
		height: 32px;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		background: var(--surface);
		cursor: pointer;
		font-size: 20px;
		line-height: 1;
	}

	.entry-form {
		display: flex;
		flex-direction: column;
		gap: 16px;
		margin-top: 24px;
	}

	.entry-form label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		color: var(--text-muted);
		font-size: 12px;
	}

	.entry-form input:not([type='checkbox']),
	.entry-form select {
		min-width: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 9px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: 13px;
	}

	.entry-form .all-day-toggle {
		flex-direction: row;
		align-items: center;
		color: var(--text);
	}

	.entry-form .all-day-toggle input {
		accent-color: var(--accent);
	}

	.inline-error {
		padding: 9px 14px;
		color: #c34343;
		font-size: 12px;
	}

	.entry-actions {
		display: flex;
		justify-content: space-between;
		gap: 10px;
		margin-top: 10px;
	}

	.save-button {
		margin-left: auto;
		border: 0;
		border-radius: var(--radius-small);
		padding: 8px 18px;
		background: var(--accent);
		color: white;
		cursor: pointer;
	}

	.save-button:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	.delete-button {
		margin-top: 24px;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 8px 12px;
		background: var(--surface);
		color: #b54141;
		cursor: pointer;
	}
</style>
