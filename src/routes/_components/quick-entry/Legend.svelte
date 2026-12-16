<script lang="ts">
	import {
		fieldNames,
		legendEntries as legend
	} from '#lib/calendar/quick-entry/present.js';

	/** The "What can I type?" cheat sheet. */
	let { id }: { id: string } = $props();
</script>

<dl class="legend" {id}>
	{#each legend as entry (entry.symbol)}
		<div class="legend-row" data-field={entry.field}>
			<dt><code>{entry.symbol}</code></dt>
			<dd>
				<span class="legend-field">{fieldNames[entry.field]}</span>
				<span class="legend-example">{entry.example}</span>
			</dd>
		</div>
	{/each}
</dl>

<style>
	.legend {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 4px 12px;
		margin: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 8px 10px;
		background: var(--surface-raised);
		font-size: 12px;
	}

	.legend-row {
		display: contents;
	}

	.legend dt,
	.legend dd {
		margin: 0;
	}

	.legend code {
		border-radius: 3px;
		padding: 0 5px;
		background: color-mix(
			in srgb,
			var(--mark-color, var(--qe-kind)) 18%,
			transparent
		);
		color: var(--text);
	}

	.legend-field {
		margin-right: 8px;
		color: var(--text);
		font-weight: 600;
	}

	.legend-example {
		color: var(--text-muted);
	}
</style>
