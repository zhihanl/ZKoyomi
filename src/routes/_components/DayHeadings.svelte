<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { PlainDate } from '#lib/calendar/types.js';

	/** The sticky row of weekday names and numbers above the all-day row. */
	let {
		dayDates,
		today,
		formatDayLabel,
		formatDayNumber,
		axisHeader
	}: {
		dayDates: PlainDate[];
		today: string;
		formatDayLabel: (date: PlainDate) => string;
		formatDayNumber: (date: PlainDate) => string;
		/** Time-zone header rendered in the axis column. */
		axisHeader: Snippet;
	} = $props();
</script>

<div class="day-heading-grid" style:--day-count={dayDates.length}>
	<div class="axis-heading">
		{@render axisHeader()}
	</div>
	{#each dayDates as date (date.toString())}
		<div class:today={date.toString() === today} class="day-heading">
			<span>{formatDayLabel(date)}</span>
			<strong>{formatDayNumber(date)}</strong>
		</div>
	{/each}
</div>

<style>
	.day-heading-grid {
		display: grid;
		grid-template-columns: var(--axis-width) repeat(
				var(--day-count),
				minmax(0, 1fr)
			);
	}

	@media (max-width: 760px) {
		.day-heading-grid {
			grid-template-columns: var(--axis-width) repeat(
					var(--day-count),
					minmax(0, 1fr)
				);
		}
	}

	.day-heading-grid {
		position: sticky;
		z-index: 4;
		top: 0;
		height: 36px;
		border-bottom: 1px solid var(--border);
		background: var(--surface);
	}

	.axis-heading,
	.day-heading {
		border-right: 1px solid var(--border);
	}

	.axis-heading {
		position: relative;
		z-index: 5;
		overflow: visible;
	}

	.day-heading {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		font-size: 12px;
		color: var(--text-muted);
	}

	.day-heading strong {
		display: grid;
		width: 28px;
		height: 28px;
		place-items: center;
		border-radius: 50%;
		color: var(--text);
		font-size: 13px;
	}

	.day-heading.today strong {
		background: var(--accent);
		color: var(--accent-foreground);
	}
</style>
