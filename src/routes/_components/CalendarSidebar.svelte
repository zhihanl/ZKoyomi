<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Calendar, Source } from '#lib/calendar/types.js';
	import type { TaskCounts } from '#lib/calendar/tasks/derive.js';

	let {
		mode,
		currentView,
		lastTaskView,
		sources,
		calendars,
		taskCounts,
		visibilityError,
		onToggleCalendar,
		onNavigate
	}: {
		mode: 'calendar' | 'tasks';
		/** `inbox`, `today`, `tomorrow`, or `calendar:<id>` for the open task view. */
		currentView: string | null;
		/** The task view Tasks returns to, in the same form as `currentView`. */
		lastTaskView: string;
		sources: Source[];
		calendars: Calendar[];
		taskCounts: TaskCounts | null;
		visibilityError: string | null;
		onToggleCalendar: (calendarId: string) => void;
		onNavigate: () => void;
	} = $props();

	const taskCalendars = $derived(
		calendars.filter((calendar) => calendar.supports.tasks)
	);
	const taskSources = $derived(
		sources.filter((source) =>
			taskCalendars.some((calendar) => calendar.sourceId === source.id)
		)
	);
	const views = $derived([
		{
			key: 'inbox' as const,
			label: 'Inbox',
			count: taskCounts?.inbox ?? 0,
			overdue: 0
		},
		{
			key: 'today' as const,
			label: 'Today',
			count: taskCounts?.today ?? 0,
			overdue: taskCounts?.overdue ?? 0
		},
		{
			key: 'tomorrow' as const,
			label: 'Tomorrow',
			count: taskCounts?.tomorrow ?? 0,
			overdue: 0
		}
	]);
	const lastCalendarId = $derived(
		lastTaskView.startsWith('calendar:')
			? lastTaskView.slice('calendar:'.length)
			: null
	);
	const lastNamedView = $derived(
		views.find((view) => view.key === lastTaskView)?.key ?? 'today'
	);
	function countDescription(count: number, overdue: number): string {
		const tasks = `${count} ${count === 1 ? 'task' : 'tasks'}`;
		return overdue > 0 ? `${tasks}, ${overdue} overdue` : tasks;
	}
</script>

<aside class="sidebar" aria-label={mode === 'tasks' ? 'Tasks' : 'Calendars'}>
	<a class="brand" href={resolve('/')} aria-label="ZKoyomi home">ZKoyomi</a>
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
			onclick={onNavigate}
		>
			Tasks
		</a>
	</nav>
	{#if mode === 'tasks'}
		<nav class="task-nav" aria-label="Task views">
			<ul>
				{#each views as view (view.key)}
					<li>
						<a
							class="task-link"
							href={resolve('/tasks/[view=taskView]', { view: view.key })}
							aria-current={currentView === view.key ? 'page' : undefined}
							onclick={onNavigate}
						>
							<span class="task-link-label">{view.label}</span>
							{#if view.count > 0}
								<span
									class="badge"
									class:overdue={view.overdue > 0}
									aria-hidden="true"
								>
									{view.count}
								</span>
								<span class="visually-hidden">
									({countDescription(view.count, view.overdue)})
								</span>
							{/if}
						</a>
					</li>
				{/each}
			</ul>
			{#if taskSources.length > 0}<hr />{/if}
			{#each taskSources as source (source.id)}
				<section class="calendar-source">
					<h3>{source.name}</h3>
					<ul>
						{#each taskCalendars.filter((calendar) => calendar.sourceId === source.id) as calendar (calendar.id)}
							<li>
								<a
									class="task-link"
									href={resolve('/tasks/calendar/[id]', { id: calendar.id })}
									aria-current={currentView === `calendar:${calendar.id}`
										? 'page'
										: undefined}
									onclick={onNavigate}
								>
									<span
										class="calendar-dot"
										style:--calendar-color={calendar.color}
									></span>
									<span class="task-link-label">{calendar.name}</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/each}
		</nav>
	{:else}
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
	{/if}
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
		box-sizing: border-box;
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		margin-bottom: 26px;
		background: var(--surface);
	}

	.view-switch a {
		display: flex;
		min-width: 0;
		flex: 1;
		align-items: center;
		justify-content: center;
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

	.view-switch a:focus-visible,
	.task-link:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.task-link {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 8px;
		border-radius: var(--radius-small);
		padding: 7px 8px;
		color: var(--text);
		font-size: 13px;
		text-decoration: none;
	}

	.task-link:hover {
		background: var(--surface-canvas);
	}

	.task-link[aria-current='page'] {
		background: var(--surface-canvas);
		font-weight: 600;
	}

	.task-link-label {
		min-width: 0;
		flex: 1;
		overflow-wrap: anywhere;
	}

	.badge {
		flex: 0 0 auto;
		min-width: 18px;
		border-radius: 9px;
		padding: 1px 6px;
		box-sizing: border-box;
		background: var(--surface-canvas);
		color: var(--text-muted);
		font-size: 11px;
		font-weight: 600;
		text-align: center;
	}

	.task-link[aria-current='page'] .badge {
		background: var(--surface);
	}

	.badge.overdue,
	.task-link[aria-current='page'] .badge.overdue {
		background: var(--danger);
		color: var(--surface);
	}

	hr {
		margin: 14px 8px 18px;
		border: 0;
		border-top: 1px solid var(--border);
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
		color: var(--danger);
		font-size: 12px;
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
