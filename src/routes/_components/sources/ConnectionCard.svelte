<script lang="ts">
	import { tick } from 'svelte';
	import type { SourceMetadata } from '#lib/calendar/source-settings.js';
	import type { SelectionCalendar } from '#lib/calendar/sources-api.js';

	/** One connection: its name (editable inline), credentials summary, calendar picker, and actions. */
	let {
		source,
		busy,
		rename = $bindable(),
		selectionOpen,
		selection,
		onStartRename,
		onFinishRename,
		onRemove,
		onToggleCalendars,
		onCalendarKeydown,
		onSaveCalendarSelection,
		onReconnect
	}: {
		source: SourceMetadata;
		busy: boolean;
		/** The connection being renamed, shared across cards so only one edits at a time. */
		rename: { id: string; name: string } | null;
		selectionOpen: boolean;
		selection: SelectionCalendar[];
		onStartRename: (source: SourceMetadata) => void;
		onFinishRename: (source: SourceMetadata) => void;
		onRemove: (source: SourceMetadata) => void;
		onToggleCalendars: (source: SourceMetadata) => Promise<boolean>;
		onCalendarKeydown: (event: KeyboardEvent) => void;
		/** Saves the selection; `onStart` fires once the request begins so a failed start can roll back. */
		onSaveCalendarSelection: (
			calendar: SelectionCalendar,
			previousEnabled: boolean,
			onStart: () => void
		) => Promise<boolean>;
		onReconnect: (source: SourceMetadata) => Promise<boolean>;
	} = $props();

	let renameInput: HTMLInputElement | undefined = $state();
	$effect(() => {
		if (rename?.id !== source.id) return;
		void tick().then(() => {
			renameInput?.focus();
			renameInput?.select();
		});
	});
</script>

<div class="connection source-controls">
	<div class="connection-title">
		{#if rename?.id === source.id}
			<input
				class="inline-rename"
				aria-label={`Connection name for ${source.name}`}
				required
				bind:this={renameInput}
				bind:value={rename.name}
				disabled={busy}
				onblur={() => onFinishRename(source)}
				onkeydown={(event) => {
					if (event.key === 'Escape') {
						event.preventDefault();
						event.stopPropagation();
						rename = null;
					} else if (event.key === 'Enter') {
						event.preventDefault();
						event.currentTarget.blur();
					}
				}}
			/>
		{:else}
			<strong>{source.name}</strong>
			<button
				class="rename"
				aria-label={`Rename ${source.name}`}
				title={`Rename ${source.name}`}
				disabled={busy}
				onclick={() => onStartRename(source)}
			>
				<svg
					aria-hidden="true"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
				>
					<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
				</svg>
			</button>
		{/if}
	</div>
	<button
		class="remove"
		aria-label={`Remove ${source.name}`}
		title={`Remove ${source.name}`}
		disabled={busy}
		onclick={() => onRemove(source)}
	>
		<svg
			aria-hidden="true"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<path
				d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 6M10 11v6M14 11v6"
			/>
		</svg>
	</button>
	{#if source.provider === 'caldav'}<small>
			{source.url}
		</small><small>
			{source.hasPassword ? 'Password stored' : 'No stored password'}; {source.hasAccessToken
				? 'Bearer token stored'
				: 'No stored bearer token'}
		</small>{:else}<small>
			{source.hasRefreshToken
				? 'Offline credentials stored'
				: 'Reconnect for offline access'}
		</small>{/if}
	<div class="actions">
		<div class="calendar-picker">
			<button
				class="calendar-trigger"
				disabled={busy}
				aria-expanded={selectionOpen}
				onclick={() => void onToggleCalendars(source)}
				onkeydown={onCalendarKeydown}
			>
				Choose calendars
				<svg
					aria-hidden="true"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
				>
					<path d="m6 9 6 6 6-6" />
				</svg>
			</button>
			{#if selectionOpen}
				<div
					class="calendar-options"
					role="group"
					aria-label={`Calendars for ${source.name}`}
				>
					<div class="calendar-list">
						{#each selection as calendar (calendar.id)}
							<label class="calendar-option">
								<input
									type="checkbox"
									checked={calendar.enabled}
									disabled={busy}
									onkeydown={onCalendarKeydown}
									onchange={(event) => {
										const input = event.currentTarget;
										const previousEnabled = calendar.enabled;
										const restoreFocus = document.activeElement === input;
										calendar.enabled = input.checked;
										let started = false;
										void onSaveCalendarSelection(
											calendar,
											previousEnabled,
											() => {
												started = true;
											}
										).then(async () => {
											if (!started) calendar.enabled = previousEnabled;
											await tick();
											if (
												restoreFocus &&
												input.isConnected &&
												document.activeElement === document.body
											)
												input.focus();
										});
									}}
								/>
								<span
									class="calendar-dot"
									style:--calendar-color={calendar.color}
									aria-hidden="true"
								></span>
								<span class="calendar-name">{calendar.name}</span>
								{#if calendar.enabled}
									<svg
										class="calendar-check"
										aria-hidden="true"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
									>
										<path d="m4 12 5 5L20 6" />
									</svg>
								{/if}
							</label>
						{:else}
							<p>No calendars found for this connection.</p>
						{/each}
					</div>
				</div>
			{/if}
		</div>
		{#if source.provider === 'google'}<button
				disabled={busy}
				onclick={() => void onReconnect(source)}
			>
				Reconnect {source.name}
			</button>{/if}
	</div>
</div>

<style>
	.connection {
		position: relative;
		margin-top: 12px;
		padding: 12px;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
	}
	.connection-title {
		display: flex;
		align-items: center;
		gap: 4px;
		padding-right: 32px;
	}
	.connection-title strong {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.inline-rename {
		width: 180px;
		max-width: 100%;
	}
	.rename,
	.remove {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 5px;
		margin: 0;
		border: 0;
		background: transparent;
	}
	.remove {
		position: absolute;
		top: 8px;
		right: 8px;
	}
	.rename {
		flex-shrink: 0;
	}
	.rename svg,
	.remove svg,
	.calendar-trigger svg,
	.calendar-check {
		width: 14px;
		height: 14px;
		flex-shrink: 0;
	}
	.calendar-picker {
		width: 100%;
		min-width: 0;
	}
	.calendar-trigger {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		width: 100%;
		text-align: left;
	}
	.calendar-options {
		margin-top: 6px;
		padding: 4px;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		background: var(--surface);
	}
	.calendar-list {
		max-height: 240px;
		overflow-y: auto;
		overscroll-behavior: none;
	}
	.calendar-option {
		position: relative;
		display: flex;
		flex-direction: row;
		align-items: center;
		gap: 8px;
		margin: 0;
		padding: 8px;
		border-radius: var(--radius-small);
		color: var(--text);
		cursor: pointer;
	}
	.calendar-option:hover,
	.calendar-option:focus-within {
		background: var(--surface-raised);
	}
	.calendar-option:focus-within {
		outline: 2px solid var(--accent);
	}
	.calendar-option input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.calendar-dot {
		width: 10px;
		height: 10px;
		flex-shrink: 0;
		border-radius: 50%;
		background: var(--calendar-color);
	}
	.calendar-name {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.calendar-check {
		color: var(--accent);
	}
	small {
		display: block;
		margin: 4px 0;
		overflow-wrap: anywhere;
	}
	.actions {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		flex-wrap: wrap;
		gap: 6px;
	}
	.actions button {
		margin: 0;
	}
</style>
