<script lang="ts">
	import { fieldNames, type Chip } from '#lib/calendar/quick-entry/present.js';

	/** The parsed title and removable field chips under the quick-add text. */
	let {
		id,
		showTitle,
		title,
		chips,
		onRemove
	}: {
		id: string;
		showTitle: boolean;
		title: string;
		chips: Chip[];
		onRemove: (chip: Chip) => void;
	} = $props();
</script>

<div class="preview" {id}>
	{#if showTitle}
		<span class="title" class:missing={!title}>
			{title || 'Title needed'}
		</span>
	{/if}
	<ul class="chips" aria-label="Recognised fields">
		{#each chips as chip (chip.field)}
			<li>
				<button
					type="button"
					class="chip"
					data-field={chip.field}
					style:--mark-color={chip.color}
					aria-label={`Remove ${fieldNames[chip.field].toLowerCase()} ${chip.label}`}
					onclick={() => onRemove(chip)}
				>
					{#if chip.color}<span class="dot" aria-hidden="true"></span>{/if}
					<span class="chip-field">{fieldNames[chip.field]}</span>
					<span>{chip.label}</span>
					<span class="remove" aria-hidden="true">×</span>
				</button>
			</li>
		{/each}
	</ul>
</div>

<style>
	.preview {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
		font-size: 13px;
	}

	.title {
		color: var(--text);
		font-weight: 600;
	}

	.title.missing {
		color: var(--danger);
		font-weight: 500;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		border: 1px solid
			color-mix(in srgb, var(--mark-color, var(--qe-kind)) 45%, transparent);
		border-radius: 999px;
		padding: 2px 8px 2px 8px;
		background: color-mix(
			in srgb,
			var(--mark-color, var(--qe-kind)) 14%,
			transparent
		);
		color: var(--text);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}

	.chip-field {
		color: var(--text-muted);
	}

	.chip .remove {
		margin-left: 2px;
		color: var(--text-muted);
	}

	.chip:hover .remove,
	.chip:focus-visible .remove {
		color: var(--danger);
	}

	.chip:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
</style>
