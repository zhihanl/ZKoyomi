<script lang="ts">
	import { resolve } from '$app/paths';
	import favicon from '#lib/assets/favicon.svg';

	/** The brand link and the Calendar / Tasks switch at the top of the sidebar. */
	let {
		mode,
		lastTaskView,
		overdueCount,
		onNavigate
	}: {
		mode: 'calendar' | 'tasks';
		/** The task view to return to: a named view or `calendar:<id>`. */
		lastTaskView: string;
		overdueCount: number;
		onNavigate: () => void;
	} = $props();

	const lastCalendarId = $derived(
		lastTaskView.startsWith('calendar:') ? lastTaskView.slice(9) : null
	);
	const lastNamedView = $derived(
		(['inbox', 'today', 'tomorrow'] as const).find(
			(view) => view === lastTaskView
		) ?? 'today'
	);
</script>

<a class="brand" href={resolve('/')} aria-label="ZKoyomi home">
	<img src={favicon} alt="" width="24" height="24" />
	ZKoyomi
</a>
<nav class="view-switch" aria-label="Application views">
	<a
		href={resolve('/')}
		aria-current={mode === 'calendar' ? 'page' : undefined}
		onclick={onNavigate}
	>
		Calendar
	</a>
	<a
		href={lastCalendarId !== null
			? resolve('/tasks/calendar/[id]', { id: lastCalendarId })
			: resolve('/tasks/[view=taskView]', { view: lastNamedView })}
		aria-current={mode === 'tasks' ? 'page' : undefined}
		aria-describedby={overdueCount > 0 ? 'tasks-overdue-count' : undefined}
		onclick={onNavigate}
	>
		Tasks
		{#if overdueCount > 0}
			<span class="badge overdue" aria-hidden="true">{overdueCount}</span>
			<span id="tasks-overdue-count" hidden>
				{overdueCount} overdue {overdueCount === 1 ? 'task' : 'tasks'}
			</span>
		{/if}
	</a>
</nav>

<style>
	.brand {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 12px 26px;
		color: var(--text);
		font-size: 18px;
		font-weight: 650;
		text-decoration: none;
	}
	.view-switch {
		display: flex;
		height: 28px;
		flex: 0 0 28px;
		box-sizing: border-box;
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		margin: 0 4px 26px;
		background: var(--surface);
	}
	.view-switch a {
		display: flex;
		min-width: 0;
		flex: 1;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding: 0 4px;
		color: var(--text-muted);
		font-size: 13px;
		text-decoration: none;
	}
	.view-switch a + a {
		border-left: 1px solid var(--border);
	}
	.view-switch a[aria-current='page'] {
		background: var(--surface-raised);
		color: var(--text);
		font-weight: 600;
	}
	/* Narrow screens switch views from the floating dock instead. */
	@media (max-width: 760px) {
		.view-switch {
			display: none;
		}
	}
	a:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
</style>
