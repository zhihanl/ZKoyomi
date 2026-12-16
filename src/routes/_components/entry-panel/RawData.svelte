<script lang="ts">
	import { requestItemSource } from '#lib/calendar/client-store.js';
	import type { CalendarItem, ItemSource } from '#lib/calendar/types.js';

	/** A disclosure showing the provider's stored data for a saved entry (a debugging preference). */
	let { selectedItem }: { selectedItem: CalendarItem } = $props();

	/** Raw provider data, loaded when the disclosure opens for the current entry. */
	let sourceState = $state<{
		itemId: string;
		source: ItemSource | null;
		error: string | null;
		loading: boolean;
	} | null>(null);
	let sourceCopied = $state(false);
	const rawData = $derived(
		sourceState?.itemId === selectedItem.id ? sourceState : null
	);
	async function loadSource(): Promise<void> {
		const item = selectedItem;
		if (rawData && !rawData.error) return;
		sourceState = { itemId: item.id, source: null, error: null, loading: true };
		try {
			const source = await requestItemSource(fetch, item.id);
			if (sourceState?.itemId === item.id)
				sourceState = { itemId: item.id, source, error: null, loading: false };
		} catch (error) {
			if (sourceState?.itemId === item.id)
				sourceState = {
					itemId: item.id,
					source: null,
					error:
						error instanceof Error ? error.message : 'Could not load raw data',
					loading: false
				};
		}
	}
	async function copySource(): Promise<void> {
		const data = rawData?.source?.data;
		if (!data) return;
		try {
			await navigator.clipboard.writeText(data);
			sourceCopied = true;
			setTimeout(() => (sourceCopied = false), 1500);
		} catch {
			// Clipboard access can be denied; the text stays selectable.
		}
	}
</script>

<details
	class="raw-data"
	ontoggle={(event) => {
		if (event.currentTarget.open) void loadSource();
	}}
>
	<summary>Raw data</summary>
	{#if rawData?.loading}
		<p class="raw-status" role="status">Loading…</p>
	{:else if rawData?.error}
		<p class="inline-error" role="alert">{rawData.error}</p>
	{:else if rawData?.source}
		<div class="raw-meta">
			<span>
				{rawData.source.provider === 'caldav' ? 'CalDAV' : 'Google'} ·
				{rawData.source.contentType}
			</span>
			<button type="button" class="raw-copy" onclick={() => void copySource()}>
				{sourceCopied ? 'Copied' : 'Copy'}
			</button>
		</div>
		{#if rawData.source.href}<p class="raw-status">
				{rawData.source.href}
			</p>{/if}
		{#if rawData.source.etag}<p class="raw-status">
				ETag {rawData.source.etag}
			</p>{/if}
		<pre class="raw-body">{rawData.source.data}</pre>
	{/if}
</details>

<style>
	.inline-error {
		padding: 8px 12px;
	}

	.raw-data {
		margin: 4px 0 8px;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 6px 8px;
		font-size: 12px;
	}

	.raw-data summary {
		cursor: pointer;
		color: var(--text-muted);
	}

	.raw-meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-top: 6px;
		color: var(--text-muted);
	}

	.raw-copy {
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 2px 8px;
		background: transparent;
		cursor: pointer;
	}

	.raw-status {
		margin: 4px 0 0;
		color: var(--text-muted);
		overflow-wrap: anywhere;
	}

	.raw-body {
		max-height: 220px;
		margin: 6px 0 0;
		overflow: auto;
		overscroll-behavior: none;
		border-radius: var(--radius-small);
		padding: 6px;
		background: var(--surface-canvas);
		font:
			11px/1.4 ui-monospace,
			SFMono-Regular,
			Menlo,
			monospace;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		user-select: text;
	}
</style>
