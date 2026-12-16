<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { on } from 'svelte/events';
	import { resolve } from '$app/paths';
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
	import ClockCard from './sidebar/ClockCard.svelte';
	import TaskViews from './sidebar/TaskViews.svelte';
	import ViewSwitch from './sidebar/ViewSwitch.svelte';
	import { createSidebarMove } from './sidebar/sidebar-move.svelte.js';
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
	const collapseKey = 'zkoyomi.collapsedCalendarGroups';
	const move = createSidebarMove({
		get root() {
			return root;
		},
		get mode() {
			return mode;
		},
		get organised() {
			return organised;
		},
		get sections() {
			return sections;
		},
		get byId() {
			return byId;
		},
		get presentationBusy() {
			return presentationBusy;
		},
		get editing() {
			return editing !== null;
		},
		get collapsed() {
			return collapsed;
		},
		shown,
		onMutation: (mutation) => onMutation(mutation)
	});
	const moving = $derived(move.moving);
	const target = $derived(move.target);
	const dragPoint = $derived(move.dragPoint);
	const { dropLine, handleMoveKey, pointerDown } = move;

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
				if (move.touchDragArmed) event.preventDefault();
			},
			{ passive: false }
		);
		const stopClick = on(
			root,
			'click',
			(event) => {
				if (!move.suppressClick || event.detail === 0) return;
				event.preventDefault();
				event.stopPropagation();
				move.suppressClick = false;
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
			move.cancelPointer();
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
</script>

<svelte:window
	onpointermove={move.pointerMove}
	onpointerup={move.pointerUp}
	onpointercancel={move.cancelPointer}
	onkeydown={move.sidebarKeydown}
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
	<ViewSwitch {mode} {lastTaskView} {overdueCount} {onNavigate} />
	{#if mode === 'calendar'}
		<MiniCalendar
			{focusDate}
			{today}
			{firstDayOfWeek}
			{displayZone}
			{dropDate}
			onSelect={onSelectDate}
		/>
		<ClockCard {clockZones} {now} {timeFormat} />
	{/if}
	{#if mode === 'tasks'}
		<TaskViews
			{views}
			{currentView}
			showDivider={calendars.some((calendar) => calendar.supports.tasks)}
			{onNavigate}
		/>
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
		{move.announcement}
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
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.calendar-target[aria-current='page'] .calendar-name {
		font-weight: 600;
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
		overflow-wrap: anywhere;
	}
	button:focus-visible,
	a:focus-visible,
	input:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
</style>
