<script lang="ts">
	import { onMount } from 'svelte';
	import type { SourceMetadata } from '#lib/calendar/source-settings.js';

	/** Confirms removing a connection; remote calendars are never deleted. */
	let {
		dialog = $bindable(),
		source,
		busy,
		error,
		onConfirm,
		onCancel
	}: {
		/** The dialog element, so the parent can close it and return focus to the opener. */
		dialog?: HTMLDialogElement;
		source: SourceMetadata;
		busy: boolean;
		error: string | null;
		onConfirm: () => Promise<boolean>;
		onCancel: () => void;
	} = $props();

	let cancelButton: HTMLButtonElement | undefined = $state();
	onMount(() => {
		dialog?.showModal();
		cancelButton?.focus();
	});
</script>

<dialog
	class="confirmation source-controls"
	bind:this={dialog}
	aria-labelledby="removal-title"
	aria-describedby="removal-description"
	oncancel={(event) => {
		event.preventDefault();
		if (!busy) onCancel();
	}}
>
	<h2 id="removal-title">Remove connection?</h2>
	<p id="removal-description">
		Remove {source.name} from this app? Remote calendars, events, and tasks will not
		be deleted.
	</p>
	{#if error}<p role="alert">{error}</p>{/if}
	<div class="confirmation-actions">
		<button disabled={busy} onclick={() => void onConfirm()}>
			Confirm removal
		</button>
		<button bind:this={cancelButton} disabled={busy} onclick={onCancel}>
			Cancel removal
		</button>
	</div>
</dialog>

<style>
	.confirmation[open] {
		display: grid;
		gap: 16px;
	}
	.confirmation p {
		margin: 0;
		line-height: 1.5;
		overflow-wrap: anywhere;
	}
	.confirmation-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.confirmation-actions button {
		margin: 0;
	}
</style>
