<script lang="ts">
	import { resolve } from '$app/paths';

	/** Inbox / Today / Tomorrow links with task counts, shown in Tasks mode. */
	let {
		views,
		currentView,
		showDivider,
		onNavigate
	}: {
		views: {
			key: 'inbox' | 'today' | 'tomorrow';
			label: string;
			count: number;
			overdue: number;
		}[];
		currentView: string | null;
		/** A rule separates the views from the task calendars below. */
		showDivider: boolean;
		onNavigate: () => void;
	} = $props();
</script>

<nav aria-label="Task views">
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
							({view.count}
							{view.count === 1 ? 'task' : 'tasks'}{view.overdue > 0
								? `, ${view.overdue} overdue`
								: ''})
						</span>
					{/if}
				</a>
			</li>
		{/each}
	</ul>
</nav>
{#if showDivider}
	<hr />
{/if}

<style>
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
		padding: 7px 12px;
		color: var(--text);
		font-size: 13px;
		text-decoration: none;
	}
	.task-link:hover,
	.task-link[aria-current='page'] {
		background: var(--surface-canvas);
	}
	.task-link[aria-current='page'] {
		font-weight: 600;
	}
	.task-link-label {
		min-width: 0;
		flex: 1;
		overflow-wrap: anywhere;
	}
	.task-link[aria-current='page'] .badge {
		background: var(--surface);
	}
	.task-link[aria-current='page'] .badge.overdue {
		background: var(--danger);
		color: var(--surface);
	}
	hr {
		margin: 14px 12px 18px;
		border: 0;
		border-top: 1px solid var(--border);
	}
	a:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
</style>
