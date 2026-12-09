<script lang="ts">
	import { describeTimeZone } from '#lib/calendar/time-zones.js';

	let {
		timeZones,
		displayZone,
		collapsed,
		referenceTime,
		onTimeZonesChange,
		onToggleCollapsed
	}: {
		timeZones: string[];
		displayZone: string;
		collapsed: boolean;
		referenceTime: number;
		onTimeZonesChange: (timeZones: string[]) => void;
		onToggleCollapsed: () => void;
	} = $props();

	let draggedZone = $state<string | null>(null);
	const displayDetails = $derived(
		describeTimeZone(displayZone, new Date(referenceTime))
	);

	function handleZoneKeydown(event: KeyboardEvent, zone: string): void {
		if (
			!event.altKey ||
			(event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
		)
			return;
		event.preventDefault();
		const index = timeZones.indexOf(zone);
		const destination = index + (event.key === 'ArrowLeft' ? -1 : 1);
		if (index < 0 || destination < 0 || destination >= timeZones.length) return;
		const reordered = [...timeZones];
		[reordered[index], reordered[destination]] = [
			reordered[destination],
			reordered[index]
		];
		onTimeZonesChange(reordered);
	}

	function handleDragStart(event: DragEvent, zone: string): void {
		draggedZone = zone;
		event.dataTransfer?.setData('text/plain', zone);
		if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
	}

	function handleDrop(event: DragEvent, target: string): void {
		event.preventDefault();
		const source = draggedZone;
		draggedZone = null;
		if (!source || source === target) return;
		const next = timeZones.filter((zone) => zone !== source);
		const targetIndex = next.indexOf(target);
		if (targetIndex < 0) return;
		next.splice(targetIndex, 0, source);
		onTimeZonesChange(next);
	}
</script>

<div class="time-axis-header">
	{#if !collapsed}
		{#each timeZones as zone (zone)}
			{@const details = describeTimeZone(zone, new Date(referenceTime))}
			<button
				class="zone-label secondary-zone"
				type="button"
				draggable="true"
				aria-label={`${details.name}, ${zone}. Press Alt+Left or Alt+Right to reorder.`}
				title={`${details.name} (${zone})`}
				ondragstart={(event) => handleDragStart(event, zone)}
				ondragover={(event) => event.preventDefault()}
				ondrop={(event) => handleDrop(event, zone)}
				ondragend={() => (draggedZone = null)}
				onkeydown={(event) => handleZoneKeydown(event, zone)}
			>
				<span>{details.shortName}</span>
			</button>
		{/each}
	{/if}
	<button
		class="zone-label display-zone"
		type="button"
		title={`${displayDetails.name} (${displayZone}). ${collapsed ? 'Expand' : 'Collapse'} time zones (Z)`}
		aria-label={`Display time zone: ${displayDetails.name}, ${displayZone}. ${collapsed ? 'Expand' : 'Collapse'} time zones`}
		aria-expanded={!collapsed}
		aria-keyshortcuts="z"
		onclick={onToggleCollapsed}
	>
		<span>{displayDetails.shortName}</span>
	</button>
</div>

<style>
	.time-axis-header {
		display: grid;
		grid-template-columns: var(--axis-zone-tracks);
		height: 100%;
	}

	.zone-label {
		display: flex;
		min-width: 0;
		align-items: center;
		justify-content: center;
		padding: 0 var(--axis-label-padding);
		border: 0;
		background: transparent;
		color: var(--text-muted);
		font: inherit;
		font-size: 11px;
		font-weight: 600;
		line-height: 1;
	}

	.zone-label > span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.secondary-zone {
		cursor: grab;
	}

	.secondary-zone:active {
		cursor: grabbing;
	}

	.display-zone {
		cursor: pointer;
	}

	.display-zone:hover {
		background: var(--surface-raised);
		color: var(--text);
	}

	.zone-label:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
</style>
