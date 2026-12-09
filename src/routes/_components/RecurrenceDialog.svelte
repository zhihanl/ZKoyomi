<script lang="ts">
	import { onMount } from 'svelte';
	import type { DeleteScope } from '#lib/calendar/types.js';

	let {
		deleting,
		seriesOnly = false,
		affected = null,
		onChoose
	}: {
		deleting: boolean;
		seriesOnly?: boolean;
		affected?: string[] | null;
		onChoose: (scope: DeleteScope | null) => void;
	} = $props();
	let dialog: HTMLDialogElement;
	let cancelButton: HTMLButtonElement;
	onMount(() => {
		dialog.showModal();
		cancelButton.focus();
		return () => dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	aria-labelledby="recurrence-dialog-title"
	aria-describedby="recurrence-dialog-description"
	oncancel={(event) => {
		event.preventDefault();
		onChoose(null);
	}}
>
	<h2 id="recurrence-dialog-title">
		{affected
			? 'Confirm recurrence change'
			: deleting
				? 'Delete recurring entry'
				: 'Edit recurring entry'}
	</h2>
	<p id="recurrence-dialog-description">
		{#if affected}
			This change removes the following exceptions or completion history. This
			cannot be undone.
		{:else if deleting}
			Choose which occurrences to delete. All occurrences includes history; This
			and future occurrences preserves earlier occurrences and completed-task
			history.
		{:else if seriesOnly}
			Repeat rules and calendar changes apply to all occurrences, not just this
			occurrence.
		{:else}
			Apply this change to just this occurrence or to all occurrences in the
			series? This occurrence becomes an independent entry, separate from the
			series.
		{/if}
	</p>
	{#if affected}<ul>
			{#each affected as date, index (index)}<li>{date}</li>{/each}
		</ul>{/if}
	<div class="choices">
		{#if affected}
			<button type="button" onclick={() => onChoose('series')}>
				Confirm change
			</button>
		{:else}
			<button
				type="button"
				disabled={seriesOnly}
				onclick={() => onChoose('occurrence')}
			>
				This occurrence
			</button>
			<button type="button" onclick={() => onChoose('series')}>
				All occurrences
			</button>
			{#if deleting}<button type="button" onclick={() => onChoose('future')}>
					This and future occurrences
				</button>{/if}
		{/if}
		<button
			bind:this={cancelButton}
			type="button"
			onclick={() => onChoose(null)}
		>
			Cancel
		</button>
	</div>
</dialog>

<style>
	dialog {
		position: fixed;
		inset: 0;
		margin: auto;
		width: min(360px, calc(100vw - 32px));
		height: fit-content;
		max-height: calc(100dvh - 32px);
		overflow: auto;
		overscroll-behavior: none;
		padding: 20px;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		color: var(--text);
		font-size: 14px;
	}
	dialog[open] {
		display: grid;
		gap: 16px;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 35%);
	}
	h2 {
		margin: 0;
		font-size: 1rem;
	}
	p {
		margin: 0;
		line-height: 1.5;
	}
	ul {
		margin: 0;
		padding-left: 20px;
	}
	.choices {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	button {
		padding: 8px 12px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
	}
	button:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}
	button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
</style>
