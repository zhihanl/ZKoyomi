<script lang="ts">
	import { onMount, untrack, tick, type Snippet } from 'svelte';
	import { writable } from 'svelte/store';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Temporal } from 'temporal-polyfill';
	import CalendarSidebar from './CalendarSidebar.svelte';
	import { presentCalendars } from '#lib/calendar/presentation.js';
	import {
		allDayPreviewGeometry as previewAllDayGeometry,
		nextFreeSlot as freeSlotOn,
		pointerPreviewTimes as previewTimes,
		timedPreviewForDay as timedPreviewFor
	} from '#lib/calendar/grid/previews.js';
	import { quickAddPlaceholder } from '#lib/calendar/quick-add.js';
	import { createItemActions } from '#lib/calendar/item-actions.svelte.js';
	import {
		formatDayLabel,
		formatDayNumber,
		formatRangeTitle,
		multiDayBarLabel,
		timedItemLabel,
		zonedStartOfDay
	} from '#lib/calendar/grid/labels.js';
	import { createCalendarState } from '#lib/calendar/calendar-state.svelte.js';
	import CalendarToolbar from './CalendarToolbar.svelte';
	import TimeGrid from './TimeGrid.svelte';
	import AllDayRow from './AllDayRow.svelte';
	import DayHeadings from './DayHeadings.svelte';
	import EntryPanel from './EntryPanel.svelte';
	import RecurrenceDialog from './RecurrenceDialog.svelte';
	import SearchDialog from './SearchDialog.svelte';
	import MobileDock from './MobileDock.svelte';
	import AddSheet from './AddSheet.svelte';
	import TimeAxisHeader from './TimeAxisHeader.svelte';
	import { isRecurring } from '#lib/calendar/recurrence.js';
	import SettingsPanel from './SettingsPanel.svelte';
	import { createReminderSettings } from '#lib/calendar/reminder-settings.svelte.js';
	import { createPreferenceState } from '#lib/calendar/preference-state.svelte.js';
	import {
		defaultPreferences,
		defaultReminders,
		resolveDefaultTaskCalendar,
		resolveTheme
	} from '#lib/calendar/preferences.js';
	import { resolveBindings } from '#lib/calendar/shortcuts.js';
	import { handleShellKeydown } from '#lib/calendar/shell-shortcuts.js';
	import {
		createItemStore,
		getPrefetchRange,
		type ItemCreate
	} from '#lib/calendar/client-store.js';
	import { createClock } from '#lib/calendar/tasks/clock.js';
	import { taskCounts } from '#lib/calendar/tasks/derive.js';
	import { createTaskStore } from '#lib/calendar/tasks/store.js';
	import {
		setTaskContext,
		type TaskContext
	} from '#lib/calendar/tasks/context.js';
	import {
		allDaySpan,
		layoutAllDayItems,
		layoutTimedItems
	} from '#lib/calendar/grid/index.js';
	import { createGridGestures } from '#lib/calendar/interaction/grid-gestures.svelte.js';
	import { createEditorState } from '#lib/calendar/editor-state.svelte.js';
	import {
		minutesFromLocalMidnight,
		calendarViewRange,
		daysInCalendarView,
		navigationStepDays,
		toDisplayZone
	} from '#lib/calendar/time.js';
	import type {
		CalendarItem,
		CalendarViewMode,
		PlainDate
	} from '#lib/calendar/types.js';

	let { children }: { children?: Snippet } = $props();

	const itemStore = createItemStore();
	const taskStore = createTaskStore();
	const taskTimeFormat = writable(defaultPreferences.timeFormat);
	const clock = createClock();
	const tasksMode = $derived(page.url.pathname.startsWith('/tasks'));
	/** Anything but the calendar grid route renders the routed page instead. */
	const showGrid = $derived(page.route.id === '/');
	let lastTaskView = $state<string>('today');
	let clockNow = $state(Temporal.Now.instant());
	let savedGridScroll: number | null = null;
	const prefs = createPreferenceState({
		afterGeneralChange(valid, previous) {
			gestures.cancelInteraction();
			if (valid.defaultView && valid.defaultView !== previous.defaultView)
				wideViewMode = valid.defaultView;
			if (
				valid.timeZone !== previous.timeZone ||
				valid.allDayReminderTime !== previous.allDayReminderTime
			)
				reminders.syncReminderRegistration();
			taskTimeFormat.set(valid.timeFormat);
			now = Temporal.Now.zonedDateTimeISO(displayZone);
			initialScrollApplied = false;
		}
	});
	const preferences = $derived(prefs.preferences);
	const timeAxisPreferences = $derived(prefs.timeAxisPreferences);
	const shortcutPreferences = $derived(prefs.shortcutPreferences);
	const preferenceError = $derived(prefs.preferenceError);
	const changePreferences = prefs.changePreferences;
	const changeShortcuts = prefs.changeShortcuts;
	const changeTimeAxisPreferences = prefs.changeTimeAxisPreferences;
	const toggleTimeAxis = prefs.toggleTimeAxis;
	const reminders = createReminderSettings({
		get displayZone() {
			return displayZone;
		},
		get preferences() {
			return preferences;
		},
		changePreferences: (value) => prefs.changePreferences(value)
	});
	const badgePermission = $derived(reminders.badgePermission);
	const shortcutBindings = $derived(resolveBindings(shortcutPreferences));
	const displayZone = $derived(
		preferences.timeZone === 'auto'
			? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
			: preferences.timeZone
	);
	const secondaryAxisZones = $derived(
		timeAxisPreferences.timeZones.filter((zone) => zone !== displayZone)
	);
	const visibleAxisZones = $derived(
		timeAxisPreferences.collapsed ? [] : secondaryAxisZones
	);
	const axisZoneIds = $derived([...visibleAxisZones, displayZone]);
	const snapMinutes = $derived(preferences.snapMinutes);
	let settingsOpen = $state(false);
	let sidebarOpen = $state(true);
	let narrowScreen = $state(false);
	let settingsSection = $state<'general' | 'reminders' | 'sources' | 'sync'>(
		'general'
	);
	let settingsTrigger: HTMLElement | null = null;
	let searchOpen = $state(false);
	let addSheetOpen = $state(false);
	let workspaceElement = $state<HTMLDivElement | null>(null);
	let gridScroller = $state<HTMLDivElement | null>(null);
	const itemState = $state({
		items: [] as CalendarItem[],
		loading: false,
		error: null as string | null,
		notice: null as string | null
	});

	const calendarState = createCalendarState({
		get calendars() {
			return calendars;
		},
		cancelInteraction: () => gestures.cancelInteraction(),
		pruneStores(affected) {
			itemStore.pruneCalendars(affected);
			taskStore.pruneCalendars(affected);
		},
		afterPrune(affected) {
			itemActions.bumpHistory();
			if (
				(editor.selectedItem && affected.has(editor.selectedItem.calendarId)) ||
				(editor.editorOpen && affected.has(editor.draft.calendarId))
			) {
				editor.editorOpen = false;
				editor.selectedItem = null;
				itemState.notice =
					'The connection changed; its entry editor was closed.';
			}
		},
		reloadItems: () => Promise.all([loadVisibleItems(), taskStore.load()])
	});
	const calendarsLoaded = $derived(calendarState.calendarsLoaded);
	const sources = $derived(calendarState.sources);
	const rawCalendars = $derived(calendarState.rawCalendars);
	const presentation = $derived(calendarState.presentation);
	const presentationRevision = $derived(calendarState.presentationRevision);
	const presentationError = $derived(calendarState.presentationError);
	const presentationBusy = $derived(calendarState.presentationBusy);
	const visibilityError = $derived(calendarState.visibilityError);
	const loadCalendars = calendarState.loadCalendars;
	const loadPresentation = calendarState.loadPresentation;
	const changePresentation = calendarState.changePresentation;
	const refreshSources = calendarState.refreshSources;
	const toggleCalendar = calendarState.toggleCalendar;
	const setCalendarVisibility = calendarState.setCalendarVisibility;
	let systemDark = $state(false);
	const resolvedTheme = $derived(resolveTheme(preferences.theme, systemDark));
	const calendars = $derived(
		presentCalendars(rawCalendars, presentation, resolvedTheme)
	);
	/** The grid mode chosen for wide screens; narrow screens always show Day. */
	let wideViewMode = $state<CalendarViewMode>('week');
	const viewMode = $derived<CalendarViewMode>(
		narrowScreen ? 'day' : wideViewMode
	);
	const firstDayOfWeek = $derived(preferences.firstDayOfWeek);
	let focusDate = $state(Temporal.Now.zonedDateTimeISO().toPlainDate());
	const axisReferenceTime = $derived(
		focusDate.toZonedDateTime({
			timeZone: displayZone,
			plainTime: '12:00'
		}).epochMilliseconds
	);
	let now = $state(Temporal.Now.zonedDateTimeISO());
	let mounted = $state(false);
	$effect(() => {
		if (!mounted) return;
		document.documentElement.dataset.theme = resolvedTheme;
		const canvas = getComputedStyle(document.documentElement)
			.getPropertyValue('--surface-canvas')
			.trim();
		if (canvas)
			document
				.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
				?.setAttribute('content', canvas);
	});
	let scrollElement = $state<HTMLDivElement>();
	let gridRoot = $state<HTMLDivElement>();
	let calendarPanel: HTMLElement;
	let toolbarHeight = $state(64);
	let initialScrollApplied = false;

	const editor = createEditorState({
		get calendars() {
			return calendars;
		},
		get displayZone() {
			return displayZone;
		},
		get snapMinutes() {
			return snapMinutes;
		},
		get now() {
			return now;
		},
		get preferences() {
			return preferences;
		},
		get visibleStart() {
			return visibleRange.start.toPlainDate();
		},
		get dayCount() {
			return dayDates.length;
		},
		zonedStartOfDay: (date) => zonedStartOfDay(date, displayZone),
		closeNarrowSidebar: () => {
			if (narrowScreen) sidebarOpen = false;
		},
		consumeSuppressedClick: () => gestures.consumeSuppressedClick(),
		updateItem: (original, patch) => itemActions.updateItem(original, patch),
		refreshRecurringViews: () => itemActions.refreshRecurringViews(),
		createItem: (draft) => itemStore.create(draft),
		upsertTask: (item) => taskStore.upsertLocal(item)
	});

	const taskState = $state({
		tasks: [] as CalendarItem[],
		loading: false,
		loaded: false,
		error: null as string | null
	});
	const unsubscribeTasks = taskStore.state.subscribe((state) => {
		taskState.tasks = state.tasks;
		taskState.loading = state.loading;
		taskState.loaded = state.loaded;
		taskState.error = state.error;
		if (editor.selectedItem) {
			editor.selectedItem =
				state.tasks.find((item) => item.id === editor.selectedItem?.id) ??
				editor.selectedItem;
		}
	});

	const unsubscribe = itemStore.state.subscribe((state) => {
		itemState.items = state.items;
		itemState.loading = state.loading;
		itemState.error = state.error;
		itemState.notice = state.notice;
		if (editor.selectedItem) {
			editor.selectedItem =
				state.items.find((item) => item.id === editor.selectedItem?.id) ??
				editor.selectedItem;
		}
	});

	const itemActions = createItemActions({
		itemStore,
		taskStore,
		get calendarState() {
			return calendarState;
		},
		get editor() {
			return editor;
		},
		reloadVisibleItems: () => loadVisibleItems(true),
		notify: (message) => (itemState.notice = message)
	});
	const historyVersion = $derived(itemActions.historyVersion);
	const recurrenceRefreshError = $derived(itemActions.recurrenceRefreshError);
	const refreshRecurringViews = itemActions.refreshRecurringViews;
	const updateItem = itemActions.updateItem;
	const deleteSelectedItem = itemActions.deleteSelectedItem;
	const toggleTaskCompletion = itemActions.toggleTaskCompletion;
	const gestures = createGridGestures({
		get scrollElement() {
			return scrollElement!;
		},
		get gridRoot() {
			return gridRoot!;
		},
		get calendarPanel() {
			return calendarPanel;
		},
		get snapMinutes() {
			return snapMinutes;
		},
		get displayZone() {
			return displayZone;
		},
		get visibleStart() {
			return visibleRange.start.toPlainDate();
		},
		get items() {
			return itemState.items;
		},
		get settingsOpen() {
			return settingsOpen;
		},
		itemById,
		inAllDayRow,
		writableCalendarId: () => editor.writableCalendarId(),
		navigate,
		openItem: (item) => editor.openItem(item),
		setEditorAnchor: (anchor) => (editor.editorAnchor = anchor),
		openDraft: (date, minute, allDay, anchor) =>
			editor.openDraft(date, minute, allDay, anchor),
		openPointerDraft: (values) => editor.createPointerDraft(values),
		updateItem,
		chooseRecurrenceScope: (deleting) => editor.chooseRecurrenceScope(deleting),
		notify: (message) => (itemState.notice = message)
	});

	const taskClock = $derived({ now: clockNow, zone: displayZone });
	const taskCalendars = $derived(
		calendars.filter((calendar) => calendar.supports.tasks)
	);
	const defaultTaskCalendar = $derived(
		resolveDefaultTaskCalendar(calendars, preferences.defaultTaskCalendarId)
	);
	const sidebarTaskCounts = $derived(
		taskState.loaded ? taskCounts(taskState.tasks, taskClock) : null
	);
	const overdueTaskCount = $derived(sidebarTaskCounts?.overdue);
	const currentTaskView = $derived(
		page.route.id === '/tasks/[view=taskView]'
			? (page.params.view ?? null)
			: page.route.id === '/tasks/calendar/[id]'
				? `calendar:${page.params.id}`
				: null
	);
	const taskTitle = $derived.by(() => {
		if (!tasksMode) return null;
		if (page.route.id === '/tasks/[view=taskView]') {
			const view = page.params.view;
			return view === 'inbox'
				? 'Inbox'
				: view === 'tomorrow'
					? 'Tomorrow'
					: 'Today';
		}
		if (page.route.id === '/tasks/calendar/[id]') {
			const calendar = taskCalendars.find(
				(candidate) => candidate.id === page.params.id
			);
			return calendar?.name ?? (calendarsLoaded ? 'Task list not found' : '');
		}
		return 'Tasks';
	});

	const taskContext: TaskContext = {
		get tasks() {
			return taskState.tasks;
		},
		get loading() {
			return taskState.loading;
		},
		get loaded() {
			return taskState.loaded;
		},
		get error() {
			return taskState.error;
		},
		get calendarsLoaded() {
			return calendarsLoaded;
		},
		get calendars() {
			return taskCalendars;
		},
		get sources() {
			return sources;
		},
		get clock() {
			return taskClock;
		},
		timeFormat: taskTimeFormat,
		get defaultCalendar() {
			return defaultTaskCalendar;
		},
		get editingItemId() {
			return editor.editorOpen ? (editor.selectedItem?.id ?? null) : null;
		},
		get historyVersion() {
			return historyVersion;
		},
		quickEntry: {
			get calendars() {
				return calendars;
			},
			get timeZone() {
				return displayZone;
			},
			get now() {
				return clockNow.toZonedDateTimeISO(displayZone);
			},
			get snapMinutes() {
				return preferences.snapMinutes;
			},
			get allDayReminderTime() {
				return preferences.allDayReminderTime ?? '08:00';
			},
			defaultReminders: (kind, calendar, dated) =>
				defaultReminders(preferences, kind, calendar, dated)
		},
		reload: () => taskStore.load(),
		openTask: (item, anchor) => editor.openTask(item, anchor),
		toggleCompletion: (item) => toggleTaskCompletion(item),
		quickAdd,
		loadCompleted: (calendarId, cursor) =>
			taskStore.loadCompleted(calendarId, cursor)
	};
	setTaskContext(taskContext);

	const visibleRange = $derived.by(() => {
		const focus = zonedStartOfDay(focusDate, displayZone);
		return calendarViewRange(focus, viewMode, firstDayOfWeek);
	});

	const dayDates = $derived.by(() => {
		const dayCount = daysInCalendarView(viewMode);
		return Array.from({ length: dayCount }, (_, index) =>
			visibleRange.start.toPlainDate().add({ days: index })
		);
	});

	const rangeTitle = $derived(
		formatRangeTitle(
			visibleRange.start,
			visibleRange.end,
			viewMode,
			displayZone
		)
	);
	const today = $derived(now.toPlainDate().toString());
	const currentMinute = $derived(minutesFromLocalMidnight(now));
	const visibleCalendars = $derived(
		new Set(
			calendars
				.filter((calendar) => calendar.visible)
				.map((calendar) => calendar.id)
		)
	);
	const visibleItems = $derived(
		itemState.items.filter((item) => visibleCalendars.has(item.calendarId))
	);
	const editorCalendars = $derived.by(() => {
		const selectedCalendarId = editor.selectedItem?.calendarId;
		const itemCalendar = selectedCalendarId
			? calendars.find((calendar) => calendar.id === selectedCalendarId)
			: null;
		return calendars.filter((calendar) =>
			itemCalendar ? calendar.sourceId === itemCalendar.sourceId : true
		);
	});
	const timedLayout = $derived(
		layoutTimedItems(
			visibleItems.filter((item) => !item.allDay),
			dayDates,
			displayZone,
			1
		)
	);
	const allDayLayout = $derived(
		layoutAllDayItems(
			visibleItems,
			visibleRange.start.toPlainDate(),
			visibleRange.end.toPlainDate(),
			3,
			displayZone
		)
	);
	const visibleAllDayBars = $derived(
		allDayLayout.items.filter((item) => !item.hidden)
	);
	const previewBar = $derived(allDayPreviewGeometry());
	const editorPreviewBar = $derived(editor.draftAllDayGeometry());

	function loadVisibleItems(replace = false): Promise<void> {
		return itemStore.load(
			getPrefetchRange(
				visibleRange.start,
				visibleRange.end,
				daysInCalendarView(viewMode)
			),
			replace
		);
	}

	function openSettings(event: MouseEvent): void {
		if (narrowScreen) sidebarOpen = false;
		gestures.cancelInteraction();
		editor.editorOpen = false;
		editor.selectedItem = null;
		editor.editorAnchor = null;
		settingsTrigger =
			event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
		settingsSection = 'general';
		settingsOpen = true;
	}

	function closeSettings(): void {
		settingsOpen = false;
		void tick().then(() => settingsTrigger?.focus());
	}

	function navigate(direction: -1 | 1): void {
		focusDate = focusDate.add({
			days: navigationStepDays(viewMode) * direction
		});
		initialScrollApplied = false;
	}

	function goToday(): void {
		focusDate = Temporal.Now.zonedDateTimeISO(displayZone).toPlainDate();
		initialScrollApplied = false;
	}

	function openSearch(): void {
		if (!showGrid || searchOpen) return;
		searchOpen = true;
	}

	function closeSearch(): void {
		if (!searchOpen) return;
		searchOpen = false;
		void tick().then(() =>
			document
				.querySelector<HTMLButtonElement>('button[aria-label="Search entries"]')
				?.focus()
		);
	}

	/** Resolves with the first element matching `selector` within `timeoutMs`. */
	function waitForElement(
		selector: string,
		timeoutMs = 4000
	): Promise<HTMLElement | null> {
		return new Promise((resolve) => {
			const deadline = performance.now() + timeoutMs;
			const check = () => {
				const element = document.querySelector<HTMLElement>(selector);
				if (element) resolve(element);
				else if (performance.now() > deadline) resolve(null);
				else requestAnimationFrame(check);
			};
			check();
		});
	}

	async function openSearchResult(item: CalendarItem): Promise<void> {
		closeSearch();
		if (editor.editorOpen) editor.closeEditor();
		const selector = (attribute: string) =>
			`[${attribute}="${CSS.escape(item.id)}"]`;
		const nextFrame = () =>
			new Promise<void>((done) => requestAnimationFrame(() => done()));
		if (item.start === null) {
			await goto(resolve('/tasks/[view=taskView]', { view: 'inbox' }));
			const row = await waitForElement(selector('data-task-id'));
			if (!row) return;
			row.scrollIntoView({ block: 'center' });
			editor.openTask(taskStore.find(item.id) ?? item, row);
			return;
		}
		const calendar = calendars.find((entry) => entry.id === item.calendarId);
		if (calendar && !calendar.visible)
			setCalendarVisibility([calendar.id], true);
		focusDate =
			item.start instanceof Temporal.PlainDate
				? item.start
				: toDisplayZone(item.start, displayZone).toPlainDate();
		const element = await waitForElement(selector('data-item-id'));
		if (!element) return;
		// Suppress the range-change scroll so the entry stays in view.
		initialScrollApplied = true;
		await nextFrame();
		element.scrollIntoView({ block: 'center' });
		editor.openTask(
			itemState.items.find((entry) => entry.id === item.id) ?? item,
			element
		);
	}

	function toggleSearchCompletion(item: CalendarItem): Promise<CalendarItem> {
		if (!item.task) throw new Error('Only tasks can be completed');
		return updateItem(item, {
			scope: item.recurrence ? 'occurrence' : 'series',
			etag: item.etag,
			status: item.task.status === 'COMPLETED' ? 'NEEDS-ACTION' : 'COMPLETED'
		});
	}

	function timedBlocksForDay(dayIndex: number) {
		return timedLayout
			.filter((item) => item.dayIndex === dayIndex)
			.map((layout) => ({ ...layout, item: itemById(layout.itemId) }));
	}

	function itemById(itemId: string): CalendarItem {
		const item = itemState.items.find((candidate) => candidate.id === itemId);
		if (!item)
			throw new Error(`Calendar item "${itemId}" disappeared during layout`);
		return item;
	}

	/** True for all-day items and timed items long enough to live in the all-day row. */
	function inAllDayRow(item: Pick<CalendarItem, 'allDay' | 'start' | 'end'>) {
		return allDaySpan(item, displayZone) !== null;
	}

	function hiddenAllDayItemsForDay(dayIndex: number): CalendarItem[] {
		return allDayLayout.items
			.filter(
				(item) =>
					item.hidden &&
					item.startDayIndex <= dayIndex &&
					dayIndex < item.endDayIndex
			)
			.map((item) => itemById(item.itemId));
	}

	const timedPreviewForDay = (date: PlainDate) =>
		timedPreviewFor(gestures.pointerPreview, date, displayZone, snapMinutes);
	/** The existing item behind a pointer preview, if the drag moves one. */
	function pointerPreviewItem(): CalendarItem | null {
		const itemId = gestures.pointerPreview?.itemId;
		return itemId
			? (itemState.items.find((item) => item.id === itemId) ?? null)
			: null;
	}
	const pointerPreviewTimes = () =>
		previewTimes(gestures.pointerPreview, displayZone, preferences.timeFormat);
	function allDayPreviewGeometry() {
		return previewAllDayGeometry(
			gestures.pointerPreview,
			displayZone,
			visibleRange.start.toPlainDate(),
			dayDates.length
		);
	}

	function calendarColor(calendarId: string): string {
		return (
			calendars.find((calendar) => calendar.id === calendarId)?.color ??
			'var(--accent)'
		);
	}

	function scrollToInitialPosition(): void {
		if (!scrollElement || initialScrollApplied || tasksMode) return;
		const nowIsVisible =
			Temporal.PlainDate.compare(
				visibleRange.start.toPlainDate(),
				now.toPlainDate()
			) <= 0 &&
			Temporal.PlainDate.compare(
				now.toPlainDate(),
				visibleRange.end.toPlainDate()
			) < 0;
		const minute = nowIsVisible ? currentMinute : 8 * 60;
		scrollElement.scrollTop = Math.max(
			0,
			minute * gestures.pxPerMin - scrollElement.clientHeight / 3
		);
		initialScrollApplied = true;
	}

	function handleKeydown(event: KeyboardEvent): void {
		handleShellKeydown(event, {
			bindings: shortcutBindings,
			showGrid,
			narrowScreen,
			sidebarOpen,
			modalOpen:
				editor.scopeDialog !== null ||
				settingsOpen ||
				searchOpen ||
				addSheetOpen,
			gestureActive: gestures.active,
			editorOpen: editor.editorOpen,
			selectedDeletable:
				editor.selectedItem !== null && !editor.selectedItem.readOnly,
			dayDates,
			today,
			setSidebarOpen(open) {
				sidebarOpen = open;
				if (!open && narrowScreen)
					void tick().then(() =>
						document
							.querySelector<HTMLButtonElement>(
								'[aria-controls="calendar-sidebar"]'
							)
							?.focus()
					);
			},
			cancelGesture: () => gestures.cancelActiveGesture(),
			closeEditor: () => editor.closeEditor(),
			deleteSelected: () => void deleteSelectedItem(),
			focusQuickAdd,
			toggleTimeAxis,
			openSearch,
			goToday,
			navigate,
			setViewMode: (mode) => (wideViewMode = mode),
			openDraft: (date) => editor.openDraft(date, nextFreeSlot(date)),
			openAddSheet
		});
	}

	/** Focuses a task view's quick-add field, or opens the sheet when none is offered. */
	function focusQuickAdd(): void {
		const field = document.querySelector<HTMLElement>('[data-quick-add]');
		if (field) field.focus();
		else openAddSheet();
	}

	const nextFreeSlot = (date: PlainDate) =>
		freeSlotOn(visibleItems, date, {
			displayZone,
			today,
			currentMinute,
			snapMinutes
		});

	/** Where the mobile add sheet sends entries: the task view's destination, or an event on the focused date. */
	const addSheetDefaults = $derived.by(() => {
		if (tasksMode) {
			const viewed =
				currentTaskView?.startsWith('calendar:') === true
					? (calendars.find(
							(calendar) => calendar.id === currentTaskView.slice(9)
						) ?? null)
					: null;
			const destination =
				viewed && !viewed.readOnly ? viewed : defaultTaskCalendar;
			const today = clockNow.toZonedDateTimeISO(displayZone).toPlainDate();
			return {
				kind: 'task' as const,
				calendarId: destination?.id ?? null,
				date:
					currentTaskView === 'today'
						? today
						: currentTaskView === 'tomorrow'
							? today.add({ days: 1 })
							: null
			};
		}
		return {
			kind: 'event' as const,
			calendarId: editor.writableCalendarId() || null,
			date: focusDate
		};
	});

	let addSheetReturnFocus: HTMLElement | null = null;

	function openAddSheet(): void {
		if (addSheetOpen) return;
		addSheetReturnFocus =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		addSheetOpen = true;
	}

	function closeAddSheet(): void {
		addSheetOpen = false;
		void tick().then(() => {
			const dockButton = document.querySelector<HTMLButtonElement>(
				'.dock [aria-label="Add entry"]'
			);
			(dockButton ?? addSheetReturnFocus)?.focus();
			addSheetReturnFocus = null;
		});
	}

	function handleAddSheetCreated(created: CalendarItem): void {
		if (!tasksMode && created.start) {
			const date =
				created.start instanceof Temporal.PlainDate
					? created.start
					: created.start.withTimeZone(displayZone).toPlainDate();
			if (!date.equals(focusDate)) {
				focusDate = date;
				initialScrollApplied = false;
			}
		}
		closeAddSheet();
	}

	/** Creates a quick entry; tasks appear immediately as a pending placeholder. */
	async function quickAdd(request: ItemCreate): Promise<CalendarItem> {
		const placeholder = quickAddPlaceholder(request);
		if (placeholder) taskStore.upsertLocal(placeholder);
		try {
			const created = await itemStore.create(request);
			taskStore.upsertLocal(created);
			if (isRecurring(created)) await refreshRecurringViews();
			return created;
		} finally {
			if (placeholder) taskStore.removeLocal(placeholder.id);
		}
	}

	onMount(() => {
		const themeQuery = window.matchMedia('(prefers-color-scheme: dark)');
		const updateSystemTheme = () => (systemDark = themeQuery.matches);
		updateSystemTheme();
		themeQuery.addEventListener('change', updateSystemTheme);
		const narrowQuery = window.matchMedia('(max-width: 760px)');
		const updateSidebarLayout = () => {
			narrowScreen = narrowQuery.matches;
			if (
				narrowScreen &&
				document
					.getElementById('calendar-sidebar')
					?.contains(document.activeElement)
			) {
				void tick().then(() =>
					document
						.querySelector<HTMLButtonElement>(
							'[aria-controls="calendar-sidebar"]'
						)
						?.focus()
				);
			}
			sidebarOpen = !narrowScreen;
		};
		updateSidebarLayout();
		narrowQuery.addEventListener('change', updateSidebarLayout);
		const closeDrawerOutside = (event: PointerEvent) => {
			if (
				narrowScreen &&
				sidebarOpen &&
				event.target instanceof Element &&
				!event.target.closest(
					'#calendar-sidebar, [aria-controls="calendar-sidebar"]'
				) &&
				!event.target.closest('[data-item-id]')
			) {
				sidebarOpen = false;
			}
		};
		document.addEventListener('pointerdown', closeDrawerOutside);
		prefs.restore();
		taskTimeFormat.set(preferences.timeFormat);
		wideViewMode = preferences.defaultView ?? 'week';
		now = Temporal.Now.zonedDateTimeISO(displayZone);
		focusDate = now.toPlainDate();
		mounted = true;
		gridScroller = scrollElement ?? null;
		reminders.initialize();
		const requestedDate = new URL(window.location.href).searchParams.get(
			'date'
		);
		if (requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
			try {
				focusDate = Temporal.PlainDate.from(requestedDate);
			} catch {
				// Ignore an unparseable date from a stale notification.
			}
			const url = new URL(window.location.href);
			url.searchParams.delete('date');
			window.history.replaceState({}, '', url);
		}
		const startScreen = preferences.startScreen ?? 'calendar';
		if (
			startScreen !== 'calendar' &&
			window.location.pathname === '/' &&
			!requestedDate &&
			!new URL(window.location.href).searchParams.has('settings')
		) {
			void goto(resolve('/tasks/[view=taskView]', { view: startScreen }), {
				replaceState: true
			});
		}
		void loadPresentation();
		const unsubscribeClock = clock.subscribe((instant) => (clockNow = instant));
		void loadCalendars()
			.catch(() => undefined)
			.then(() => taskStore.load())
			.catch(() => undefined);
		if (
			new URL(window.location.href).searchParams.get('settings') === 'sources'
		) {
			settingsSection = 'sources';
			settingsTrigger =
				Array.from(
					document.querySelectorAll<HTMLElement>(
						'button[aria-label="Settings"]'
					)
				).find((button) => button.getClientRects().length > 0) ?? null;
			settingsOpen = true;
		}
		if (new URL(window.location.href).searchParams.get('settings') === 'sync') {
			settingsSection = 'sync';
			settingsTrigger =
				Array.from(
					document.querySelectorAll<HTMLElement>('[aria-label="Open settings"]')
				)[0] ?? null;
			settingsOpen = true;
			const url = new URL(window.location.href);
			url.searchParams.delete('settings');
			window.history.replaceState({}, '', url);
		}
		const detachGestures = gestures.attach();
		const minuteTimer = window.setInterval(() => {
			now = Temporal.Now.zonedDateTimeISO(displayZone);
		}, 60_000);
		const pollTimer = window.setInterval(() => {
			if (document.visibilityState === 'visible') {
				void refreshOnFocus();
			}
		}, 60_000);
		const refreshOnFocus = async () => {
			if (document.visibilityState === 'visible') {
				reminders.refreshBadgePermission();
				try {
					await Promise.all([loadCalendars(), loadPresentation()]);
					await Promise.all([
						loadVisibleItems(),
						...(taskState.loaded ? [taskStore.load()] : [])
					]);
				} catch {
					// The stores and calendar loader expose their own errors.
				}
			}
		};
		window.addEventListener('focus', refreshOnFocus);
		window.addEventListener('keydown', handleKeydown);
		requestAnimationFrame(scrollToInitialPosition);
		return () => {
			window.clearInterval(minuteTimer);
			window.clearInterval(pollTimer);
			detachGestures();
			window.removeEventListener('focus', refreshOnFocus);
			window.removeEventListener('keydown', handleKeydown);
			narrowQuery.removeEventListener('change', updateSidebarLayout);
			themeQuery.removeEventListener('change', updateSystemTheme);
			document.removeEventListener('pointerdown', closeDrawerOutside);
			unsubscribeClock();
			unsubscribeTasks();
			unsubscribe();
		};
	});

	$effect(() => {
		if (!mounted) return;
		const range = visibleRange;
		const prefetchRange = getPrefetchRange(
			range.start,
			range.end,
			daysInCalendarView(viewMode)
		);
		untrack(() => {
			void itemStore.load(prefetchRange).catch(() => undefined);
		});
		initialScrollApplied = false;
		requestAnimationFrame(scrollToInitialPosition);
	});

	$effect(() => {
		if (currentTaskView !== null) lastTaskView = currentTaskView;
	});

	$effect(() => {
		if (badgePermission !== 'granted' || overdueTaskCount === undefined) return;
		void navigator.setAppBadge(overdueTaskCount).catch((error: unknown) => {
			console.warn('Could not update the Home Screen badge:', error);
		});
	});

	$effect.pre(() => {
		const hidden = !showGrid;
		untrack(() => {
			const scroll = scrollElement;
			if (!scroll) return;
			if (hidden) {
				savedGridScroll = scroll.scrollTop;
			} else if (savedGridScroll !== null) {
				const restored = savedGridScroll;
				savedGridScroll = null;
				void tick().then(() => {
					scroll.scrollTop = restored;
				});
			} else {
				void tick().then(scrollToInitialPosition);
			}
		});
	});
</script>

<svelte:head>
	<title>ZKoyomi</title>
	<meta
		name="description"
		content="A simple calendar and task app that brings your schedule together."
	/>
</svelte:head>

{#snippet taskCheck(item: CalendarItem)}
	{#if item.kind === 'task' && !item.readOnly}
		<input
			class="task-check"
			type="checkbox"
			checked={item.task?.status === 'COMPLETED'}
			aria-label={`Complete ${item.title}`}
			onclick={(event) => event.stopPropagation()}
			onchange={(event) => void toggleTaskCompletion(item, event)}
		/>
	{/if}
{/snippet}

<!-- Visual-only copy of a task's checkbox for drag previews. -->
{#snippet ghostCheck(item: CalendarItem | null)}
	{#if item?.kind === 'task' && !item.readOnly}
		<input
			class="task-check"
			type="checkbox"
			tabindex="-1"
			aria-hidden="true"
			checked={item.task?.status === 'COMPLETED'}
		/>
	{/if}
{/snippet}

<main
	class="calendar-app"
	class:sidebar-open={sidebarOpen}
	style:--toolbar-height={`${toolbarHeight}px`}
>
	<div id="calendar-sidebar" class="sidebar-shell" hidden={!sidebarOpen}>
		<CalendarSidebar
			mode={tasksMode ? 'tasks' : 'calendar'}
			currentView={currentTaskView}
			{lastTaskView}
			{sources}
			{calendars}
			taskCounts={sidebarTaskCounts}
			{visibilityError}
			{presentation}
			{presentationError}
			presentationBusy={presentationBusy || presentationRevision === null}
			{resolvedTheme}
			{focusDate}
			today={now.toPlainDate()}
			{firstDayOfWeek}
			{displayZone}
			clockZones={[...secondaryAxisZones, displayZone]}
			{now}
			timeFormat={preferences.timeFormat}
			dropDate={gestures.miniDropDate}
			onSelectDate={(date) => {
				focusDate = date;
				initialScrollApplied = false;
				if (narrowScreen) {
					sidebarOpen = false;
					void tick().then(() =>
						document
							.querySelector<HTMLButtonElement>(
								'[aria-controls="calendar-sidebar"]'
							)
							?.focus()
					);
				}
			}}
			onMutation={changePresentation}
			onSetVisibility={setCalendarVisibility}
			onToggleCalendar={toggleCalendar}
			onNavigate={() => {
				if (narrowScreen) sidebarOpen = false;
			}}
		/>
	</div>

	<div class="workspace" bind:this={workspaceElement}>
		{#if recurrenceRefreshError}
			<div class="notice" role="alert">
				{recurrenceRefreshError}
				<button type="button" onclick={() => void refreshRecurringViews()}>
					Retry refresh
				</button>
			</div>
		{/if}
		<CalendarToolbar
			bind:height={toolbarHeight}
			{viewMode}
			{rangeTitle}
			{sidebarOpen}
			onToggleSidebar={() => (sidebarOpen = !sidebarOpen)}
			onNavigate={navigate}
			onGoToday={goToday}
			onSearch={openSearch}
			onSettings={openSettings}
			settingsEnabled={mounted}
			onViewModeChange={(mode) => (wideViewMode = mode)}
			{narrowScreen}
			taskTitle={showGrid ? null : (taskTitle ?? '')}
		/>

		{#if !showGrid}
			{#if itemState.notice}
				<div class="notice" role="status">{itemState.notice}</div>
			{/if}
			{@render children?.()}
		{/if}
		<section
			class="calendar-panel"
			aria-label="Calendar"
			style:--axis-zone-count={axisZoneIds.length}
			hidden={!showGrid}
			bind:this={calendarPanel}
			onpointerdown={gestures.handlePointerDown}
			onpointermove={gestures.handlePointerMove}
			onpointerup={gestures.handlePointerUp}
			onpointercancel={gestures.handlePointerCancel}
			onlostpointercapture={gestures.handlePointerCancel}
		>
			{#if preferenceError}<div class="notice" role="alert">
					{preferenceError}
				</div>{/if}
			{#if itemState.error || itemState.notice}
				<div class="notice" role="status">
					{itemState.notice ?? itemState.error}
				</div>
			{/if}
			{#if itemState.loading && itemState.items.length === 0}
				<div class="loading" role="status">Loading calendars…</div>
			{/if}
			<DayHeadings
				{dayDates}
				{today}
				formatDayLabel={(date) => formatDayLabel(date, displayZone)}
				formatDayNumber={(date) => formatDayNumber(date, displayZone)}
			>
				{#snippet axisHeader()}
					<TimeAxisHeader
						timeZones={secondaryAxisZones}
						{displayZone}
						collapsed={timeAxisPreferences.collapsed}
						referenceTime={axisReferenceTime}
						onTimeZonesChange={(timeZones) =>
							changeTimeAxisPreferences({ ...timeAxisPreferences, timeZones })}
						onToggleCollapsed={toggleTimeAxis}
					/>
				{/snippet}
			</DayHeadings>

			<AllDayRow
				{dayDates}
				{allDayLayout}
				{visibleAllDayBars}
				{previewBar}
				{editorPreviewBar}
				{editor}
				{gestures}
				{calendarColor}
				multiDayBarLabel={(item) =>
					multiDayBarLabel(item, displayZone, preferences.timeFormat)}
				{hiddenAllDayItemsForDay}
				{pointerPreviewItem}
				{pointerPreviewTimes}
				{itemById}
				{taskCheck}
				{ghostCheck}
			/>

			<TimeGrid
				bind:scrollElement
				bind:gridRoot
				{dayDates}
				{axisZoneIds}
				{displayZone}
				{focusDate}
				timeFormat={preferences.timeFormat}
				{today}
				{currentMinute}
				{editor}
				{gestures}
				{timedBlocksForDay}
				timedItemLabel={(item) =>
					timedItemLabel(item, displayZone, preferences.timeFormat)}
				{timedPreviewForDay}
				{pointerPreviewItem}
				{pointerPreviewTimes}
				{calendarColor}
				{taskCheck}
				{ghostCheck}
			/>
		</section>
	</div>

	{#if editor.scopeDialog}
		<RecurrenceDialog
			{...editor.scopeDialog}
			onChoose={editor.finishRecurrenceScope}
		/>
	{/if}

	{#if narrowScreen && mounted}
		<MobileDock
			mode={tasksMode ? 'tasks' : 'calendar'}
			{lastTaskView}
			overdueCount={overdueTaskCount ?? 0}
			scroller={tasksMode ? workspaceElement : gridScroller}
			suppressed={sidebarOpen ||
				addSheetOpen ||
				editor.editorOpen ||
				settingsOpen}
			onNavigate={() => (sidebarOpen = false)}
			onAdd={openAddSheet}
		/>
	{/if}

	{#if addSheetOpen}
		<AddSheet
			environment={taskContext.quickEntry}
			defaults={addSheetDefaults}
			timeFormat={preferences.timeFormat}
			onSubmit={quickAdd}
			onCreated={handleAddSheetCreated}
			onClose={closeAddSheet}
		/>
	{/if}

	{#if searchOpen}
		<SearchDialog
			{calendars}
			{displayZone}
			timeFormat={preferences.timeFormat}
			onClose={closeSearch}
			onSelect={(item) => void openSearchResult(item)}
			onToggleCompletion={toggleSearchCompletion}
		/>
	{/if}

	<EntryPanel
		open={editor.editorOpen}
		selectedItem={editor.selectedItem}
		anchor={editor.editorAnchor}
		calendars={editorCalendars}
		editorTitle={editor.draft.title}
		editorLocation={editor.draft.location}
		editorDescription={editor.draft.description}
		editorAvailability={editor.draft.availability}
		editorVisibility={editor.draft.visibility}
		editorTimeZone={editor.draft.timeZone}
		editorRecurrence={editor.draft.recurrence}
		editorReminders={editor.draft.reminders}
		editorParticipants={editor.draft.participants}
		editorKind={editor.draft.kind}
		editorCalendarId={editor.draft.calendarId}
		editorAllDay={editor.draft.allDay}
		editorStart={editor.draft.start}
		editorEnd={editor.draft.end}
		editorCompleted={editor.draft.completed}
		editorError={editor.editorError ?? editor.editorDateError}
		allDayReminderTime={preferences.allDayReminderTime ?? '08:00'}
		timeFormat={preferences.timeFormat}
		showSource={preferences.showEntrySource ?? false}
		onClose={editor.closeEditor}
		onSave={editor.saveEntry}
		onDelete={deleteSelectedItem}
		onTitleChange={editor.changeEditorTitle}
		onLocationChange={(value) => (editor.draft.location = value)}
		onDescriptionChange={(value) => (editor.draft.description = value)}
		onAvailabilityChange={(value) => (editor.draft.availability = value)}
		onVisibilityChange={(value) => (editor.draft.visibility = value)}
		onTimeZoneChange={editor.changeEditorTimeZone}
		onRecurrenceChange={(value) => (editor.draft.recurrence = value)}
		onRemindersChange={(value) => (editor.draft.reminders = value)}
		onParticipantsChange={(value) => (editor.draft.participants = value)}
		onKindChange={editor.changeEditorKind}
		onCalendarChange={editor.changeEditorCalendar}
		onAllDayChange={editor.changeEditorAllDay}
		onStartChange={editor.changeEditorStart}
		onEndChange={editor.changeEditorEnd}
		onCompletedChange={(value) => (editor.draft.completed = value)}
		onRespond={editor.respondToInvitation}
	/>
	{#if settingsOpen}
		<SettingsPanel
			{preferences}
			{preferenceError}
			{badgePermission}
			badgePermissionPending={reminders.badgePermissionPending}
			badgePermissionError={reminders.badgePermissionError}
			onEnableBadge={reminders.enableHomeScreenBadge}
			reminderNotifications={reminders.reminderNotifications}
			reminderNotificationsPending={reminders.reminderNotificationsPending}
			reminderNotificationsError={reminders.reminderNotificationsError}
			reminderNotificationsNotice={reminders.reminderNotificationsNotice}
			reminderCalendarSyncFailed={reminders.reminderCalendarSyncFailed}
			onToggleReminderNotifications={reminders.toggleReminderNotifications}
			onSendTestNotification={reminders.sendTestNotification}
			onReminderCalendarsChange={reminders.changeReminderCalendars}
			{timeAxisPreferences}
			{shortcutPreferences}
			{displayZone}
			referenceTime={axisReferenceTime}
			onTimeAxisChange={changeTimeAxisPreferences}
			onShortcutsChange={changeShortcuts}
			{calendars}
			{sources}
			initialSection={settingsSection}
			onChange={changePreferences}
			onClose={closeSettings}
			onSourceError={(message) => (itemState.notice = message)}
			onSourcesChanged={refreshSources}
		/>
	{/if}
</main>

<style>
	.calendar-app {
		--sidebar-width: 220px;
		--px-per-min: 1;
		position: fixed;
		inset: 0;
		display: grid;
		padding-left: var(--safe-area-left);
		padding-right: var(--safe-area-right);
		grid-template-columns: minmax(0, 1fr);
		overflow: hidden;
		color: var(--text);
		background: var(--surface-canvas);
	}

	.calendar-app.sidebar-open {
		grid-template-columns: var(--sidebar-width) minmax(0, 1fr);
	}

	.sidebar-shell {
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: none;
	}

	.sidebar-shell[hidden] {
		display: none;
	}

	button {
		color: inherit;
		font: inherit;
	}

	.workspace {
		display: flex;
		min-width: 0;
		min-height: 0;
		flex-direction: column;
		overflow-y: auto;
		overscroll-behavior: none;
	}

	.calendar-panel {
		--axis-zone-width: 44px;
		--axis-label-padding: 6px;
		--axis-zone-tracks: repeat(var(--axis-zone-count), minmax(0, 1fr));
		--axis-width: calc(var(--axis-zone-count) * var(--axis-zone-width));
		position: relative;
		display: flex;
		min-width: 0;
		min-height: 0;
		flex: 1;
		flex-direction: column;
		overflow: hidden;
		background: var(--surface);
	}

	.calendar-panel[hidden] {
		display: none;
	}

	.notice,
	.loading {
		padding: 9px 14px;
		color: var(--text-muted);
		font-size: 12px;
	}

	.notice {
		background: color-mix(in srgb, var(--danger) 12%, var(--surface));
		color: var(--text);
	}

	@media (max-width: 760px) {
		.calendar-app {
			--dock-bottom: calc(32px + var(--safe-area-bottom));
			--dock-clearance: calc(var(--dock-bottom) + 64px);
		}

		.calendar-app.sidebar-open {
			grid-template-columns: minmax(0, 1fr);
		}

		.sidebar-shell {
			position: fixed;
			z-index: 6;
			top: var(--toolbar-height);
			bottom: 0;
			left: var(--safe-area-left);
			width: min(var(--sidebar-width), 100vw);
			padding-bottom: var(--safe-area-bottom);
			overflow-y: auto;
			overscroll-behavior: none;
			box-shadow: 4px 0 16px #0003;
		}

		.calendar-panel {
			--axis-zone-width: 40px;
			--axis-label-padding: 3px;
			overflow-x: hidden;
		}
	}
</style>
