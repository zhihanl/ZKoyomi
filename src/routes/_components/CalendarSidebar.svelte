<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { on } from 'svelte/events';
	import { resolve } from '$app/paths';
	import favicon from '#lib/assets/favicon.svg';
	import type { Calendar, Source } from '#lib/calendar/types.js';
	import type { TaskCounts } from '#lib/calendar/tasks/derive.js';
	import {
		reconcilePresentation,
		taskCalendarOrder,
		type CalendarPresentation,
		type PresentationMutation
	} from '#lib/calendar/presentation.js';
	import SidebarActions from './SidebarActions.svelte';
	import MiniCalendar from './MiniCalendar.svelte';
	import { formatClockTime } from '#lib/calendar/time.js';
	import { describeTimeZone } from '#lib/calendar/time-zones.js';
	import type { TimeFormat } from '#lib/calendar/preferences.js';
	import type { PlainDate, ZonedDateTime } from '#lib/calendar/types.js';

	let {
		mode,
		currentView,
		lastTaskView,
		sources,
		calendars,
		taskCounts,
		visibilityError,
		presentation,
		presentationError,
		presentationBusy,
		resolvedTheme,
		focusDate,
		today,
		firstDayOfWeek,
		displayZone,
		clockZones,
		now,
		timeFormat,
		dropDate,
		onSelectDate,
		onToggleCalendar,
		onSetVisibility,
		onMutation,
		onNavigate
	}: {
		mode: 'calendar' | 'tasks';
		currentView: string | null;
		lastTaskView: string;
		sources: Source[];
		calendars: Calendar[];
		taskCounts: TaskCounts | null;
		visibilityError: string | null;
		presentation: CalendarPresentation;
		presentationError: string | null;
		presentationBusy: boolean;
		resolvedTheme: import('#lib/calendar/preferences.js').ResolvedTheme;
		focusDate: PlainDate;
		today: PlainDate;
		firstDayOfWeek: number;
		displayZone: string;
		clockZones: string[];
		now: ZonedDateTime;
		timeFormat: TimeFormat;
		dropDate: string | null;
		onSelectDate: (date: PlainDate) => void;
		onToggleCalendar: (id: string) => void;
		onSetVisibility: (ids: string[], visible: boolean) => void;
		onMutation: (mutation: PresentationMutation) => Promise<boolean>;
		onNavigate: () => void;
	} = $props();
	const organised = $derived(
		reconcilePresentation(
			presentation,
			calendars.map((entry) => entry.id)
		)
	);
	const byId = $derived(new Map(calendars.map((entry) => [entry.id, entry])));
	// Tasks lists task calendars flat in their own saved order; groups are a
	// Calendar-mode feature.
	const sections = $derived(
		mode === 'tasks'
			? [{ id: null, name: '', calendarIds: taskCalendarOrder(organised) }]
			: [
					{ id: null, name: '', calendarIds: organised.ungrouped },
					...organised.groups
				]
	);
	const overdueCount = $derived(taskCounts?.overdue ?? 0);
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
			overdue: overdueCount
		},
		{
			key: 'tomorrow' as const,
			label: 'Tomorrow',
			count: taskCounts?.tomorrow ?? 0,
			overdue: 0
		}
	]);
	const lastCalendarId = $derived(
		lastTaskView.startsWith('calendar:') ? lastTaskView.slice(9) : null
	);
	const lastNamedView = $derived(
		views.find((view) => view.key === lastTaskView)?.key ?? 'today'
	);
	let root: HTMLElement;
	let addButton = $state<HTMLButtonElement | undefined>();
	let editInput: HTMLInputElement;
	let collapsed = $state<string[]>([]);
	let localError = $state<string | null>(null);
	let editing = $state<{
		kind: 'calendar' | 'group' | 'create';
		id: string;
		value: string;
	} | null>(null);
	let savingEdit = false;
	let announcement = $state('');
	type Target = { groupId: string | null; beforeId: string | null };
	type Moving = { kind: 'calendar' | 'group'; id: string; label: string };
	let moving = $state<Moving | null>(null);
	let target = $state<Target | null>(null);
	let keyboardMove = $state(false);
	/** Pointer position while dragging, for the floating copy of the row. */
	let dragPoint = $state<{ x: number; y: number; width: number } | null>(null);
	let pointer: {
		id: number;
		x: number;
		y: number;
		moving: Moving;
		touch: boolean;
		touchReady: boolean;
	} | null = null;
	let touchTimer: ReturnType<typeof setTimeout> | null = null;
	let suppressClick = false;
	const collapseKey = 'zkoyomi.collapsedCalendarGroups';

	function shown(ids: string[]) {
		return ids.flatMap((id) => {
			const calendar = byId.get(id);
			return calendar && (mode === 'calendar' || calendar.supports.tasks)
				? [calendar]
				: [];
		});
	}
	function groupVisible(ids: string[]): boolean | null {
		const enabled = ids.flatMap((id) => (byId.get(id) ? [byId.get(id)!] : []));
		return enabled.length ? enabled.some((entry) => entry.visible) : null;
	}
	function persistCollapse(next: string[]) {
		try {
			localStorage.setItem(collapseKey, JSON.stringify(next));
			collapsed = next;
			localError = null;
		} catch (error) {
			localError =
				error instanceof Error
					? error.message
					: 'Could not save collapsed groups';
		}
	}
	function toggleGroup(id: string) {
		persistCollapse(
			collapsed.includes(id)
				? collapsed.filter((entry) => entry !== id)
				: [...collapsed, id]
		);
	}
	onMount(() => {
		const stopTouchMove = on(
			root,
			'touchmove',
			(event) => {
				if (pointer?.touchReady) event.preventDefault();
			},
			{ passive: false }
		);
		const stopClick = on(
			root,
			'click',
			(event) => {
				if (!suppressClick || event.detail === 0) return;
				event.preventDefault();
				event.stopPropagation();
				suppressClick = false;
			},
			{ capture: true }
		);
		try {
			const raw: unknown = JSON.parse(
				localStorage.getItem(collapseKey) ?? '[]'
			);
			if (!Array.isArray(raw) || !raw.every((id) => typeof id === 'string'))
				throw new TypeError('Saved collapsed groups are invalid');
			collapsed = raw;
		} catch (error) {
			localError =
				error instanceof Error
					? error.message
					: 'Could not restore collapsed groups';
		}
		return () => {
			stopTouchMove();
			stopClick();
			cancelPointer();
		};
	});
	$effect(() => {
		const groupIds = new Set(presentation.groups.map((group) => group.id));
		// Do not prune saved collapse choices before shared state has loaded.
		if (!presentationBusy && collapsed.some((id) => !groupIds.has(id))) {
			persistCollapse(collapsed.filter((id) => groupIds.has(id)));
		}
	});
	async function startEdit(
		kind: 'calendar' | 'group' | 'create',
		id: string,
		value: string
	) {
		editing = { kind, id, value };
		localError = null;
		await tick();
		editInput?.focus();
		editInput?.select();
	}
	async function finishEdit() {
		if (!editing || savingEdit) return;
		const edit = editing;
		if (!edit.value.trim()) {
			localError = 'A nonempty name is required';
			return;
		}
		savingEdit = true;
		const success = await onMutation({
			type:
				edit.kind === 'create'
					? 'create-group'
					: edit.kind === 'group'
						? 'rename-group'
						: 'rename-calendar',
			id: edit.id,
			name: edit.value.trim()
		});
		savingEdit = false;
		if (success && editing === edit) {
			editing = null;
			localError = null;
			await tick();
			if (edit.kind === 'create') addButton?.focus();
			else focusOptions(edit.id);
		}
	}
	function focusOptions(id: string) {
		root
			?.querySelector<HTMLButtonElement>(
				`[data-entry-id="${CSS.escape(id)}"] .row-actions button:last-child`
			)
			?.focus();
	}
	async function deleteGroup(id: string) {
		if (await onMutation({ type: 'delete-group', id })) {
			persistCollapse(collapsed.filter((entry) => entry !== id));
			await tick();
			addButton?.focus();
		} else focusOptions(id);
	}
	function editKeydown(event: KeyboardEvent) {
		event.stopPropagation();
		if (event.key === 'Enter') {
			event.preventDefault();
			void finishEdit();
		}
		if (event.key === 'Escape' && !savingEdit) {
			event.preventDefault();
			const edit = editing;
			editing = null;
			localError = null;
			void tick().then(() =>
				edit?.kind === 'create'
					? addButton?.focus()
					: edit && focusOptions(edit.id)
			);
		}
	}
	function targets(move: Moving): Target[] {
		if (move.kind === 'group')
			return [
				...organised.groups
					.filter((group) => group.id !== move.id)
					.map((group) => ({ groupId: null, beforeId: group.id })),
				{ groupId: null, beforeId: null }
			];
		return sections.flatMap((section) => [
			...shown(section.calendarIds)
				.filter((entry) => entry.id !== move.id)
				.map((entry) => ({ groupId: section.id, beforeId: entry.id })),
			{ groupId: section.id, beforeId: null }
		]);
	}
	/** Where the current target lands, for the insertion line. */
	function dropLine(
		section: { id: string | null; calendarIds: string[] },
		rowId: string | null,
		isLastRow: boolean
	): 'before' | 'after' | null {
		if (!moving || !target || moving.kind !== 'calendar') return null;
		if (target.groupId !== section.id) return null;
		if (target.beforeId !== null)
			return target.beforeId === rowId ? 'before' : null;
		return isLastRow ? 'after' : null;
	}
	function announceTarget() {
		if (!moving || !target) return;
		const group = organised.groups.find(
			(entry) => entry.id === target?.groupId
		);
		announcement = `${moving.label}: ${moving.kind === 'group' ? 'group position' : mode === 'tasks' ? 'task lists' : (group?.name ?? 'ungrouped')}, ${target.beforeId ? 'before ' + (byId.get(target.beforeId)?.name ?? organised.groups.find((entry) => entry.id === target?.beforeId)?.name) : 'at end'}. Space to save, Escape to cancel.`;
	}
	function focusRow(move: Moving) {
		root
			?.querySelector<HTMLElement>(
				`[data-entry-id="${CSS.escape(move.id)}"] .row-target`
			)
			?.focus();
	}
	async function commitMove() {
		if (!moving || !target) return;
		const move = moving;
		const destination = target;
		moving = null;
		target = null;
		keyboardMove = false;
		const success = await onMutation(
			move.kind === 'group'
				? { type: 'move-group', id: move.id, beforeId: destination.beforeId }
				: mode === 'tasks'
					? {
							type: 'move-task-calendar',
							id: move.id,
							beforeId: destination.beforeId
						}
					: { type: 'move-calendar', id: move.id, ...destination }
		);
		announcement = success
			? `${move.label} moved.`
			: `Could not move ${move.label}.`;
		if (
			success &&
			destination.groupId &&
			collapsed.includes(destination.groupId)
		) {
			root
				.querySelector<HTMLButtonElement>(
					`[data-entry-id="${CSS.escape(destination.groupId)}"] .disclosure`
				)
				?.focus();
		} else {
			await tick();
			focusRow(move);
		}
	}
	function handleMoveKey(event: KeyboardEvent, move: Moving) {
		event.stopPropagation();
		if (presentationBusy || editing) return;
		if (event.key === ' ' || event.key === 'Enter') {
			if (
				!keyboardMove &&
				!(event.altKey && event.key === ' ') &&
				(move.kind === 'group' || mode === 'tasks')
			)
				return;
			event.preventDefault();
			if (moving && keyboardMove) void commitMove();
			else {
				moving = move;
				keyboardMove = true;
				const choices = targets(move);
				if (move.kind === 'group') {
					const index = organised.groups.findIndex(
						(entry) => entry.id === move.id
					);
					target = choices[Math.min(index, choices.length - 1)];
				} else {
					const section = sections.find((entry) =>
						entry.calendarIds.includes(move.id)
					);
					const entries = section ? shown(section.calendarIds) : [];
					const next =
						entries[entries.findIndex((entry) => entry.id === move.id) + 1];
					target = { groupId: section?.id ?? null, beforeId: next?.id ?? null };
				}
				announceTarget();
			}
		} else if (
			moving &&
			keyboardMove &&
			[
				'ArrowDown',
				'ArrowUp',
				'ArrowRight',
				'ArrowLeft',
				'Home',
				'End'
			].includes(event.key)
		) {
			event.preventDefault();
			const choices = targets(move);
			const index = choices.findIndex(
				(entry) =>
					entry.groupId === target?.groupId &&
					entry.beforeId === target?.beforeId
			);
			const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
			const next =
				event.key === 'Home'
					? 0
					: event.key === 'End'
						? choices.length - 1
						: Math.max(
								0,
								Math.min(choices.length - 1, index + (forward ? 1 : -1))
							);
			target = choices[next];
			announceTarget();
		} else if (event.key === 'Escape' && moving) {
			event.preventDefault();
			moving = null;
			target = null;
			keyboardMove = false;
			announcement = 'Move cancelled.';
		}
	}
	function pointerDown(event: PointerEvent, move: Moving) {
		if (!event.isPrimary || event.button !== 0) return;
		suppressClick = false;
		if (
			presentationBusy ||
			editing ||
			!(event.currentTarget instanceof HTMLElement) ||
			!(event.target instanceof Element) ||
			event.target.closest('.row-actions, .sidebar-menu, input')
		)
			return;
		event.stopPropagation();
		pointer = {
			id: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			moving: move,
			touch: event.pointerType === 'touch',
			touchReady: false
		};
		if (pointer.touch) {
			touchTimer = setTimeout(() => {
				touchTimer = null;
				if (pointer) {
					pointer.touchReady = true;
					suppressClick = true;
				}
			}, 300);
		}
	}
	function pointerMove(event: PointerEvent) {
		if (!pointer || event.pointerId !== pointer.id) return;
		const distance = Math.hypot(
			event.clientX - pointer.x,
			event.clientY - pointer.y
		);
		if (pointer.touch && !pointer.touchReady) {
			if (distance >= 5) cancelPointer();
			return;
		}
		if (!moving && distance < 5) return;
		if (!root.hasPointerCapture(event.pointerId))
			root.setPointerCapture(event.pointerId);
		moving = pointer.moving;
		keyboardMove = false;
		dragPoint = {
			x: event.clientX,
			y: event.clientY,
			width: Math.max(120, root.clientWidth - 40)
		};
		const element = document.elementFromPoint(event.clientX, event.clientY);
		const entry = element?.closest<HTMLElement>('[data-drop-id]');
		if (!entry || !root.contains(entry)) {
			target = null;
			return;
		}
		if (moving.kind === 'group') {
			const section = entry.closest<HTMLElement>('[data-group-id]');
			if (!section?.dataset.groupId) {
				target = null;
				return;
			}
			if (section.dataset.groupId === moving.id) {
				target = null;
				return;
			}
			const index = organised.groups.findIndex(
				(group) => group.id === section.dataset.groupId
			);
			const after =
				event.clientY >
				section.getBoundingClientRect().top +
					section.getBoundingClientRect().height / 2;
			target = {
				groupId: null,
				beforeId: after
					? (organised.groups[index + 1]?.id ?? null)
					: section.dataset.groupId
			};
		} else {
			const groupId = entry.dataset.groupId || null;
			const id = entry.dataset.dropId || null;
			if (id === moving.id) return;
			if (
				id &&
				event.clientY >
					entry.getBoundingClientRect().top +
						entry.getBoundingClientRect().height / 2
			) {
				const section = sections.find((section) => section.id === groupId);
				const ids = section
					? shown(section.calendarIds)
							.filter((entry) => entry.id !== moving?.id)
							.map((entry) => entry.id)
					: [];
				target = { groupId, beforeId: ids[ids.indexOf(id) + 1] ?? null };
			} else target = { groupId, beforeId: id };
		}
		const scroll = root.closest<HTMLElement>('.sidebar-shell');
		if (scroll) {
			const bounds = scroll.getBoundingClientRect();
			if (event.clientY < bounds.top + 35) scroll.scrollTop -= 16;
			if (event.clientY > bounds.bottom - 35) scroll.scrollTop += 16;
		}
	}
	function pointerUp(event: PointerEvent) {
		if (!pointer || pointer.id !== event.pointerId) return;
		if (touchTimer !== null) clearTimeout(touchTimer);
		touchTimer = null;
		if (root.hasPointerCapture(event.pointerId))
			root.releasePointerCapture(event.pointerId);
		pointer = null;
		dragPoint = null;
		if (moving && !keyboardMove) {
			suppressClick = true;
			if (target) void commitMove();
			else {
				moving = null;
				target = null;
			}
		}
	}
	function cancelPointer() {
		if (moving && !keyboardMove) suppressClick = true;
		if (touchTimer !== null) clearTimeout(touchTimer);
		touchTimer = null;
		if (pointer && root.hasPointerCapture(pointer.id))
			root.releasePointerCapture(pointer.id);
		pointer = null;
		dragPoint = null;
		moving = null;
		target = null;
		keyboardMove = false;
	}
	function sidebarKeydown(event: KeyboardEvent) {
		if (editing || moving) {
			event.stopPropagation();
			if (moving) event.preventDefault();
			if (event.key === 'Escape' && moving) {
				event.preventDefault();
				cancelPointer();
				announcement = 'Move cancelled.';
			}
		}
	}
</script>

<svelte:window
	onpointermove={pointerMove}
	onpointerup={pointerUp}
	onpointercancel={cancelPointer}
	onkeydown={sidebarKeydown}
/>

{#snippet nameInput()}
	<input
		bind:this={editInput}
		class="name-input"
		aria-label={editing?.kind === 'calendar' ? 'Calendar name' : 'Group name'}
		value={editing?.value ?? ''}
		disabled={presentationBusy}
		oninput={(event) => {
			if (editing) editing.value = event.currentTarget.value;
		}}
		onkeydown={editKeydown}
		onblur={() => void finishEdit()}
	/>
{/snippet}

<aside
	bind:this={root}
	class="sidebar"
	aria-label={mode === 'tasks' ? 'Tasks' : 'Calendars'}
>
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
	{#if mode === 'calendar'}
		<MiniCalendar
			{focusDate}
			{today}
			{firstDayOfWeek}
			{displayZone}
			{dropDate}
			onSelect={onSelectDate}
		/>
		<section class="clock-card" aria-labelledby="clock-card-title">
			<h2 id="clock-card-title">Current times</h2>
			<dl>
				{#each clockZones as zone (zone)}
					{@const details = describeTimeZone(
						zone,
						new Date(now.epochMilliseconds)
					)}
					<div class="clock-row">
						<dt title={`${details.name} (${zone})`}>{details.shortName}</dt>
						<dd>{formatClockTime(now, zone, timeFormat, 'task')}</dd>
					</div>
				{/each}
			</dl>
		</section>
	{/if}
	{#if mode === 'tasks'}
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
		{#if calendars.some((calendar) => calendar.supports.tasks)}
			<hr />
		{/if}
	{/if}
	{#if visibilityError || presentationError || localError}
		<p class="inline-error" role="alert">
			{localError ?? presentationError ?? visibilityError}
		</p>
	{/if}
	<div class="calendar-list" class:moving={moving !== null}>
		{#each sections as section (section.id ?? 'ungrouped')}
			{@const visibleRows =
				!section.id || !collapsed.includes(section.id)
					? shown(section.calendarIds)
					: []}
			<section
				class="calendar-group"
				class:empty={!section.id && shown(section.calendarIds).length === 0}
				class:drop-before={moving?.kind === 'group' &&
					section.id !== null &&
					target?.beforeId === section.id}
				class:drop-after={(moving?.kind === 'group' &&
					target?.beforeId === null &&
					section.id === organised.groups.at(-1)?.id) ||
					(!section.id &&
						dropLine(section, null, visibleRows.length === 0) === 'after')}
				data-group-id={section.id ?? ''}
				aria-label={section.id
					? section.name
					: mode === 'tasks'
						? 'Task lists'
						: 'Ungrouped calendars'}
			>
				{#if section.id}
					<div
						class="sidebar-row group-header"
						role="group"
						aria-label={section.name}
						data-entry-id={section.id}
						data-drop-id=""
						data-group-id={section.id}
						class:drag-source={moving?.id === section.id}
						class:drop-after={visibleRows.length === 0 &&
							dropLine(section, null, true) === 'after'}
						onpointerdown={(event) =>
							pointerDown(event, {
								kind: 'group',
								id: section.id!,
								label: section.name
							})}
					>
						{#if editing?.kind === 'group' && editing.id === section.id}
							{@render nameInput()}
						{:else}
							<button
								type="button"
								class="disclosure row-target"
								aria-expanded={!collapsed.includes(section.id)}
								aria-keyshortcuts="Alt+Space"
								onkeydown={(event) =>
									handleMoveKey(event, {
										kind: 'group',
										id: section.id!,
										label: section.name
									})}
								onclick={() => section.id && toggleGroup(section.id)}
							>
								<span>{section.name}</span>
							</button>
						{/if}
						<SidebarActions
							name={section.name}
							group
							visible={groupVisible(section.calendarIds)}
							theme={resolvedTheme}
							disabled={presentationBusy}
							onToggle={() =>
								onSetVisibility(
									section.calendarIds.filter((id) => byId.has(id)),
									!groupVisible(section.calendarIds)
								)}
							onRename={() =>
								void startEdit('group', section.id!, section.name)}
							onDelete={() => deleteGroup(section.id!)}
						/>
					</div>
				{/if}
				{#if !section.id || !collapsed.includes(section.id)}
					<ul>
						{#each visibleRows as calendar, index (calendar.id)}
							{@const line = dropLine(
								section,
								calendar.id,
								index === visibleRows.length - 1
							)}
							<li
								class="sidebar-row calendar-row"
								class:drag-source={moving?.id === calendar.id}
								class:drop-before={line === 'before'}
								class:drop-after={line === 'after'}
								data-entry-id={calendar.id}
								data-drop-id={calendar.id}
								data-group-id={section.id ?? ''}
								onpointerdown={(event) =>
									pointerDown(event, {
										kind: 'calendar',
										id: calendar.id,
										label: calendar.name
									})}
							>
								{#if editing?.kind === 'calendar' && editing.id === calendar.id}
									{@render nameInput()}
								{:else if mode === 'tasks'}
									<a
										class="calendar-target row-target"
										href={resolve('/tasks/calendar/[id]', {
											id: calendar.id
										})}
										draggable="false"
										aria-keyshortcuts="Alt+Space"
										aria-current={currentView === `calendar:${calendar.id}`
											? 'page'
											: undefined}
										onkeydown={(event) =>
											handleMoveKey(event, {
												kind: 'calendar',
												id: calendar.id,
												label: calendar.name
											})}
										onclick={onNavigate}
									>
										<span
											class="calendar-dot"
											class:muted={!calendar.visible}
											style:--calendar-color={calendar.color}
										></span>
										<span class="calendar-name" class:muted={!calendar.visible}>
											{calendar.name}
										</span>
									</a>
								{:else}
									<button
										type="button"
										class="calendar-target row-target"
										aria-label={`Move ${calendar.name}`}
										aria-pressed={moving?.id === calendar.id}
										aria-keyshortcuts="Alt+Space"
										disabled={presentationBusy}
										onkeydown={(event) =>
											handleMoveKey(event, {
												kind: 'calendar',
												id: calendar.id,
												label: calendar.name
											})}
									>
										<span
											class="calendar-dot"
											class:muted={!calendar.visible}
											style:--calendar-color={calendar.color}
										></span>
										<span class="calendar-name" class:muted={!calendar.visible}>
											{calendar.name}
										</span>
									</button>
								{/if}
								<SidebarActions
									name={calendar.name}
									visible={calendar.visible}
									theme={resolvedTheme}
									disabled={presentationBusy}
									sourceName={sources.find(
										(source) => source.id === calendar.sourceId
									)?.name ?? 'Unavailable connection'}
									selectedColour={presentation.overrides[calendar.id]?.colour}
									onToggle={() => onToggleCalendar(calendar.id)}
									onRename={() =>
										void startEdit('calendar', calendar.id, calendar.name)}
									onColour={async (colour) => {
										await onMutation({
											type: 'colour-calendar',
											id: calendar.id,
											colour
										});
									}}
								/>
							</li>
						{/each}
					</ul>
				{/if}
				<!-- Invisible hit area above the first group so an empty ungrouped section can be targeted. -->
				<div
					class="drop-end"
					data-drop-id=""
					data-group-id={section.id ?? ''}
				></div>
			</section>
		{/each}
	</div>
	{#if moving && dragPoint}
		{@const dragged = moving.kind === 'calendar' ? byId.get(moving.id) : null}
		<div
			class="drag-image"
			aria-hidden="true"
			style:top={`${dragPoint.y}px`}
			style:left={`${dragPoint.x}px`}
			style:width={`${dragPoint.width}px`}
		>
			{#if dragged}<span
					class="calendar-dot"
					style:--calendar-color={dragged.color}
				></span>{/if}
			<span class="calendar-name" class:group-name={!dragged}>
				{moving.label}
			</span>
		</div>
	{/if}
	{#if mode === 'calendar'}
		<div class="add-group">
			{#if editing?.kind === 'create'}{@render nameInput()}{/if}
			<button
				bind:this={addButton}
				type="button"
				disabled={presentationBusy}
				onclick={() => void startEdit('create', crypto.randomUUID(), '')}
			>
				+ Add group
			</button>
		</div>
	{/if}
	<p class="visually-hidden" aria-live="polite" aria-atomic="true">
		{announcement}
	</p>
</aside>

<style>
	.sidebar {
		display: flex;
		min-height: 100%;
		box-sizing: border-box;
		flex-direction: column;
		border-right: 1px solid var(--border);
		padding: 20px 10px;
		background: var(--surface);
	}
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
	.clock-card {
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		margin: 0 4px 20px;
		padding: 10px;
		background: var(--surface-raised);
		font-size: 12px;
	}
	.clock-card h2 {
		margin: 0 0 8px;
		font-size: 13px;
		font-weight: 600;
	}
	.clock-card dl,
	.clock-card dd {
		margin: 0;
	}
	.clock-row {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		padding-block: 2px;
	}
	.clock-row dt {
		color: var(--text-muted);
	}
	.clock-row dd {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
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
	.task-link[aria-current='page'],
	.calendar-target[aria-current='page'] .calendar-name {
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
		margin: 14px 12px 18px;
		border: 0;
		border-top: 1px solid var(--border);
	}
	.calendar-list {
		display: flex;
		flex-direction: column;
	}
	.calendar-group {
		position: relative;
		margin: 0;
	}
	.calendar-group.empty {
		position: relative;
		height: 0;
		margin: 0;
	}
	.empty .drop-end {
		position: absolute;
		top: -20px;
		left: 0;
		right: 0;
		height: 20px;
		visibility: hidden;
	}
	.moving .empty .drop-end {
		visibility: visible;
	}
	.sidebar-row {
		position: relative;
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 6px;
		min-height: 34px;
		border-radius: var(--radius-small);
		padding: 2px 6px;
		font-size: 13px;
		user-select: none;
	}
	.sidebar-row:hover,
	.sidebar-row:focus-within {
		background: var(--surface-canvas);
	}
	.calendar-name {
		min-width: 0;
		flex: 1;
		overflow-wrap: anywhere;
		color: var(--text);
		text-decoration: none;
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
	.muted {
		opacity: 0.4;
	}
	.group-header {
		font-weight: 600;
	}
	.row-target {
		display: flex;
		min-width: 0;
		flex: 1;
		align-items: center;
		gap: 6px;
		padding: 5px 0;
		border: 0;
		background: transparent;
		color: var(--text);
		text-align: left;
		font: inherit;
		text-decoration: none;
		cursor: grab;
	}
	.disclosure span {
		overflow-wrap: anywhere;
	}
	.drop-end {
		height: 0;
	}
	/* A thin line marks where the dragged row or group will land. */
	.drop-before::before,
	.drop-after::after {
		content: '';
		position: absolute;
		z-index: 1;
		left: 6px;
		right: 6px;
		height: 2px;
		border-radius: 1px;
		background: var(--accent);
		pointer-events: none;
	}
	.drop-before::before {
		top: -1px;
	}
	.drop-after::after {
		bottom: -1px;
	}
	.calendar-group.drop-before,
	.calendar-group.drop-after {
		position: relative;
	}
	.sidebar-row.drag-source {
		opacity: 0.45;
	}
	/* Floating copy of the dragged row that follows the pointer. */
	.drag-image {
		position: fixed;
		z-index: 7;
		display: flex;
		align-items: center;
		gap: 6px;
		box-sizing: border-box;
		border-radius: var(--radius-small);
		padding: 6px 12px;
		background: var(--surface-raised);
		box-shadow: 0 4px 14px rgb(0 0 0 / 22%);
		font-size: 13px;
		pointer-events: none;
		transform: translate(-16px, -50%);
	}
	.drag-image .group-name {
		font-weight: 600;
	}
	.add-group {
		margin-top: auto;
		padding: 18px 8px 0;
	}
	.add-group > button {
		border: 0;
		border-radius: var(--radius-small);
		padding: 6px 4px;
		background: transparent;
		color: var(--text-muted);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
	}
	.name-input {
		width: 0;
		min-width: 0;
		flex: 1;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-small);
		padding: 5px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
	}
	.add-group .name-input {
		display: block;
		width: 100%;
		box-sizing: border-box;
	}
	.inline-error {
		padding: 8px;
		margin: 0;
		color: var(--danger);
		font-size: 12px;
		overflow-wrap: anywhere;
	}
	button:focus-visible,
	a:focus-visible,
	input:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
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
