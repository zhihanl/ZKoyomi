<script lang="ts">
	import { resolve } from '$app/paths';

	let {
		viewMode,
		rangeTitle,
		onNavigate,
		onGoToday,
		onViewModeChange
	}: {
		viewMode: 'week' | 'day';
		rangeTitle: string;
		onNavigate: (direction: -1 | 1) => void;
		onGoToday: () => void;
		onViewModeChange: (mode: 'week' | 'day') => void;
	} = $props();
</script>

<header class="toolbar">
	<a class="brand" href={resolve('/')} aria-label="ZKoyomi home">ZKoyomi</a>
	<div class="toolbar-navigation">
		<button
			class="icon-button"
			aria-label="Previous range"
			onclick={() => onNavigate(-1)}
		>
			‹
		</button>
		<button class="today-button" onclick={onGoToday}>Today</button>
		<button
			class="icon-button"
			aria-label="Next range"
			onclick={() => onNavigate(1)}
		>
			›
		</button>
		<h1>{rangeTitle}</h1>
	</div>
	<div class="view-switch" aria-label="Calendar view">
		<button
			class:active={viewMode === 'week'}
			onclick={() => onViewModeChange('week')}
		>
			Week
		</button>
		<button
			class:active={viewMode === 'day'}
			onclick={() => onViewModeChange('day')}
		>
			Day
		</button>
	</div>
</header>

<style>
	.toolbar {
		position: sticky;
		z-index: 5;
		top: 0;
		display: flex;
		height: 64px;
		align-items: center;
		gap: 28px;
		border-bottom: 1px solid var(--border);
		padding: 0 22px;
		background: var(--surface);
	}

	.brand {
		color: var(--text);
		font-size: 18px;
		font-weight: 650;
		text-decoration: none;
	}

	.toolbar-navigation {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.toolbar-navigation h1 {
		min-width: 230px;
		margin: 0 0 0 10px;
		font-size: 17px;
		font-weight: 600;
	}

	button {
		color: inherit;
		font: inherit;
	}

	.icon-button,
	.today-button,
	.view-switch button {
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		background: var(--surface);
		cursor: pointer;
	}

	.icon-button {
		width: 32px;
		height: 32px;
		font-size: 20px;
		line-height: 1;
	}

	.today-button {
		height: 32px;
		padding: 0 12px;
		font-size: 13px;
	}

	.view-switch {
		display: flex;
		gap: 2px;
		margin-left: auto;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 2px;
	}

	.view-switch button {
		border: 0;
		padding: 6px 12px;
		font-size: 13px;
	}

	.view-switch button.active {
		background: var(--surface-raised);
		color: var(--accent);
		font-weight: 600;
	}

	@media (max-width: 760px) {
		.toolbar {
			gap: 10px;
			padding: 0 10px;
		}

		.toolbar-navigation {
			gap: 4px;
		}

		.toolbar-navigation h1 {
			min-width: 0;
			font-size: 13px;
		}
	}
</style>
