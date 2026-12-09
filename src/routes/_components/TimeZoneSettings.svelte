<script lang="ts">
	import type { TimeAxisPreferences } from '#lib/calendar/time-axis-preferences.js';
	import {
		describeTimeZone,
		searchTimeZones,
		suggestedTimeZones,
		supportedTimeZones,
		type TimeZoneOption
	} from '#lib/calendar/time-zones.js';

	let {
		preferences,
		displayZone,
		referenceTime,
		onChange
	}: {
		preferences: TimeAxisPreferences;
		displayZone: string;
		referenceTime: number;
		onChange: (value: TimeAxisPreferences) => boolean;
	} = $props();

	let query = $state('');
	const zones = supportedTimeZones();
	const suggestions = $derived(suggestedTimeZones(displayZone, zones));
	const suggestedSet = $derived(new Set(suggestions));
	const results = $derived(
		searchTimeZones(query, zones, new Date(referenceTime))
	);
	const suggestedResults = $derived(
		results.filter((zone) => suggestedSet.has(zone.id))
	);
	const otherResults = $derived(
		results.filter((zone) => !suggestedSet.has(zone.id))
	);
	const secondaryZones = $derived(
		preferences.timeZones.filter((zone) => zone !== displayZone)
	);
</script>

<h3>Time zones</h3>
<p>
	Add or remove calendar clock columns here. Drag their headers to reorder them.
	The display time zone always stays on the right.
</p>
<label class="collapse-option">
	<input
		type="checkbox"
		checked={preferences.collapsed}
		onchange={(event) => {
			const input = event.currentTarget;
			if (!onChange({ ...preferences, collapsed: input.checked }))
				input.checked = preferences.collapsed;
		}}
	/>
	Collapse secondary time zones
</label>
<p>Click the primary time-zone header or press Z in the calendar to toggle.</p>
<ul class="selected-zones" aria-label="Calendar time zones">
	{#each secondaryZones as zone (zone)}
		{@const details = describeTimeZone(zone, new Date(referenceTime))}
		<li>
			<span title={zone}>{details.shortName} - {details.city}</span>
			<button
				type="button"
				aria-label={`Remove ${details.city}`}
				onclick={() =>
					onChange({
						...preferences,
						timeZones: preferences.timeZones.filter((value) => value !== zone)
					})}
			>
				Remove
			</button>
		</li>
	{/each}
	<li>
		<span>
			{describeTimeZone(displayZone, new Date(referenceTime)).shortName}
		</span>
		<span class="primary-label">Display time zone</span>
	</li>
</ul>
<label class="search-label">
	Add time zone
	<input
		type="search"
		aria-label="Search time zones"
		placeholder="Name, city, or GMT offset"
		bind:value={query}
	/>
</label>
<div class="zone-results">
	{#if suggestedResults.length > 0}
		<h4>Suggested for {displayZone.split('/')[0]}</h4>
		{#each suggestedResults as zone (zone.id)}
			{@render zoneResult(zone)}
		{/each}
	{/if}
	{#if otherResults.length > 0}
		<h4>All time zones</h4>
		{#each otherResults as zone (zone.id)}
			{@render zoneResult(zone)}
		{/each}
	{/if}
	{#if results.length === 0}<p>No matching time zones</p>{/if}
</div>

{#snippet zoneResult(zone: TimeZoneOption)}
	{@const selected =
		zone.id === displayZone || preferences.timeZones.includes(zone.id)}
	<button
		class="zone-result"
		type="button"
		disabled={selected}
		aria-label={`${zone.offset}, ${zone.name}, ${zone.city}${selected ? ', already added' : ''}`}
		onclick={() =>
			onChange({
				...preferences,
				timeZones: [...preferences.timeZones, zone.id]
			})}
	>
		<span class="result-name">{zone.name}</span>
		<span>{zone.offset} / {zone.city}{selected ? ' / Added' : ''}</span>
	</button>
{/snippet}

<style>
	h3 {
		margin: 0 0 8px;
		font-size: 14px;
	}
	p {
		margin: 0 0 12px;
		color: var(--text-muted);
		font-size: 12px;
		line-height: 1.5;
	}
	label {
		display: flex;
		gap: 6px;
		margin-bottom: 12px;
		font-size: 12px;
	}
	.collapse-option {
		align-items: center;
	}
	.search-label {
		flex-direction: column;
		color: var(--text-muted);
	}
	input[type='search'] {
		box-sizing: border-box;
		width: 100%;
		min-width: 0;
		border: 1px solid var(--border);
		border-radius: 4px;
		padding: 8px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
	}
	.selected-zones {
		margin: 0 0 16px;
		padding: 0;
		list-style: none;
	}
	li {
		display: flex;
		min-height: 32px;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		border-bottom: 1px solid var(--border);
		font-size: 12px;
	}
	.primary-label {
		color: var(--text-muted);
	}
	button {
		border: 0;
		border-radius: 4px;
		padding: 6px;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	button:hover:not(:disabled) {
		background: var(--surface);
	}
	button:focus-visible,
	input:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.zone-results {
		max-height: 220px;
		overflow-y: auto;
		overscroll-behavior: none;
	}
	h4 {
		margin: 8px 6px 4px;
		color: var(--text-muted);
		font-size: 12px;
	}
	.zone-result {
		display: flex;
		width: 100%;
		flex-direction: column;
		gap: 4px;
		padding: 8px 6px;
		text-align: left;
	}
	.zone-result > span:last-child {
		color: var(--text-muted);
		font-size: 11px;
	}
	.result-name {
		font-weight: 500;
	}
	.zone-result:disabled {
		color: var(--text-muted);
		cursor: default;
	}
</style>
