<script lang="ts">
	let {
		viewMode,
		rangeTitle,
		sidebarOpen,
		onToggleSidebar,
		onNavigate,
		onGoToday,
		onSearch,
		onSettings,
		settingsEnabled,
		onViewModeChange,
		taskTitle = null,
		height = $bindable(64),
		narrowScreen = false
	}: {
		viewMode: 'week' | 'three-day' | 'day';
		rangeTitle: string;
		sidebarOpen: boolean;
		onToggleSidebar: () => void;
		onNavigate: (direction: -1 | 1) => void;
		onGoToday: () => void;
		onSearch: () => void;
		onSettings: (event: MouseEvent) => void;
		settingsEnabled: boolean;
		onViewModeChange: (mode: 'week' | 'three-day' | 'day') => void;
		taskTitle?: string | null;
		height?: number;
		/** Narrow screens show Day only, so the view dropdown is omitted. */
		narrowScreen?: boolean;
	} = $props();

	const viewLabels = {
		day: 'Day',
		'three-day': '3 days',
		week: 'Week'
	} as const;

	function changeView(mode: string): void {
		if (mode === 'week' || mode === 'three-day' || mode === 'day') {
			onViewModeChange(mode);
		}
	}
</script>

{#snippet chevron(path: string)}
	<svg
		width="14"
		height="14"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		<path d={path} />
	</svg>
{/snippet}

<header
	class="toolbar"
	class:narrow={narrowScreen}
	class:tasks={taskTitle !== null}
	bind:offsetHeight={height}
>
	<div class="toolbar-heading">
		<button
			class="sidebar-toggle"
			aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
			aria-expanded={sidebarOpen}
			aria-controls="calendar-sidebar"
			onclick={onToggleSidebar}
		>
			<svg
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.7"
				aria-hidden="true"
			>
				<rect x="3" y="4" width="18" height="16" rx="2" />
				<path d="M9 4v16" />
			</svg>
		</button>
		<h1>{taskTitle ?? rangeTitle}</h1>
	</div>
	<nav class="toolbar-controls" aria-label="Calendar controls">
		{#if taskTitle === null}
			<div class="date-navigation" aria-label="Date navigation">
				<button
					class="range-button"
					aria-label="Previous range"
					onclick={() => onNavigate(-1)}
				>
					{@render chevron('M15 6l-6 6 6 6')}
				</button>
				<button class="today-button" onclick={onGoToday}>Today</button>
				<button
					class="range-button"
					aria-label="Next range"
					onclick={() => onNavigate(1)}
				>
					{@render chevron('M9 6l6 6-6 6')}
				</button>
			</div>
			<button
				class="search-button"
				aria-label="Search entries"
				title="Search entries (/)"
				onclick={onSearch}
			>
				<svg
					width="16"
					height="16"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					stroke-linecap="round"
					aria-hidden="true"
				>
					<circle cx="11" cy="11" r="6.5" />
					<path d="m20 20-4-4" />
				</svg>
			</button>
			{#if !narrowScreen}
				<span class="view-select-wrap">
					<!-- Every label is stacked in the sizer so the control keeps one width. -->
					<span class="view-select-sizer" aria-hidden="true">
						<span>{viewLabels.day}</span>
						<span>{viewLabels['three-day']}</span>
						<span>{viewLabels.week}</span>
					</span>
					<select
						class="view-select"
						aria-label="Calendar view"
						value={viewMode}
						onchange={(event) => changeView(event.currentTarget.value)}
					>
						<option value="day">{viewLabels.day}</option>
						<option value="three-day">{viewLabels['three-day']}</option>
						<option value="week">{viewLabels.week}</option>
					</select>
					<span class="view-select-chevron">
						{@render chevron('m6 9 6 6 6-6')}
					</span>
				</span>
			{/if}
		{/if}
		<button
			class="settings-button"
			disabled={!settingsEnabled}
			aria-label="Settings"
			title="Settings"
			onclick={onSettings}
		>
			<svg
				width="16"
				height="16"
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
		min-height: calc(64px + var(--safe-area-top));
		flex-shrink: 0;
		align-items: center;
		gap: 16px;
		border-bottom: 1px solid var(--border);
		padding: 0 10px;
		padding-top: var(--safe-area-top);
		background: var(--surface);
	}

	.toolbar-heading {
		display: flex;
		min-width: 0;
		flex: 1;
		align-items: center;
		gap: 10px;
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
		height: 28px;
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
	.sidebar-toggle,
	.search-button,
	.settings-button {
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		background: var(--surface);
		cursor: pointer;
	}

	.date-navigation button {
		min-width: 28px;
		border: 0;
		border-radius: 0;
		padding: 0 8px;
	}

	.date-navigation button + button {
		border-left: 1px solid var(--border);
	}

	.date-navigation .range-button {
		display: grid;
		place-items: center;
		padding: 0;
	}

	.date-navigation button:first-child {
		border-radius: var(--radius-small) 0 0 var(--radius-small);
	}

	.date-navigation button:last-child {
		border-radius: 0 var(--radius-small) var(--radius-small) 0;
	}

	/* Explicit centring: Windows browsers offset default button text within the flex row. */
	.date-navigation .today-button {
		display: grid;
		min-width: 50px;
		place-items: center;
		line-height: 1;
		font-size: 13px;
	}

	.view-select-wrap {
		position: relative;
		display: inline-grid;
		height: 28px;
		flex: 0 0 auto;
	}

	/* The sizer and the select share one grid cell, so the cell is as wide as the
	   longest label or the select's own rendering, whichever is larger: the label
	   can never clip, and the select stays in flow when focused. */
	.view-select-sizer,
	.view-select {
		grid-area: 1 / 1;
		box-sizing: border-box;
		padding: 0 26px 0 9px;
		font-size: 13px;
	}

	.view-select-sizer {
		display: grid;
		visibility: hidden;
		white-space: nowrap;
	}

	.view-select-sizer span {
		grid-area: 1 / 1;
	}

	.view-select {
		width: 100%;
		min-width: max-content;
		height: 28px;
		margin: 0;
		appearance: none;
		text-overflow: clip;
	}

	.view-select-chevron {
		position: absolute;
		top: 0;
		right: 7px;
		bottom: 0;
		display: grid;
		place-items: center;
		pointer-events: none;
	}

	.settings-button,
	.search-button,
	.sidebar-toggle {
		display: grid;
		width: 28px;
		height: 28px;
		flex: 0 0 28px;
		place-items: center;
		padding: 0;
	}

	.date-navigation button:hover,
	.view-select:hover,
	.sidebar-toggle:hover,
	.search-button:hover,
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
		.toolbar {
			gap: 8px;
			padding: calc(8px + var(--safe-area-top)) 10px 8px;
		}

		.toolbar:not(.tasks) h1 {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		h1 {
			font-size: 14px;
			line-height: 1.25;
			white-space: normal;
			overflow-wrap: anywhere;
		}

		.toolbar-controls {
			justify-content: flex-end;
			gap: 6px;
		}

		.date-navigation {
			height: 42px;
		}

		.view-select-wrap,
		.view-select {
			height: 40px;
		}

		.date-navigation button {
			min-width: 36px;
		}

		.settings-button,
		.search-button,
		.sidebar-toggle {
			width: 40px;
			height: 40px;
			flex-basis: 40px;
		}
	}
</style>
