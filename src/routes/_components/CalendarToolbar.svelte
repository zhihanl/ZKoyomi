<script lang="ts">
	import { resolve } from '$app/paths';

	let {
		viewMode,
		rangeTitle,
		onNavigate,
		onGoToday,
		onSettings,
		settingsEnabled,
		onViewModeChange
	}: {
		viewMode: 'week' | 'three-day' | 'day';
		rangeTitle: string;
		onNavigate: (direction: -1 | 1) => void;
		onGoToday: () => void;
		onSettings: (event: MouseEvent) => void;
		settingsEnabled: boolean;
		onViewModeChange: (mode: 'week' | 'three-day' | 'day') => void;
	} = $props();

	function changeView(mode: string): void {
		if (mode === 'week' || mode === 'three-day' || mode === 'day') {
			onViewModeChange(mode);
		}
	}
</script>

<header class="toolbar">
	<div class="toolbar-heading">
		<a class="brand" href={resolve('/')} aria-label="ZKoyomi home">ZKoyomi</a>
		<h1>{rangeTitle}</h1>
	</div>
	<nav class="toolbar-controls" aria-label="Calendar controls">
		<div class="date-navigation" aria-label="Date navigation">
			<button aria-label="Previous range" onclick={() => onNavigate(-1)}>
				‹
			</button>
			<button class="today-button" onclick={onGoToday}>Today</button>
			<button aria-label="Next range" onclick={() => onNavigate(1)}>›</button>
		</div>
		<select
			class="view-select"
			class:view-day={viewMode === 'day'}
			class:view-three-day={viewMode === 'three-day'}
			class:view-week={viewMode === 'week'}
			aria-label="Calendar view"
			value={viewMode}
			onchange={(event) => changeView(event.currentTarget.value)}
		>
			<option value="day">Day</option>
			<option value="three-day">3 days</option>
			<option value="week">Week</option>
		</select>
		<button
			class="settings-button"
			disabled={!settingsEnabled}
			aria-label="Settings"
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
	</nav>
</header>

<style>
	.toolbar {
		position: sticky;
		z-index: 5;
		top: 0;
		display: flex;
		min-height: 64px;
		align-items: center;
		gap: 16px;
		border-bottom: 1px solid var(--border);
		padding: 0 22px;
		background: var(--surface);
	}

	.toolbar-heading {
		position: relative;
		display: flex;
		min-width: 0;
		flex: 1;
		align-items: center;
		padding-left: calc(var(--sidebar-width, 220px) - 22px);
	}

	.brand {
		position: absolute;
		top: 50%;
		left: 0;
		flex: 0 0 auto;
		color: var(--text);
		font-size: 18px;
		font-weight: 650;
		text-decoration: none;
		transform: translateY(-50%);
	}

	h1 {
		min-width: 0;
		overflow: hidden;
		margin: 0;
		font-size: 16px;
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.toolbar-controls {
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		gap: 8px;
	}

	.date-navigation {
		display: flex;
		height: 34px;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		background: var(--surface);
	}

	button,
	.view-select {
		color: var(--text);
		font: inherit;
		font-size: 13px;
	}

	.date-navigation button,
	.view-select,
	.settings-button {
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		background: var(--surface);
		cursor: pointer;
	}

	.date-navigation button {
		min-width: 34px;
		border: 0;
		border-radius: 0;
		padding: 0 8px;
	}

	.date-navigation button + button {
		border-left: 1px solid var(--border);
	}

	.date-navigation button:first-child {
		font-size: 20px;
		border-radius: var(--radius-small) 0 0 var(--radius-small);
	}

	.date-navigation button:last-child {
		font-size: 20px;
		border-radius: 0 var(--radius-small) var(--radius-small) 0;
	}

	.date-navigation .today-button {
		min-width: 58px;
		font-size: 13px;
	}

	.view-select {
		flex: 0 0 auto;
		height: 34px;
		padding: 0 25px 0 9px;
	}

	.view-select.view-day {
		width: 60px;
	}

	.view-select.view-three-day {
		width: 78px;
	}

	.view-select.view-week {
		width: 70px;
	}

	.settings-button {
		display: grid;
		width: 34px;
		height: 34px;
		place-items: center;
		padding: 0;
	}

	.date-navigation button:hover,
	.view-select:hover,
	.settings-button:hover:not(:disabled) {
		background: var(--surface-raised);
	}

	button:focus-visible,
	.view-select:focus-visible {
		position: relative;
		z-index: 1;
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	button:disabled {
		cursor: not-allowed;
		opacity: 0.55;
	}

	@media (max-width: 760px) {
		.brand {
			display: none;
		}

		.toolbar-heading {
			padding-left: 0;
		}

		.toolbar {
			gap: 8px;
			padding: 0 10px;
		}

		.toolbar-heading h1 {
			font-size: 13px;
		}

		.toolbar-controls {
			gap: 5px;
		}

		.date-navigation button {
			min-width: 30px;
			padding: 0 5px;
		}

		.date-navigation .today-button {
			min-width: 50px;
		}

		.view-select {
			padding-right: 20px;
		}

		.view-select.view-day {
			width: 55px;
		}

		.view-select.view-three-day {
			width: 73px;
		}

		.view-select.view-week {
			width: 65px;
		}
	}
</style>
