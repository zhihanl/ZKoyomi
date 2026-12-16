<script lang="ts" module>
	import type {
		CredentialChange,
		SourceDraft
	} from '#lib/calendar/source-settings.js';

	/** Secrets typed for a new connection; kept apart from the draft so they are never echoed back. */
	export interface DraftCredentials {
		password: string;
		accessToken: string;
		tokenAction: CredentialChange['action'];
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';

	/** The Add CalDAV connection form. */
	let {
		dialog = $bindable(),
		draft = $bindable(),
		credentials = $bindable(),
		busy,
		error,
		notice,
		onSave,
		onTest,
		onCancel
	}: {
		/** The dialog element, so the parent can close it and return focus to the opener. */
		dialog?: HTMLDialogElement;
		draft: SourceDraft;
		credentials: DraftCredentials;
		busy: boolean;
		error: string | null;
		notice: string | null;
		onSave: () => Promise<boolean>;
		onTest: () => Promise<boolean>;
		onCancel: () => void;
	} = $props();

	let nameInput: HTMLInputElement | undefined = $state();
	onMount(() => {
		dialog?.showModal();
		nameInput?.focus();
	});
</script>

<dialog
	class="source-dialog source-controls"
	bind:this={dialog}
	aria-labelledby="add-source-title"
	oncancel={(event) => {
		event.preventDefault();
		if (!busy) onCancel();
	}}
>
	<form
		onsubmit={(event) => {
			event.preventDefault();
			void onSave();
		}}
	>
		<h2 id="add-source-title">Add CalDAV connection</h2>
		{#if error}<p role="alert">{error}</p>{/if}
		{#if notice}<p role="status">{notice}</p>{/if}
		<label>
			Connection name<input
				required
				bind:this={nameInput}
				bind:value={draft.name}
				disabled={busy}
			/>
		</label>
		<label>
			CalDAV URL<input
				type="url"
				required
				bind:value={draft.url}
				disabled={busy}
			/>
		</label>
		<label>
			Authentication<select bind:value={draft.authMethod} disabled={busy}>
				<option>Basic</option><option>Digest</option><option>Bearer</option>
			</select>
		</label>
		<label>
			Username<input
				bind:value={draft.username}
				disabled={busy}
				autocomplete="off"
			/>
		</label>
		{#if draft.authMethod !== 'Bearer'}
			<label>
				Password<input
					type="password"
					bind:value={credentials.password}
					disabled={busy}
					autocomplete="new-password"
				/>
			</label>
		{:else}
			<label>
				Bearer token action<select
					bind:value={credentials.tokenAction}
					disabled={busy}
				>
					<option value="keep">Keep stored token</option><option
						value="replace"
					>
						Replace token
					</option><option value="clear">Clear token</option>
				</select>
			</label>
			{#if credentials.tokenAction === 'replace'}<label>
					Bearer token<input
						type="password"
						required
						bind:value={credentials.accessToken}
						disabled={busy}
						autocomplete="off"
					/>
				</label>{/if}
		{/if}
		<button type="button" disabled={busy} onclick={() => void onTest()}>
			Test connection
		</button>
		<button type="submit" disabled={busy}>Save connection</button>
		<button type="button" disabled={busy} onclick={onCancel}> Cancel </button>
	</form>
</dialog>

<style>
	.source-dialog {
		width: min(400px, calc(100vw - 32px));
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 12px 0;
		font-size: 12px;
		color: var(--text-muted);
	}
</style>
