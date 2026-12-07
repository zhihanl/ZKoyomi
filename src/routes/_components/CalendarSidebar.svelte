<script lang="ts">
	import type { Calendar, Source } from '#lib/calendar/types.js';

	let {
		sources,
		calendars,
		visibilityError,
		onCreate,
		onSettings,
		settingsEnabled,
		onToggleCalendar
	}: {
		sources: Source[];
		calendars: Calendar[];
		visibilityError: string | null;
		onCreate: () => void;
		onSettings: (event: MouseEvent) => void;
		settingsEnabled: boolean;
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
	<div class="sidebar-footer">
		<button
			class="settings-button"
			aria-label="Settings"
			disabled={!settingsEnabled}
			title="Settings"
			onclick={onSettings}
		>
			<svg
				width="20"
				height="20"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.7"
				aria-hidden="true"
			>
				<path
					d="m9 3-.7 2.2-2 .9-2.1-.5-1.5 2.6 1.5 1.7-.2 2.2-1.5 1.7L4 16.4l2.2-.4 1.9 1.2.7 2.3h3l.7-2.3 1.9-1.2 2.2.4 1.5-2.6-1.5-1.7-.2-2.2 1.5-1.7-1.5-2.6-2.1.5-2-.9L12 3Z"
					transform="translate(1.5 1)"
				/>
				<circle cx="12" cy="12" r="3" />
			</svg>
		</button>
	</div>
</aside>

<style>
	.sidebar {
		display: flex;
		flex-direction: column;
		border-right: 1px solid var(--border);
		padding: 20px 14px;
		background: var(--surface);
	}

	.sidebar-footer {
		margin-top: auto;
		display: flex;
		justify-content: flex-end;
		padding-top: 20px;
	}
	.settings-button {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		background: var(--surface);
		cursor: pointer;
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
		border-radius: 999px;
		padding: 10px 14px;
		background: var(--surface);
		cursor: pointer;
		text-align: left;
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
		align-items: center;
		gap: 8px;
		padding: 7px 8px;
		font-size: 13px;
		cursor: pointer;
	}

	.calendar-toggle input {
		accent-color: var(--calendar-color);
	}

	.calendar-dot {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--calendar-color);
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
