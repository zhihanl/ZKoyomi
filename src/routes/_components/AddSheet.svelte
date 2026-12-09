<script lang="ts">
	import { onMount } from 'svelte';
	import type { ItemCreate } from '#lib/calendar/client-store.js';
	import type { TimeFormat } from '#lib/calendar/preferences.js';
	import type { QuickEntryEnvironment } from '#lib/calendar/tasks/context.js';
	import type { CalendarItem } from '#lib/calendar/types.js';
	import QuickEntryField, {
		type QuickEntryDefaults
	} from './QuickEntryField.svelte';

	let {
		environment,
		defaults,
		timeFormat,
		onSubmit,
		onCreated,
		onClose
	}: {
		environment: QuickEntryEnvironment;
		defaults: QuickEntryDefaults;
		timeFormat: TimeFormat;
		onSubmit: (request: ItemCreate) => Promise<CalendarItem>;
		onCreated: (item: CalendarItem, request: ItemCreate) => void;
		onClose: () => void;
	} = $props();

	let dialog: HTMLDialogElement;

	onMount(() => {
		dialog.showModal();
		return () => dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	class="add-sheet"
	aria-label="Add entry"
	oncancel={(event) => {
		event.preventDefault();
		onClose();
	}}
	onclick={(event) => {
		if (event.target === dialog) onClose();
	}}
>
	<div class="sheet">
		<header>
			<h2>Add {defaults.kind === 'event' ? 'an event' : 'a task'}</h2>
			<button type="button" class="close" aria-label="Close" onclick={onClose}>
				×
			</button>
		</header>
		<QuickEntryField
			{environment}
			{defaults}
			{timeFormat}
			label="Add entry"
			placeholder="Lunch tomorrow 12:30 for 1h #Work"
			autofocus
			{onSubmit}
			{onCreated}
		/>
		<p class="hint">
			Type naturally: <code>tomorrow 3pm</code>, <code>every weekday</code>,
			<code>#calendar</code>, <code>!event</code>,
			<code>remind 1 hour before</code>.
		</p>
	</div>
</dialog>

<style>
	.add-sheet {
		position: fixed;
		inset: auto 0 0;
		width: 100%;
		max-width: none;
		max-height: calc(100dvh - 24px);
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 18px 18px 0 0;
		background: var(--surface);
		color: var(--text);
	}

	.add-sheet::backdrop {
		background: rgb(0 0 0 / 35%);
	}

	.sheet {
		padding: 10px 16px calc(16px + env(safe-area-inset-bottom, 0px));
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 10px;
	}

	h2 {
		margin: 0;
		font-size: 15px;
		font-weight: 600;
	}

	.close {
		width: 36px;
		height: 36px;
		border: 0;
		border-radius: 50%;
		background: transparent;
		color: var(--text-muted);
		font-size: 22px;
		cursor: pointer;
	}

	.hint {
		margin: 6px 0 0;
		color: var(--text-muted);
		font-size: 12px;
	}

	code {
		border-radius: 3px;
		padding: 0 4px;
		background: var(--surface-raised);
		font-size: 11px;
	}

	@media (min-width: 761px) {
		.add-sheet {
			inset: 0;
			width: min(560px, calc(100vw - 32px));
			margin: auto;
			border: 1px solid var(--border);
			border-radius: 14px;
		}
	}
</style>
