<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Temporal } from 'temporal-polyfill';
	import type { TaskViewName } from '../../params.js';
	import type { CalendarItem } from '#lib/calendar/types.js';
	import { isRecurring } from '#lib/calendar/recurrence.js';
	import { getTaskContext } from '#lib/calendar/tasks/context.js';
	import {
		calendarSections,
		daySections,
		inboxSections,
		isOverdue,
		scheduledValue,
		today
	} from '#lib/calendar/tasks/derive.js';
	import {
		RECENT_COMPLETED_DAYS,
		mergeCompletedHistory
	} from '#lib/calendar/tasks/history.js';
	import {
		cursorAfter,
		type CompletedCursor
	} from '#lib/calendar/tasks/store.js';
	import { formatClockTime } from '#lib/calendar/time.js';
	import type { TimeFormat } from '#lib/calendar/preferences.js';
	import TaskTimeText from './TaskTimeText.svelte';
	import RepeatIcon from './RepeatIcon.svelte';

	export type TaskListViewTarget =
		{ kind: TaskViewName } | { kind: 'calendar'; calendarId: string };

	let { view }: { view: TaskListViewTarget } = $props();
	const tasks = getTaskContext();

	let overdueOpen = $state(true);
	let completedOpen = $state(false);
	let quickAddTitle = $state('');
	let quickAddError = $state<string | null>(null);
	let quickAddBusy = $state(false);
	let quickAddInput = $state<HTMLInputElement | null>(null);
	let older = $state<CalendarItem[]>([]);
	let historyEnd = $state(false);
	let historyLoading = $state(false);
	let historyError = $state<string | null>(null);
	let historyRequest = 0;

	const viewKey = $derived(
		view.kind === 'calendar' ? `calendar:${view.calendarId}` : view.kind
	);
	const calendarId = $derived(
		view.kind === 'calendar' ? view.calendarId : null
	);
	let timeFormat = $state<TimeFormat>('12-hour');
	const unsubscribeTimeFormat = tasks.timeFormat.subscribe((value) => {
		timeFormat = value;
	});
	onDestroy(unsubscribeTimeFormat);
	const viewedCalendar = $derived(
		calendarId === null
			? null
			: (tasks.calendars.find((calendar) => calendar.id === calendarId) ?? null)
	);
	const ready = $derived(tasks.calendarsLoaded && tasks.loaded);
	const noTaskLists = $derived(
		tasks.calendarsLoaded && tasks.calendars.length === 0
	);
	const notFound = $derived(
		calendarId !== null && tasks.calendarsLoaded && viewedCalendar === null
	);
	const destination = $derived(
		calendarId === null
			? tasks.defaultCalendar
			: viewedCalendar && !viewedCalendar.readOnly
				? viewedCalendar
				: null
	);
	const quickAddDate = $derived(
		view.kind === 'today'
			? today(tasks.clock)
			: view.kind === 'tomorrow'
				? today(tasks.clock).add({ days: 1 })
				: null
	);

	const inbox = $derived(
		view.kind === 'inbox' ? inboxSections(tasks.tasks) : null
	);
	const day = $derived(
		view.kind === 'today' || view.kind === 'tomorrow'
			? daySections(tasks.tasks, tasks.clock, view.kind)
			: null
	);
	const calendar = $derived(
		calendarId === null
			? null
			: calendarSections(tasks.tasks, calendarId, tasks.clock)
	);
	const completed = $derived(
		calendar
			? mergeCompletedHistory(calendar.completed, older, tasks.tasks)
			: (day?.completed ?? [])
	);
	const openCount = $derived(
		inbox
			? inbox.open.length
			: day
				? day.open.length + day.overdue.length
				: calendar
					? calendar.undated.length +
						calendar.groups.reduce((sum, group) => sum + group.items.length, 0)
					: 0
	);

	$effect.pre(() => {
		void viewKey;
		older = [];
		historyEnd = false;
		historyLoading = false;
		historyError = null;
		historyRequest += 1;
		completedOpen = false;
		quickAddError = null;
	});

	$effect(() => {
		void tasks.historyVersion;
		older = [];
		historyEnd = false;
		historyLoading = false;
		historyError = null;
		historyRequest += 1;
	});

	function historyCursor(): CompletedCursor {
		const last = completed.at(-1);
		return last
			? cursorAfter(last)
			: {
					before: tasks.clock.now.subtract({
						hours: RECENT_COMPLETED_DAYS * 24
					}),
					beforeId: null
				};
	}

	async function loadOlder(): Promise<void> {
		if (calendarId === null || historyEnd || historyLoading) return;
		const request = ++historyRequest;
		historyLoading = true;
		historyError = null;
		try {
			const page = await tasks.loadCompleted(calendarId, historyCursor());
			if (request !== historyRequest) return;
			if (page.length === 0) historyEnd = true;
			else older = [...older, ...page];
		} catch (error) {
			if (request !== historyRequest) return;
			historyError =
				error instanceof Error
					? error.message
					: 'Could not load completed tasks';
		} finally {
			if (request === historyRequest) historyLoading = false;
		}
	}

	function observeEnd(element: HTMLElement) {
		const observer = new IntersectionObserver((entries) => {
			if (entries.some((entry) => entry.isIntersecting) && !historyError) {
				void loadOlder();
			}
		});
		observer.observe(element);
		return () => observer.disconnect();
	}

	async function submitQuickAdd(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		const title = quickAddTitle.trim();
		if (!title || !destination || quickAddBusy) return;
		quickAddBusy = true;
		quickAddError = null;
		quickAddTitle = '';
		try {
			await tasks.quickAdd({
				title,
				calendarId: destination.id,
				date: quickAddDate
			});
		} catch (error) {
			quickAddTitle = title;
			quickAddError =
				error instanceof Error ? error.message : 'Could not add task';
		} finally {
			quickAddBusy = false;
			quickAddInput?.focus();
		}
	}

	function calendarFor(item: CalendarItem) {
		return tasks.calendars.find(
			(candidate) => candidate.id === item.calendarId
		);
	}

	function dayLabel(date: Temporal.PlainDate): string {
		const offset = date.since(today(tasks.clock)).days;
		if (offset === 0) return 'Today';
		if (offset === 1) return 'Tomorrow';
		if (offset === -1) return 'Yesterday';
		return new Intl.DateTimeFormat(undefined, {
			timeZone: 'UTC',
			weekday: 'short',
			month: 'short',
			day: 'numeric',
			...(date.year === today(tasks.clock).year ? {} : { year: 'numeric' })
		}).format(Date.UTC(date.year, date.month - 1, date.day));
	}

	function whenLabel(
		item: CalendarItem,
		showDate: boolean,
		format: TimeFormat
	): string {
		const value = scheduledValue(item);
		if (value === null) return '';
		if (value instanceof Temporal.PlainDate) {
			return showDate ? dayLabel(value) : '';
		}
		const { zone } = tasks.clock;
		const formatTime = (
			time: Temporal.ZonedDateTime,
			date?: Temporal.PlainDate
		) => {
			const label = formatClockTime(time, zone, format, 'task');
			return date ? `${dayLabel(date)}, ${label}` : label;
		};
		const start = item.task?.start;
		const end =
			item.task?.due ??
			(item.task?.timing === 'start-duration' ? item.end : null);
		if (
			start instanceof Temporal.ZonedDateTime &&
			end instanceof Temporal.ZonedDateTime
		) {
			const startDate = start.withTimeZone(zone).toPlainDate();
			const endDate = end.withTimeZone(zone).toPlainDate();
			const sameDay = startDate.equals(endDate);
			const from = formatTime(
				start,
				showDate || !sameDay ? startDate : undefined
			);
			const to = formatTime(end, sameDay ? undefined : endDate);
			return `${from} - ${to}`;
		}
		return formatTime(
			value,
			showDate ? value.withTimeZone(zone).toPlainDate() : undefined
		);
	}

	function rowWhen(
		item: CalendarItem,
		showDate: boolean,
		format: TimeFormat
	): string {
		const overdue =
			item.task?.status !== 'COMPLETED' && isOverdue(item, tasks.clock);
		return whenLabel(item, showDate || overdue, format);
	}

	function headingLabel(date: Temporal.PlainDate): string {
		const label = dayLabel(date);
		return label === 'Today' || label === 'Tomorrow' || label === 'Yesterday'
			? `${label} · ${new Intl.DateTimeFormat(undefined, {
					timeZone: 'UTC',
					weekday: 'short',
					month: 'short',
					day: 'numeric'
				}).format(Date.UTC(date.year, date.month - 1, date.day))}`
			: label;
	}
</script>

{#snippet row(item: CalendarItem, when: string)}
	{@const done = item.task?.status === 'COMPLETED'}
	{@const overdue = !done && isOverdue(item, tasks.clock)}
	{@const itemCalendar = calendarFor(item)}
	{@const pending = item.id.startsWith('pending:')}
	<li
		class="task-row"
		class:completed={done}
		class:editing={tasks.editingItemId === item.id}
		class:pending
		aria-busy={pending || undefined}
		data-task-id={item.id}
		style:--calendar-color={itemCalendar?.color ?? 'var(--accent)'}
	>
		<input
			class="task-check"
			type="checkbox"
			checked={done}
			disabled={item.readOnly}
			aria-label={done
				? `Mark ${item.title || 'task'} as not completed`
				: `Complete ${item.title || 'task'}`}
			onchange={() => void tasks.toggleCompletion(item)}
		/>
		<button
			class="task-open"
			disabled={pending}
			onclick={(event) =>
				tasks.openTask(
					item,
					(event.currentTarget.closest('li') as HTMLElement | null) ??
						event.currentTarget
				)}
		>
			<span class="task-title">{item.title || '(No title)'}</span>
			<span class="task-meta">
				{#if overdue}<span class="overdue-label">Overdue</span>{/if}
				{#if when}
					<span class="task-when" class:overdue-when={overdue}>
						<TaskTimeText value={when} />
					</span>
				{/if}
				<span class="calendar-dot" title={itemCalendar?.name} aria-hidden="true"
				></span>
				{#if itemCalendar && calendarId === null}
					<span class="visually-hidden">{itemCalendar.name}</span>
				{/if}
			</span>
			{#if isRecurring(item)}
				<span class="task-repeat" title="Repeats" aria-label="Repeats">
					<RepeatIcon />
				</span>
			{/if}
		</button>
	</li>
{/snippet}

{#snippet completedSection(items: CalendarItem[], showDate: boolean)}
	<section class="task-section completed-section">
		<h3>
			<button
				class="section-toggle"
				aria-expanded={completedOpen}
				aria-controls="completed-tasks"
				onclick={() => (completedOpen = !completedOpen)}
			>
				<span class="chevron" aria-hidden="true">›</span>
				Completed
				<span class="section-count">{items.length}</span>
			</button>
		</h3>
		<div id="completed-tasks" hidden={!completedOpen}>
			{#if completedOpen}
				<ul class="task-list">
					{#each items as item (item.id)}
						{@render row(item, rowWhen(item, showDate, timeFormat))}
					{/each}
				</ul>
				{#if calendarId !== null}
					{#if historyError}
						<p class="inline-error" role="alert">
							{historyError}
							<button class="link-button" onclick={() => void loadOlder()}>
								Retry
							</button>
						</p>
					{:else if historyLoading}
						<p class="muted" role="status">Loading older tasks…</p>
					{:else if historyEnd}
						{#if items.length === 0}
							<p class="muted">No completed tasks.</p>
						{/if}
					{:else}
						{#key older.length}
							<div class="history-sentinel" {@attach observeEnd}></div>
						{/key}
					{/if}
				{:else if items.length === 0}
					<p class="muted">No completed tasks.</p>
				{/if}
			{/if}
		</div>
	</section>
{/snippet}

<section
	class="task-view"
	data-task-view={view.kind}
	aria-label={view.kind === 'calendar'
		? `${viewedCalendar?.name ?? 'Task list'} tasks`
		: 'Tasks'}
>
	{#if noTaskLists}
		<div class="empty-state">
			<h2>No task lists are available</h2>
			<p>Connect a CalDAV calendar that supports tasks to use task views.</p>
		</div>
	{:else if notFound}
		<div class="empty-state">
			<h2>Task list not found</h2>
			<p>This calendar may have been removed. Choose another task list.</p>
		</div>
	{:else}
		{#if destination && tasks.calendarsLoaded}
			<form class="quick-add" onsubmit={submitQuickAdd}>
				<span class="quick-add-icon" aria-hidden="true">＋</span>
				<input
					bind:this={quickAddInput}
					bind:value={quickAddTitle}
					data-quick-add
					aria-label={calendarId === null
						? `Add a task to ${destination.name}`
						: 'Add a task'}
					placeholder={calendarId === null
						? `Add a task to ${destination.name}`
						: 'Add a task'}
					autocomplete="off"
					readonly={quickAddBusy}
				/>
			</form>
			{#if quickAddError}
				<p class="inline-error" role="alert">{quickAddError}</p>
			{/if}
		{/if}
		{#if tasks.error}
			<p class="inline-error" role="alert">
				{tasks.error}
				<button class="link-button" onclick={() => void tasks.reload()}>
					Retry
				</button>
			</p>
		{/if}
		{#if !ready}
			{#if !tasks.error}<p class="muted" role="status">Loading tasks…</p>{/if}
		{:else}
			{#if day && day.overdue.length > 0}
				<section class="task-section overdue-section">
					<h3>
						<button
							class="section-toggle"
							aria-expanded={overdueOpen}
							aria-controls="overdue-tasks"
							onclick={() => (overdueOpen = !overdueOpen)}
						>
							<span class="chevron" aria-hidden="true">›</span>
							Overdue
							<span class="section-count">{day.overdue.length}</span>
						</button>
					</h3>
					<ul id="overdue-tasks" class="task-list" hidden={!overdueOpen}>
						{#each day.overdue as item (item.id)}
							{@render row(item, rowWhen(item, true, timeFormat))}
						{/each}
					</ul>
				</section>
			{/if}

			{#if inbox}
				<ul class="task-list" aria-label="Inbox tasks">
					{#each inbox.open as item (item.id)}
						{@render row(item, rowWhen(item, false, timeFormat))}
					{/each}
				</ul>
			{:else if day}
				<section class="task-section">
					{#if day.overdue.length > 0}
						<h3 class="section-heading">{headingLabel(day.date)}</h3>
					{/if}
					<ul class="task-list" aria-label={`${headingLabel(day.date)} tasks`}>
						{#each day.open as item (item.id)}
							{@render row(item, rowWhen(item, false, timeFormat))}
						{/each}
					</ul>
					{#if day.open.length === 0 && day.overdue.length > 0}
						<p class="muted">Nothing else is scheduled for today.</p>
					{/if}
				</section>
			{:else if calendar}
				{#if calendar.undated.length > 0}
					<section class="task-section">
						<h3 class="section-heading">No date</h3>
						<ul class="task-list">
							{#each calendar.undated as item (item.id)}
								{@render row(item, rowWhen(item, false, timeFormat))}
							{/each}
						</ul>
					</section>
				{/if}
				{#each calendar.groups as group (group.date.toString())}
					<section class="task-section">
						<h3
							class="section-heading"
							class:past={Temporal.PlainDate.compare(
								group.date,
								today(tasks.clock)
							) < 0}
						>
							{headingLabel(group.date)}
						</h3>
						<ul class="task-list">
							{#each group.items as item (item.id)}
								{@render row(item, rowWhen(item, false, timeFormat))}
							{/each}
						</ul>
					</section>
				{/each}
			{/if}

			{#if openCount === 0}
				<p class="muted empty-list">
					{view.kind === 'inbox'
						? 'No tasks without a date.'
						: view.kind === 'calendar'
							? 'No open tasks.'
							: `Nothing scheduled for ${view.kind}.`}
				</p>
			{/if}

			{#if view.kind !== 'inbox'}
				{@render completedSection(completed, calendarId !== null)}
			{/if}
		{/if}
	{/if}
</section>

<style>
	.task-view {
		min-width: 0;
		min-height: calc(100dvh - 64px);
		box-sizing: border-box;
		padding: 18px 24px 48px;
		background: var(--surface);
	}

	.task-view > * {
		max-width: 760px;
	}

	.quick-add {
		display: flex;
		align-items: center;
		gap: 10px;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		margin-bottom: 18px;
		padding: 0 12px;
		background: var(--surface);
	}

	.quick-add:focus-within {
		border-color: var(--accent);
	}

	.quick-add-icon {
		color: var(--text-muted);
	}

	.quick-add input {
		min-width: 0;
		flex: 1;
		height: 38px;
		border: 0;
		padding: 0;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 14px;
		outline: none;
	}

	.task-section {
		margin-bottom: 18px;
	}

	h3 {
		margin: 0;
	}

	.section-heading {
		margin: 0 0 4px;
		padding: 6px 8px;
		color: var(--text-muted);
		font-size: 12px;
		font-weight: 600;
		letter-spacing: 0.02em;
		text-transform: uppercase;
	}

	.section-heading.past {
		color: var(--danger);
	}

	.section-toggle {
		display: flex;
		align-items: center;
		gap: 6px;
		border: 0;
		border-radius: var(--radius-small);
		padding: 6px 8px;
		background: transparent;
		color: var(--text-muted);
		font: inherit;
		font-size: 12px;
		font-weight: 600;
		letter-spacing: 0.02em;
		text-transform: uppercase;
		cursor: pointer;
	}

	.overdue-section .section-toggle {
		color: var(--danger);
	}

	.section-toggle:hover {
		background: var(--surface-canvas);
	}

	.section-toggle:focus-visible,
	.task-open:focus-visible,
	.link-button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}

	.chevron {
		display: inline-block;
		transition: transform 120ms ease;
	}

	.section-toggle[aria-expanded='true'] .chevron {
		transform: rotate(90deg);
	}

	.section-count {
		font-weight: 500;
	}

	.task-list {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.task-row {
		display: flex;
		min-width: 0;
		align-items: flex-start;
		gap: 10px;
		border-bottom: 1px solid var(--border);
		padding: 0 8px;
		--task-check-size: 16px;
		--task-line-height: 21px;
		--task-row-padding: 10px;
	}

	/* The checkbox sits on the title's first line (nudged 1px up so it centres on
	   the glyphs rather than the line box) and stays there when the row wraps. */
	.task-row .task-check {
		margin-top: calc(
			var(--task-row-padding) +
				(var(--task-line-height) - var(--task-check-size)) / 2 - 1px
		);
	}

	.task-row.editing {
		background: color-mix(in srgb, var(--accent) 10%, var(--surface));
	}

	.task-open {
		display: flex;
		min-width: 0;
		flex: 1;
		align-items: flex-start;
		gap: 8px;
		border: 0;
		padding: var(--task-row-padding) 0;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 14px;
		line-height: var(--task-line-height);
		text-align: left;
		cursor: pointer;
	}

	.task-title {
		min-width: 0;
		flex: 1;
		overflow-wrap: anywhere;
	}

	.task-repeat {
		display: flex;
		min-height: var(--task-line-height);
		flex: 0 0 auto;
		align-items: center;
		color: var(--text-muted);
	}

	.task-meta {
		display: flex;
		flex: 0 1 auto;
		max-width: 60%;
		align-items: flex-start;
		gap: 8px;
		color: var(--text-muted);
		font-size: 12px;
		white-space: nowrap;
	}

	.task-when {
		white-space: normal;
	}

	.overdue-label,
	.overdue-when {
		color: var(--danger);
	}

	.overdue-label {
		font-weight: 600;
	}

	.calendar-dot {
		flex: 0 0 auto;
		width: 8px;
		height: 8px;
		margin-top: calc((var(--task-line-height) - 8px) / 2);
		border-radius: 50%;
		background: var(--calendar-color);
	}

	.task-row.pending {
		opacity: 0.6;
	}

	.task-open:disabled {
		cursor: default;
	}

	.task-row.completed .task-title {
		color: var(--text-muted);
		text-decoration: line-through;
	}

	.task-row.completed .task-meta {
		opacity: 0.7;
	}

	.muted {
		margin: 8px;
		color: var(--text-muted);
		font-size: 13px;
	}

	.empty-list {
		margin: 12px 8px 24px;
	}

	.inline-error {
		margin: 8px;
		color: var(--danger);
		font-size: 13px;
	}

	.link-button {
		border: 0;
		padding: 0;
		margin-left: 6px;
		background: transparent;
		color: var(--accent);
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}

	.history-sentinel {
		height: 1px;
	}

	.empty-state {
		padding: 40px 8px;
	}

	.empty-state h2 {
		margin: 0 0 8px;
		font-size: 18px;
	}

	.empty-state p {
		margin: 0;
		color: var(--text-muted);
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	@media (max-width: 760px) {
		.task-view {
			padding: 14px 12px 40px;
		}
	}
</style>
