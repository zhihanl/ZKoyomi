<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Calendar, Source } from '#lib/calendar/types.js';

	let {
		sources,
		calendars,
		visibilityError,
		onToggleCalendar
	}: {
		sources: Source[];
		calendars: Calendar[];
		visibilityError: string | null;
		onToggleCalendar: (calendarId: string) => void;
	} = $props();
</script>

<aside class="sidebar" aria-label="Calendars">
	<a class="brand" href={resolve('/')} aria-label="ZKoyomi home">ZKoyomi</a>
	<div class="view-switch" aria-label="Application views">
		<button disabled aria-current="page">Calendar</button>
		<button disabled>Tasks</button>
	</div>
	{#if visibilityError}
		<p class="inline-error">{visibilityError}</p>
	{/if}
	{#each sources as source (source.id)}
		<section class="calendar-source">
			<h3>{source.name}</h3>
			{#each calendars.filter((calendar) => calendar.sourceId === source.id) as calendar (calendar.id)}
				<label class="calendar-toggle">
					<input
						type="checkbox"
						checked={calendar.visible}
						onchange={() => onToggleCalendar(calendar.id)}
					/>
					<span class="calendar-dot" style:--calendar-color={calendar.color}
					></span>
					<span>{calendar.name}</span>
				</label>
			{/each}
		</section>
	{/each}
</aside>

<style>
	.sidebar {
		display: flex;
		min-height: 100%;
		flex-direction: column;
		border-right: 1px solid var(--border);
		padding: 20px 14px;
		background: var(--surface);
	}

	.brand {
		margin: 0 8px 26px;
		color: var(--text);
		font-size: 18px;
		font-weight: 650;
		text-decoration: none;
	}

	.view-switch {
		display: flex;
		height: 28px;
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		margin-bottom: 26px;
		background: var(--surface);
	}

	.view-switch button {
		min-width: 0;
		flex: 1;
		border: 0;
		padding: 0 4px;
		background: transparent;
		color: var(--text-muted);
		font: inherit;
		font-size: 13px;
		cursor: not-allowed;
	}

	.view-switch button + button {
		border-left: 1px solid var(--border);
	}

	.view-switch button[aria-current='page'] {
		background: var(--surface-raised);
		color: var(--text);
		font-weight: 600;
	}

	.calendar-source {
		margin: 0 0 20px;
	}

	.calendar-source h3 {
		margin: 0 0 8px 8px;
		font-size: 13px;
		font-weight: 600;
	}

	.calendar-toggle {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 8px;
		padding: 7px 8px;
		font-size: 13px;
		cursor: pointer;
	}

	.calendar-toggle input {
		flex: 0 0 auto;
		accent-color: var(--calendar-color);
	}

	.calendar-dot {
		flex: 0 0 9px;
		width: 9px;
		height: 9px;
		min-width: 9px;
		min-height: 9px;
		border-radius: 50%;
		background: var(--calendar-color);
	}

	.calendar-toggle > span:last-child {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.inline-error {
		padding: 9px 14px;
		color: #c34343;
		font-size: 12px;
	}
</style>
