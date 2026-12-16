<script lang="ts">
	import { formatClockTime } from '#lib/calendar/time.js';
	import { describeTimeZone } from '#lib/calendar/time-zones.js';
	import type { TimeFormat } from '#lib/calendar/preferences.js';
	import type { ZonedDateTime } from '#lib/calendar/types.js';

	/** Current times in the display zone and each extra axis zone. */
	let {
		clockZones,
		now,
		timeFormat
	}: {
		clockZones: string[];
		now: ZonedDateTime;
		timeFormat: TimeFormat;
	} = $props();
</script>

<section class="clock-card" aria-labelledby="clock-card-title">
	<h2 id="clock-card-title">Current times</h2>
	<dl>
		{#each clockZones as zone (zone)}
			{@const details = describeTimeZone(zone, new Date(now.epochMilliseconds))}
			<div class="clock-row">
				<dt title={`${details.name} (${zone})`}>{details.shortName}</dt>
				<dd>{formatClockTime(now, zone, timeFormat, 'task')}</dd>
			</div>
		{/each}
	</dl>
</section>

<style>
	.clock-card {
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		margin: 0 4px 20px;
		padding: 10px;
		background: var(--surface-raised);
		font-size: 12px;
	}
	.clock-card h2 {
		margin: 0 0 8px;
		font-size: 13px;
		font-weight: 600;
	}
	.clock-card dl,
	.clock-card dd {
		margin: 0;
	}
	.clock-row {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		padding-block: 2px;
	}
	.clock-row dt {
		color: var(--text-muted);
	}
	.clock-row dd {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
</style>
