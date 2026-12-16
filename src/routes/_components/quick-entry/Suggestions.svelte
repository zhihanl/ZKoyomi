<script lang="ts">
	import type { Suggestion } from '#lib/calendar/quick-entry/present.js';

	/** The `#calendar` / `!kind` completion list under the quick-add text. */
	let {
		id,
		label,
		suggestions,
		highlighted,
		onPick
	}: {
		id: string;
		label: string;
		suggestions: Suggestion[];
		highlighted: number;
		onPick: (suggestion: Suggestion) => void;
	} = $props();
</script>

<ul class="suggestions" {id} role="listbox" aria-label={label}>
	{#each suggestions as suggestion, index (suggestion.id)}
		<li
			id={suggestion.id}
			role="option"
			aria-selected={index === highlighted}
			class:highlighted={index === highlighted}
			style:--mark-color={suggestion.color}
			onpointerdown={(event) => {
				event.preventDefault();
				onPick(suggestion);
			}}
		>
			{#if suggestion.color}<span class="dot" aria-hidden="true"></span>{/if}
			<span>{suggestion.label}</span>
			<span class="insert">{suggestion.insert}</span>
		</li>
	{/each}
</ul>

<style>
	.suggestions {
		position: absolute;
		z-index: 4;
		top: calc(100% + 4px);
		left: 0;
		min-width: 200px;
		max-width: 100%;
		margin: 0;
		padding: 4px;
		list-style: none;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		background: var(--surface-raised);
		box-shadow: 0 8px 24px rgb(0 0 0 / 18%);
	}

	.suggestions li {
		display: flex;
		align-items: center;
		gap: 8px;
		border-radius: 3px;
		padding: 7px 8px;
		font-size: 13px;
		cursor: pointer;
	}

	.suggestions li.highlighted {
		background: color-mix(in srgb, var(--accent) 16%, transparent);
	}

	.suggestions .insert {
		margin-left: auto;
		color: var(--text-muted);
		font-size: 12px;
	}
</style>
