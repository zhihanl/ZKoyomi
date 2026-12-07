<script lang="ts">
	import type { Calendar, Source } from '#lib/calendar/types.js';

	let {
		sources,
		calendars,
		visibilityError,
		onCreate,
		onToggleCalendar
	}: {
		sources: Source[];
		calendars: Calendar[];
		visibilityError: string | null;
		onCreate: () => void;
		onToggleCalendar: (calendarId: string) => void;
	} = $props();
</script>

<aside class="sidebar" aria-label="Calendars">
	<button class="create-button" onclick={onCreate}>＋ Create</button>
	<h2>Calendars</h2>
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
		flex-direction: column;
		border-right: 1px solid var(--border);
		padding: 20px 14px;
		background: var(--surface);
	}

	.sidebar h2 {
		margin: 26px 0 14px 8px;
		color: var(--text-muted);
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	button {
		color: inherit;
		font: inherit;
	}

	.create-button {
		width: 100%;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 9px 14px;
		background: var(--surface);
		cursor: pointer;
		text-align: left;
	}

	.create-button:hover {
		background: var(--surface-raised);
	}

	.create-button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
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

	@media (max-width: 760px) {
		.sidebar {
			display: none;
		}
	}
</style>
