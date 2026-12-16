<script lang="ts">
	import { onMount, onDestroy, untrack, tick, type Snippet } from 'svelte';
	import { writable } from 'svelte/store';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Temporal } from 'temporal-polyfill';
	import CalendarSidebar from './CalendarSidebar.svelte';
	import {
		emptyPresentation,
		presentCalendars,
		validatePresentation,
		type PresentationMutation,
		type PresentationSnapshot
	} from '#lib/calendar/presentation.js';
	import CalendarToolbar from './CalendarToolbar.svelte';
	import EntryPanel from './EntryPanel.svelte';
	import RecurrenceDialog from './RecurrenceDialog.svelte';
	import SearchDialog from './SearchDialog.svelte';
	import MobileDock from './MobileDock.svelte';
	import AddSheet from './AddSheet.svelte';
	import RepeatIcon from './RepeatIcon.svelte';
	import TimeAxisHeader from './TimeAxisHeader.svelte';
	import {
		detachesOccurrence,
		isRecurring,
		sameRecurrenceRule
	} from '#lib/calendar/recurrence.js';
	import SettingsPanel from './SettingsPanel.svelte';
	import {
		disableReminderNotifications,
		enableReminderNotifications,
		notificationStatus,
		refreshReminderRegistration,
		sendTestReminderNotification,
		type NotificationStatus
	} from '#lib/calendar/notifications.js';
	import {
		defaultPreferences,
		defaultReminders,
		readPreferences,
		resolveDefaultEventCalendar,
		resolveDefaultTaskCalendar,
		resolveTheme,
		savePreferences,
		validatePreferences,
		type GeneralPreferences
	} from '#lib/calendar/preferences.js';
	import {
		defaultTimeAxisPreferences,
		readTimeAxisPreferences,
		saveTimeAxisPreferences,
		validateTimeAxisPreferences,
		type TimeAxisPreferences
	} from '#lib/calendar/time-axis-preferences.js';
	import {
		actionForEvent,
		defaultShortcutPreferences,
		readShortcutPreferences,
		resolveBindings,
		saveShortcutPreferences,
		validateShortcutPreferences,
		type ShortcutPreferences
	} from '#lib/calendar/shortcuts.js';
	import {
		ApiResponseError,
		RecurrenceChangeError,
		applyItemPatch,
		createItemStore,
		getPrefetchRange,
		requestItemDelete,
		requestItemPatch,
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
	import {
		initialPointerState,
		transitionPointer,
		type PointerEffect,
		type PointerInput,
		type PointerState,
		type PointerTarget
	} from '#lib/calendar/interaction/pointer.js';
	import {
		applyZoomBatch,
		clampZoom,
		zoomLimits,
		MAX_PX_PER_MIN,
		type ZoomInput
	} from '#lib/calendar/interaction/zoom.js';
	import {
		startSwipe,
		trackSwipe,
		type SwipeTracker
	} from '#lib/calendar/interaction/swipe.js';
	import {
		minutesFromLocalMidnight,
		calendarViewRange,
		daysInCalendarView,
		formatClockTime,
		formatTimedRange,
		navigationStepDays,
		snapToStep,
		toDisplayZone
	} from '#lib/calendar/time.js';
	import type {
		Calendar,
		CalendarItem,
		CalendarDateTime,
		CalendarViewMode,
		EventAvailability,
		EventVisibility,
		InvitationResponse,
		ItemPatch,
		DeleteScope,
		RecurrenceRule,
		Reminder,
		Participant,
		PlainDate,
		Source,
		ZonedDateTime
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
	let calendarsLoaded = $state(false);
	let savedGridScroll: number | null = null;
	let preferences = $state<GeneralPreferences>({ ...defaultPreferences });
	let timeAxisPreferences = $state<TimeAxisPreferences>({
		...defaultTimeAxisPreferences
	});
	let shortcutPreferences = $state<ShortcutPreferences>({
		...defaultShortcutPreferences
	});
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
	let preferenceError = $state<string | null>(null);
	let badgePermission = $state<typeof Notification.permission | null>(null);
	let badgePermissionPending = $state(false);
	let badgePermissionError = $state<string | null>(null);
	let reminderNotifications = $state<NotificationStatus>('unsupported');
	let reminderNotificationsPending = $state(false);
	let reminderNotificationsError = $state<string | null>(null);
	let reminderNotificationsNotice = $state<string | null>(null);
	let reminderCalendarSyncFailed = $state(false);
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

	let sources = $state<Source[]>([]);
	let rawCalendars = $state<Calendar[]>([]);
	let presentation = $state(emptyPresentation());
	let presentationRevision = $state<string | null>(null);
	let presentationError = $state<string | null>(null);
	let presentationBusy = $state(false);
	let presentationRequest = 0;
	let systemDark = $state(false);
	const resolvedTheme = $derived(resolveTheme(preferences.theme, systemDark));
	const calendars = $derived(
		presentCalendars(rawCalendars, presentation, resolvedTheme)
	);
	let visibilityError = $state<string | null>(null);
	let calendarLoadVersion = 0;
	let calendarStateVersion = 0;
	const calendarInvalidatedAt = $state<Record<string, number>>({});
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
	let pxPerMin = $state(1);
	let selectedItem = $state<CalendarItem | null>(null);
	let editorAnchor = $state<HTMLElement | null>(null);
	let editorOpen = $state(false);
	let editorTitle = $state('');
	let editorLocation = $state('');
	let editorDescription = $state('');
	let editorAvailability = $state<EventAvailability>('busy');
	let editorVisibility = $state<EventVisibility>('default');
	let editorTimeZone = $state('UTC');
	let editorRecurrence = $state<RecurrenceRule | null>(null);
	let editorReminders = $state<Reminder[]>([]);
	let editorParticipants = $state<Participant[]>([]);
	let editorStart = $state('');
	let editorEnd = $state('');
	let editorPreview = $state<{
		title: string;
		location: string | null;
		description: string | null;
		calendarId: string;
		allDay: boolean;
		start: string;
		end: string;
	} | null>(null);
	/** Schedule of the item being edited when it was opened. */
	let editorOriginalSchedule = $state<string | null>(null);
	let editorOriginalTimes: { start: string; end: string } | null = null;
	let historyVersion = $state(0);
	let scopeDialog = $state<{
		deleting: boolean;
		seriesOnly: boolean;
		affected: string[] | null;
	} | null>(null);
	let resolveScope: ((scope: DeleteScope | null) => void) | null = null;
	let editorAllDay = $state(false);
	/** Duration kept while a task's start is cleared, restored when a start is entered again. */
	let editorPendingDuration: { minutes?: number; days?: number } | null = null;
	let editorCalendarId = $state('');
	let editorKind = $state<'event' | 'task'>('event');
	/** A task with no start is undated; events always need a start. */
	const editorUndated = $derived(editorKind === 'task' && editorStart === '');
	let editorCompleted = $state(false);
	let editorError = $state<string | null>(null);
	let editorDateError = $state<string | null>(null);
	let overflowDay = $state<number | null>(null);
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
	let scrollElement: HTMLDivElement;
	let gridRoot: HTMLDivElement;
	let calendarPanel: HTMLElement;
	let toolbarHeight = $state(64);
	let initialScrollApplied = false;
	let zoomQueue: ZoomInput[] = [];
	let zoomFrame: number | null = null;
	let pinchActive = false;
	let pinchSample: {
		ids: [number, number];
		distance: number;
		pointerY: number;
	} | null = null;
	let swipe: SwipeTracker | null = null;
	let pointerState: PointerState = initialPointerState;
	let pointerPreview = $state<{
		itemId: string | null;
		allDay: boolean;
		start: string;
		end: string;
		dayIndex: number;
		title: string;
		calendarId: string;
	} | null>(null);
	let touchLongPress: number | null = null;
	let autoScrollFrame: number | null = null;
	let pointerClientY: number | null = null;
	let touchOrigin: {
		pointerId: number;
		x: number;
		y: number;
		target: PointerTarget;
	} | null = null;
	let suppressClick = false;
	// Creating from empty grid space requires a double click to avoid accidental drafts.
	const DOUBLE_CLICK_MS = 500;
	const DOUBLE_CLICK_DISTANCE_PX = 8;
	let lastEmptyClick: { time: number; x: number; y: number } | null = null;
	let miniDropDate = $state<string | null>(null);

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
		if (selectedItem) {
			selectedItem =
				state.tasks.find((item) => item.id === selectedItem?.id) ??
				selectedItem;
		}
	});

	const unsubscribe = itemStore.state.subscribe((state) => {
		itemState.items = state.items;
		itemState.loading = state.loading;
		itemState.error = state.error;
		itemState.notice = state.notice;
		if (selectedItem) {
			selectedItem =
				state.items.find((item) => item.id === selectedItem?.id) ??
				selectedItem;
		}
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
			return editorOpen ? (selectedItem?.id ?? null) : null;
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
		openTask,
		toggleCompletion: (item) => toggleTaskCompletion(item),
		quickAdd,
		loadCompleted: (calendarId, cursor) =>
			taskStore.loadCompleted(calendarId, cursor)
	};
	setTaskContext(taskContext);

	const visibleRange = $derived.by(() => {
		const focus = zonedStartOfDay(focusDate);
		return calendarViewRange(focus, viewMode, firstDayOfWeek);
	});

	const dayDates = $derived.by(() => {
		const dayCount = daysInCalendarView(viewMode);
		return Array.from({ length: dayCount }, (_, index) =>
			visibleRange.start.toPlainDate().add({ days: index })
		);
	});

	const rangeTitle = $derived(
		formatRangeTitle(visibleRange.start, visibleRange.end, viewMode)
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
		const selectedCalendarId = selectedItem?.calendarId;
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
	const editorPreviewBar = $derived(draftAllDayGeometry());

	function zonedStartOfDay(date: PlainDate): ZonedDateTime {
		return Temporal.ZonedDateTime.from({
			timeZone: displayZone,
			year: date.year,
			month: date.month,
			day: date.day,
			hour: 0
		});
	}

	function formatRangeTitle(
		start: ZonedDateTime,
		end: ZonedDateTime,
		mode: CalendarViewMode
	): string {
		const lastDate = end.subtract({ days: 1 }).toPlainDate();
		if (mode === 'day') {
			return new Intl.DateTimeFormat(undefined, {
				timeZone: displayZone,
				weekday: 'long',
				month: 'long',
				day: 'numeric',
				year: 'numeric'
			}).format(start.epochMilliseconds);
		}
		const formatter = new Intl.DateTimeFormat(undefined, {
			timeZone: displayZone,
			month: 'long',
			day: 'numeric',
			year: 'numeric'
		});
		return `${formatter.format(start.epochMilliseconds)} – ${formatter.format(zonedStartOfDay(lastDate).epochMilliseconds)}`;
	}

	function formatDayLabel(date: PlainDate): string {
		const value = date.toZonedDateTime({
			timeZone: displayZone,
			plainTime: '12:00'
		});
		return new Intl.DateTimeFormat(undefined, {
			weekday: 'short',
			timeZone: displayZone
		}).format(value.epochMilliseconds);
	}

	function formatDayNumber(date: PlainDate): string {
		const value = date.toZonedDateTime({
			timeZone: displayZone,
			plainTime: '12:00'
		});
		return new Intl.DateTimeFormat(undefined, {
			day: 'numeric',
			timeZone: displayZone
		}).format(value.epochMilliseconds);
	}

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

	async function loadCalendars(): Promise<void> {
		const version = ++calendarLoadVersion;
		try {
			const response = await fetch('/api/calendars');
			const payload: unknown = await response.json();
			if (!response.ok) {
				const message =
					typeof payload === 'object' &&
					payload !== null &&
					'error' in payload &&
					typeof payload.error === 'string'
						? payload.error
						: `Could not load calendars (HTTP ${response.status})`;
				throw new Error(message);
			}
			if (
				typeof payload !== 'object' ||
				payload === null ||
				!('sources' in payload) ||
				!('calendars' in payload) ||
				!Array.isArray(payload.sources) ||
				!Array.isArray(payload.calendars)
			) {
				throw new TypeError('Calendars API returned an invalid response');
			}
			if (version !== calendarLoadVersion) return;
			const nextCalendars = payload.calendars as Calendar[];
			const nextIds = new Set(nextCalendars.map((calendar) => calendar.id));
			pruneCalendarState(
				new Set(
					calendars
						.filter((calendar) => !nextIds.has(calendar.id))
						.map((calendar) => calendar.id)
				)
			);
			sources = payload.sources as Source[];
			visibilityError = null;
			const savedVisibility = readVisibilityPreferences();
			rawCalendars = nextCalendars.map((calendar) => ({
				...calendar,
				visible: savedVisibility[calendar.id] ?? calendar.visible
			}));
			calendarsLoaded = true;
		} catch (error) {
			if (version !== calendarLoadVersion) return;
			visibilityError =
				error instanceof Error
					? error.message
					: 'Could not load calendar sources';
			throw error;
		}
	}

	async function presentationResponse(
		response: Response
	): Promise<PresentationSnapshot> {
		const payload: unknown = await response.json();
		if (!response.ok) {
			throw new Error(
				typeof payload === 'object' &&
					payload !== null &&
					'error' in payload &&
					typeof payload.error === 'string'
					? payload.error
					: `Could not load sidebar (HTTP ${response.status})`
			);
		}
		if (
			!payload ||
			typeof payload !== 'object' ||
			!('revision' in payload) ||
			typeof payload.revision !== 'string' ||
			!('presentation' in payload)
		)
			throw new TypeError('Sidebar API returned an invalid response');
		return {
			revision: payload.revision,
			presentation: validatePresentation(payload.presentation)
		};
	}

	async function loadPresentation(preserveError = false): Promise<void> {
		if (presentationBusy && !preserveError) return;
		const request = ++presentationRequest;
		try {
			const snapshot = await presentationResponse(
				await fetch('/api/calendar-presentation')
			);
			if (request !== presentationRequest) return;
			presentation = snapshot.presentation;
			presentationRevision = snapshot.revision;
			if (!preserveError) presentationError = null;
		} catch (error) {
			if (request !== presentationRequest) return;
			presentationError =
				error instanceof Error ? error.message : 'Could not load sidebar';
		}
	}

	async function changePresentation(
		mutation: PresentationMutation
	): Promise<boolean> {
		if (presentationBusy || !presentationRevision) {
			presentationError = 'Sidebar is not ready to save. Refresh and retry.';
			return false;
		}
		presentationBusy = true;
		presentationError = null;
		++presentationRequest;
		try {
			const response = await fetch('/api/calendar-presentation', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					revision: presentationRevision,
					calendarIds: rawCalendars.map((calendar) => calendar.id),
					mutation
				})
			});
			const snapshot = await presentationResponse(response);
			presentation = snapshot.presentation;
			presentationRevision = snapshot.revision;
			return true;
		} catch (error) {
			presentationError =
				error instanceof Error ? error.message : 'Could not save sidebar';
			await loadPresentation(true);
			return false;
		} finally {
			presentationBusy = false;
		}
	}

	function cancelInteraction(): void {
		if (touchLongPress !== null) window.clearTimeout(touchLongPress);
		touchLongPress = null;
		touchOrigin = null;
		if (pointerState.phase !== 'idle') {
			const pointerId = pointerState.pointerId;
			dispatchPointer({ type: 'escape' });
			if (calendarPanel?.hasPointerCapture(pointerId))
				calendarPanel.releasePointerCapture(pointerId);
		}
		stopEdgeAutoScroll();
	}

	function openSettings(event: MouseEvent): void {
		if (narrowScreen) sidebarOpen = false;
		cancelInteraction();
		editorOpen = false;
		selectedItem = null;
		editorAnchor = null;
		settingsTrigger =
			event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
		settingsSection = 'general';
		settingsOpen = true;
	}

	function closeSettings(): void {
		settingsOpen = false;
		void tick().then(() => settingsTrigger?.focus());
	}

	async function enableHomeScreenBadge(): Promise<void> {
		if (badgePermission !== 'default' || badgePermissionPending) return;
		badgePermissionPending = true;
		badgePermissionError = null;
		try {
			badgePermission = await Notification.requestPermission();
		} catch (error) {
			badgePermissionError =
				error instanceof Error
					? error.message
					: 'Could not request badge permission';
		} finally {
			badgePermissionPending = false;
		}
	}

	function deviceRegistration() {
		return {
			timeZone: displayZone,
			allDayReminderTime: preferences.allDayReminderTime ?? '08:00',
			mutedCalendarIds: preferences.mutedCalendarIds ?? []
		};
	}

	async function toggleReminderNotifications(enable: boolean): Promise<void> {
		if (reminderNotificationsPending) return;
		reminderNotificationsPending = true;
		reminderNotificationsError = null;
		reminderNotificationsNotice = null;
		try {
			reminderNotifications = enable
				? await enableReminderNotifications(deviceRegistration())
				: await disableReminderNotifications();
			if (enable && reminderNotifications === 'enabled' && badgePermission)
				badgePermission = Notification.permission;
			reminderCalendarSyncFailed = false;
		} catch (error) {
			reminderNotificationsError =
				error instanceof Error
					? error.message
					: 'Could not change reminder notifications';
			reminderNotifications = await notificationStatus().catch(
				() => reminderNotifications
			);
		} finally {
			reminderNotificationsPending = false;
		}
	}

	async function changeReminderCalendars(
		mutedCalendarIds: string[]
	): Promise<void> {
		if (reminderNotificationsPending) return;
		if (!changePreferences({ ...preferences, mutedCalendarIds })) return;
		reminderNotificationsError = null;
		reminderNotificationsNotice = null;
		reminderCalendarSyncFailed = false;
		if (reminderNotifications !== 'enabled') return;
		reminderNotificationsPending = true;
		try {
			const refreshed = await refreshReminderRegistration(deviceRegistration());
			if (!refreshed)
				throw new Error('Enable reminder notifications on this device first');
		} catch (error) {
			reminderCalendarSyncFailed = true;
			reminderNotificationsError =
				'Calendar choices are saved in this browser but could not be applied on the server. ' +
				(error instanceof Error ? error.message : 'Could not update reminders');
		} finally {
			reminderNotificationsPending = false;
		}
	}

	async function sendTestNotification(): Promise<void> {
		if (reminderNotificationsPending) return;
		reminderNotificationsPending = true;
		reminderNotificationsError = null;
		reminderNotificationsNotice = null;
		try {
			await sendTestReminderNotification();
			reminderNotificationsNotice =
				'Test notification sent. It should appear on this device shortly.';
		} catch (error) {
			reminderNotificationsError =
				error instanceof Error
					? error.message
					: 'Could not send a test notification';
			reminderNotifications = await notificationStatus().catch(
				() => reminderNotifications
			);
		} finally {
			reminderNotificationsPending = false;
		}
	}

	/** Keeps the server's copy of this device's zone and all-day time current. */
	function syncReminderRegistration(): void {
		if (reminderNotifications !== 'enabled') return;
		void refreshReminderRegistration(deviceRegistration()).catch(
			(error: unknown) => {
				reminderNotificationsError =
					error instanceof Error
						? error.message
						: 'Could not update reminder registration';
			}
		);
	}

	function changePreferences(value: GeneralPreferences): boolean {
		try {
			const valid = validatePreferences(value);
			savePreferences(localStorage, valid);
			cancelInteraction();
			if (valid.defaultView && valid.defaultView !== preferences.defaultView)
				wideViewMode = valid.defaultView;
			const registrationChanged =
				valid.timeZone !== preferences.timeZone ||
				valid.allDayReminderTime !== preferences.allDayReminderTime;
			preferences = valid;
			if (registrationChanged) syncReminderRegistration();
			taskTimeFormat.set(valid.timeFormat);
			now = Temporal.Now.zonedDateTimeISO(displayZone);
			initialScrollApplied = false;
			preferenceError = null;
			return true;
		} catch (error) {
			preferenceError =
				error instanceof Error
					? error.message
					: 'Could not save General preferences';
			preferences = { ...preferences };
			return false;
		}
	}

	function changeShortcuts(value: ShortcutPreferences): boolean {
		try {
			const valid = validateShortcutPreferences(value);
			saveShortcutPreferences(localStorage, valid);
			shortcutPreferences = valid;
			preferenceError = null;
			return true;
		} catch (error) {
			preferenceError =
				error instanceof Error
					? error.message
					: 'Could not save keyboard shortcuts';
			return false;
		}
	}

	function changeTimeAxisPreferences(value: TimeAxisPreferences): boolean {
		try {
			const valid = validateTimeAxisPreferences(value);
			saveTimeAxisPreferences(localStorage, valid);
			timeAxisPreferences = valid;
			preferenceError = null;
			return true;
		} catch (error) {
			preferenceError =
				error instanceof Error
					? error.message
					: 'Could not save time-axis preferences';
			return false;
		}
	}

	function toggleTimeAxis(): void {
		changeTimeAxisPreferences({
			...timeAxisPreferences,
			collapsed: !timeAxisPreferences.collapsed
		});
	}

	function pruneCalendarState(affected: ReadonlySet<string>): void {
		if (!affected.size) return;
		calendarStateVersion += 1;
		for (const id of affected) calendarInvalidatedAt[id] = calendarStateVersion;
		cancelInteraction();
		itemStore.pruneCalendars(affected);
		taskStore.pruneCalendars(affected);
		rawCalendars = rawCalendars.filter(
			(calendar) => !affected.has(calendar.id)
		);
		historyVersion += 1;
		if (
			(selectedItem && affected.has(selectedItem.calendarId)) ||
			(editorOpen && affected.has(editorCalendarId))
		) {
			editorOpen = false;
			selectedItem = null;
			itemState.notice = 'The connection changed; its entry editor was closed.';
		}
	}

	async function refreshSources(sourceId?: string): Promise<void> {
		const affected = new Set(
			calendars
				.filter((calendar) => !sourceId || calendar.sourceId === sourceId)
				.map((calendar) => calendar.id)
		);
		pruneCalendarState(affected);
		sources = sources.filter((source) => source.id !== sourceId);
		await loadCalendars();
		await Promise.all([loadVisibleItems(), taskStore.load()]);
	}

	function readVisibilityPreferences(
		throwOnFailure = false
	): Record<string, boolean> {
		try {
			const raw = localStorage.getItem('zkoyomi.calendarVisibility');
			if (!raw) return {};
			const parsed: unknown = JSON.parse(raw);
			if (
				typeof parsed !== 'object' ||
				parsed === null ||
				Array.isArray(parsed)
			) {
				throw new TypeError(
					'Saved calendar visibility preferences are invalid'
				);
			}
			const result: Record<string, boolean> = {};
			for (const [id, value] of Object.entries(parsed)) {
				if (typeof value !== 'boolean') {
					throw new TypeError(
						'Saved calendar visibility preferences are invalid'
					);
				}
				result[id] = value;
			}
			return result;
		} catch (error) {
			if (throwOnFailure) throw error;
			visibilityError =
				error instanceof Error
					? error.message
					: 'Could not load saved calendar visibility';
			return {};
		}
	}

	function toggleCalendar(calendarId: string): void {
		const calendar = calendars.find((entry) => entry.id === calendarId);
		if (calendar) setCalendarVisibility([calendarId], !calendar.visible);
	}

	function setCalendarVisibility(ids: string[], visible: boolean): void {
		try {
			const affected = new Set(ids);
			const next = rawCalendars.map((calendar) =>
				affected.has(calendar.id) ? { ...calendar, visible } : calendar
			);
			localStorage.setItem(
				'zkoyomi.calendarVisibility',
				JSON.stringify({
					...readVisibilityPreferences(true),
					...Object.fromEntries(
						next.map((calendar) => [calendar.id, calendar.visible])
					)
				})
			);
			rawCalendars = next;
			visibilityError = null;
		} catch (error) {
			visibilityError =
				error instanceof Error
					? error.message
					: 'Could not save calendar visibility';
		}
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
		if (editorOpen) closeEditor();
		const selector = (attribute: string) =>
			`[${attribute}="${CSS.escape(item.id)}"]`;
		const nextFrame = () =>
			new Promise<void>((done) => requestAnimationFrame(() => done()));
		if (item.start === null) {
			await goto(resolve('/tasks/[view=taskView]', { view: 'inbox' }));
			const row = await waitForElement(selector('data-task-id'));
			if (!row) return;
			row.scrollIntoView({ block: 'center' });
			openTask(taskStore.find(item.id) ?? item, row);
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
		openTask(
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

	function openItem(item: CalendarItem, event?: Event): void {
		if (suppressClick) {
			suppressClick = false;
			event?.preventDefault();
			event?.stopPropagation();
			return;
		}
		event?.stopPropagation();
		if (narrowScreen) sidebarOpen = false;
		selectedItem = item;
		editorAnchor =
			event?.currentTarget instanceof HTMLElement ? event.currentTarget : null;
		editorTitle = item.title;
		editorLocation = item.location ?? '';
		editorDescription = item.description ?? '';
		editorAvailability = item.availability ?? 'busy';
		editorVisibility = item.visibility ?? 'default';
		const calendar = calendars.find((entry) => entry.id === item.calendarId);
		editorTimeZone =
			calendar?.capabilities?.timeZone === 'read-write'
				? (item.timeZone ??
					(item.start instanceof Temporal.ZonedDateTime
						? item.start.timeZoneId
						: displayZone))
				: displayZone;
		editorRecurrence = item.recurrenceRule ?? null;
		editorReminders = item.reminders ?? [];
		editorParticipants = item.participants ?? [];
		editorAllDay = item.allDay;
		editorPendingDuration = null;
		if (item.start === null || item.end === null) {
			editorStart = '';
			editorEnd = '';
		} else {
			editorStart = item.allDay
				? (item.start as PlainDate).toString()
				: toDisplayZone(item.start as ZonedDateTime, editorTimeZone)
						.toPlainDateTime()
						.toString()
						.slice(0, 16);
			editorEnd = item.allDay
				? (item.end as PlainDate).toString()
				: toDisplayZone(item.end as ZonedDateTime, editorTimeZone)
						.toPlainDateTime()
						.toString()
						.slice(0, 16);
		}
		editorCalendarId = item.calendarId;
		editorKind = item.kind;
		editorCompleted = item.task?.status === 'COMPLETED';
		editorError = null;
		editorOpen = true;
		updateEditorPreview();
		editorOriginalSchedule = scheduleKey(editorPreview);
		editorOriginalTimes = editorPreview
			? {
					start: editorAllDay
						? editorPreview.start
						: Temporal.PlainDateTime.from(editorPreview.start)
								.toZonedDateTime(editorTimeZone)
								.toString(),
					end: editorAllDay
						? editorPreview.end
						: Temporal.PlainDateTime.from(editorPreview.end)
								.toZonedDateTime(editorTimeZone)
								.toString()
				}
			: null;
	}

	function openTask(item: CalendarItem, anchor: HTMLElement): void {
		if (narrowScreen) sidebarOpen = false;
		openItem(item);
		editorAnchor = anchor;
	}

	/** Fills the editor's time fields from a date when the schedule is empty. */
	function setDefaultEditorTimes(date: PlainDate): void {
		if (editorAllDay) {
			editorStart = date.toString();
			editorEnd = date.add({ days: 1 }).toString();
			return;
		}
		const start = date.toZonedDateTime({
			timeZone: editorTimeZone,
			plainTime: '09:00'
		});
		editorStart = start.toPlainDateTime().toString().slice(0, 16);
		editorEnd = start
			.add({ minutes: Math.max(30, snapMinutes) })
			.toPlainDateTime()
			.toString()
			.slice(0, 16);
	}

	function openDraft(
		date = now.toPlainDate(),
		minute?: number,
		allDay = false,
		anchor: HTMLElement | null = null
	): void {
		selectedItem = null;
		editorAnchor = anchor;
		editorAllDay = allDay;
		editorPendingDuration = null;
		editorKind = 'event';
		editorCompleted = false;
		editorTitle = '';
		editorLocation = '';
		editorDescription = '';
		editorAvailability = 'busy';
		editorVisibility = 'default';
		editorTimeZone = displayZone;
		editorRecurrence = null;
		editorReminders = [];
		editorParticipants = [];
		editorCalendarId = writableCalendarId();
		applyRememberedDraftKind();
		applyDraftReminderDefault();
		if (allDay) {
			editorStart = date.toString();
			editorEnd = date.add({ days: 1 }).toString();
		} else {
			const startMinute =
				minute ?? snapToStep(minutesFromLocalMidnight(now), snapMinutes);
			const start = date
				.toPlainDateTime('00:00')
				.add({ minutes: startMinute })
				.toZonedDateTime(displayZone);
			editorStart = start.toPlainDateTime().toString().slice(0, 16);
			editorEnd = start
				.add({ minutes: Math.max(30, snapMinutes) })
				.toPlainDateTime()
				.toString()
				.slice(0, 16);
		}
		editorError = null;
		editorOpen = true;
		updateEditorPreview();
	}

	function closeEditor(): void {
		editorOpen = false;
		selectedItem = null;
		editorAnchor = null;
	}

	function changeEditorKind(kind: 'event' | 'task'): void {
		const previousDefault = defaultReminders(
			preferences,
			editorKind,
			calendars.find((calendar) => calendar.id === editorCalendarId),
			!editorUndated
		);
		const wasUndated = editorUndated;
		editorKind = kind;
		// An event always needs a schedule, so an undated task's empty fields are filled.
		if (kind === 'event' && wasUndated)
			setDefaultEditorTimes(now.toPlainDate());
		const supportsKind = (calendar: Calendar) =>
			kind === 'event' ? calendar.supports.events : calendar.supports.tasks;
		const current = calendars.find(
			(calendar) =>
				calendar.id === editorCalendarId &&
				!calendar.readOnly &&
				supportsKind(calendar)
		);
		const compatible =
			current ??
			calendars.find(
				(calendar) => !calendar.readOnly && supportsKind(calendar)
			);
		if (!compatible) {
			editorError = `No writable calendar supports ${kind}s.`;
			return;
		}
		editorCalendarId = compatible.id;
		editorError = null;
		if (!selectedItem) rememberDraftKind(kind);
		applyDraftReminderDefault(previousDefault);
		updateEditorPreview();
	}

	function updateEditorPreview(): void {
		if (editorUndated) {
			editorPreview = null;
			editorDateError =
				editorRecurrence !== null || (selectedItem?.recurrence ?? null) !== null
					? 'A repeating task needs a start date.'
					: null;
			return;
		}
		try {
			if (editorAllDay) {
				const start = Temporal.PlainDate.from(editorStart);
				const end = Temporal.PlainDate.from(editorEnd);
				if (Temporal.PlainDate.compare(start, end) >= 0) {
					editorDateError = 'End date must be after start date.';
					return;
				}
			} else {
				const start = Temporal.PlainDateTime.from(editorStart);
				const end = Temporal.PlainDateTime.from(editorEnd);
				if (Temporal.PlainDateTime.compare(start, end) >= 0) {
					editorDateError = 'End time must be after start time.';
					return;
				}
			}
			editorDateError = null;
			editorPreview = {
				title: editorTitle,
				location: editorLocation || null,
				description: editorDescription || null,
				calendarId: editorCalendarId,
				allDay: editorAllDay,
				start: editorStart,
				end: editorEnd
			};
		} catch {
			editorDateError = 'Enter a valid start and end date/time.';
		}
	}

	function changeEditorTitle(value: string): void {
		editorTitle = value;
		updateEditorPreview();
	}

	function changeEditorCalendar(value: string): void {
		editorCalendarId = value;
		applyDraftReminderDefault();
		updateEditorPreview();
	}

	/** Length of the current schedule, or null when it is empty or invalid. */
	function editorDuration(
		start: string,
		end: string
	): { minutes?: number; days?: number } | null {
		try {
			if (editorAllDay) {
				const days = Temporal.PlainDate.from(start).until(
					Temporal.PlainDate.from(end)
				).days;
				return days > 0 ? { days } : null;
			}
			const minutes = Temporal.PlainDateTime.from(start)
				.until(Temporal.PlainDateTime.from(end))
				.total({ unit: 'minutes' });
			return minutes > 0 ? { minutes } : null;
		} catch {
			return null;
		}
	}

	/** Moves the end with the start so the entry keeps its duration. */
	function changeEditorStart(value: string): void {
		const duration =
			editorDuration(editorStart, editorEnd) ?? editorPendingDuration;
		const wasEmpty = editorStart === '';
		editorStart = value;
		if (value === '') {
			if (editorKind === 'task') {
				editorPendingDuration = duration;
				editorEnd = '';
				editorReminders = [];
			}
			updateEditorPreview();
			return;
		}
		try {
			if (editorAllDay) {
				editorEnd = Temporal.PlainDate.from(value)
					.add({ days: duration?.days ?? 1 })
					.toString();
			} else {
				editorEnd = Temporal.PlainDateTime.from(value)
					.add({ minutes: duration?.minutes ?? Math.max(30, snapMinutes) })
					.toString()
					.slice(0, 16);
			}
			editorPendingDuration = null;
			if (wasEmpty) applyDraftReminderDefault();
		} catch {
			// A partially typed start keeps the previous end until it is complete.
		}
		updateEditorPreview();
	}

	function changeEditorEnd(value: string): void {
		editorEnd = value;
		updateEditorPreview();
	}

	function scheduleKey(
		preview: {
			calendarId: string;
			allDay: boolean;
			start: string;
			end: string;
		} | null
	): string | null {
		if (!preview) return null;
		return [
			preview.calendarId,
			preview.allDay,
			preview.start,
			preview.end
		].join('|');
	}

	/** An existing item only needs a ghost once its schedule or calendar moves. */
	function draftGhostVisible(): boolean {
		return (
			!selectedItem || scheduleKey(editorPreview) !== editorOriginalSchedule
		);
	}

	/** Dates the editor draft occupies in the all-day row, if any. */
	function draftSpan(): { start: PlainDate; end: PlainDate } | null {
		if (!editorPreview) return null;
		try {
			if (editorPreview.allDay) {
				return {
					start: Temporal.PlainDate.from(editorPreview.start),
					end: Temporal.PlainDate.from(editorPreview.end)
				};
			}
			return allDaySpan(
				{
					allDay: false,
					start: Temporal.PlainDateTime.from(editorPreview.start)
						.toZonedDateTime(editorTimeZone)
						.withTimeZone(displayZone),
					end: Temporal.PlainDateTime.from(editorPreview.end)
						.toZonedDateTime(editorTimeZone)
						.withTimeZone(displayZone)
				},
				displayZone
			);
		} catch {
			return null;
		}
	}

	function draftAllDayGeometry() {
		if (!editorOpen || !draftGhostVisible()) return null;
		const span = draftSpan();
		if (!span) return null;
		const visibleStart = visibleRange.start.toPlainDate();
		const startDayIndex = Math.max(0, span.start.since(visibleStart).days);
		const endDayIndex = Math.min(
			dayDates.length,
			span.end.since(visibleStart).days
		);
		if (startDayIndex >= endDayIndex) return null;
		return { startDayIndex, endDayIndex };
	}

	function draftTimedGeometry(date: PlainDate) {
		if (
			!editorOpen ||
			!editorPreview ||
			editorPreview.allDay ||
			!draftGhostVisible() ||
			draftSpan()
		)
			return null;
		try {
			const start = Temporal.PlainDateTime.from(editorPreview.start)
				.toZonedDateTime(editorTimeZone)
				.withTimeZone(displayZone);
			const end = Temporal.PlainDateTime.from(editorPreview.end)
				.toZonedDateTime(editorTimeZone)
				.withTimeZone(displayZone);
			const dayStart = zonedStartOfDay(date);
			const dayEnd = zonedStartOfDay(date.add({ days: 1 }));
			if (
				Temporal.ZonedDateTime.compare(start, end) >= 0 ||
				Temporal.ZonedDateTime.compare(start, dayEnd) >= 0 ||
				Temporal.ZonedDateTime.compare(end, dayStart) <= 0
			) {
				return null;
			}
			const top =
				Temporal.PlainDate.compare(start.toPlainDate(), date) < 0
					? 0
					: minutesFromLocalMidnight(start);
			const bottom =
				Temporal.PlainDate.compare(end.toPlainDate(), date) > 0
					? 1440
					: minutesFromLocalMidnight(end);
			return { top, height: Math.max(snapMinutes, bottom - top) };
		} catch {
			return null;
		}
	}

	/** Applies the default reminder to a draft that has none of its own yet. */
	function applyDraftReminderDefault(previousDefault: Reminder[] = []): void {
		if (selectedItem) return;
		if (
			editorReminders.length &&
			JSON.stringify(editorReminders) !== JSON.stringify(previousDefault)
		)
			return;
		editorReminders = defaultReminders(
			preferences,
			editorKind,
			calendars.find((calendar) => calendar.id === editorCalendarId),
			!editorUndated
		);
	}

	function writableCalendarId(): string {
		return (
			resolveDefaultEventCalendar(
				calendars.filter((calendar) => calendar.visible),
				preferences.defaultEventCalendarId
			)?.id ?? ''
		);
	}

	const DRAFT_KIND_KEY = 'zkoyomi.draftKind';

	function rememberDraftKind(kind: 'event' | 'task'): void {
		try {
			localStorage.setItem(DRAFT_KIND_KEY, kind);
		} catch {
			// Remembering the draft type is best effort.
		}
	}

	/** Starts a new draft as a task when that was the last choice and a task list can take it. */
	function applyRememberedDraftKind(): void {
		let remembered: string | null;
		try {
			remembered = localStorage.getItem(DRAFT_KIND_KEY);
		} catch {
			return;
		}
		if (remembered !== 'task') return;
		const destination = resolveDefaultTaskCalendar(
			calendars,
			preferences.defaultTaskCalendarId ?? editorCalendarId
		);
		if (!destination) return;
		editorKind = 'task';
		editorCalendarId = destination.id;
	}

	function changeEditorAllDay(allDay: boolean): void {
		if (editorAllDay === allDay) return;
		if (editorUndated) {
			editorAllDay = allDay;
			editorPendingDuration = null;
			updateEditorPreview();
			return;
		}
		if (allDay) {
			const start = Temporal.PlainDateTime.from(editorStart).toPlainDate();
			const end = Temporal.PlainDateTime.from(editorEnd).toPlainDate();
			editorStart = start.toString();
			editorEnd =
				Temporal.PlainDate.compare(end, start) <= 0
					? start.add({ days: 1 }).toString()
					: end.toString();
		} else {
			const startDate = Temporal.PlainDate.from(editorStart);
			const start = startDate.toZonedDateTime({
				timeZone: displayZone,
				plainTime: '09:00'
			});
			editorStart = start.toPlainDateTime().toString().slice(0, 16);
			editorEnd = start
				.add({ minutes: Math.max(30, snapMinutes) })
				.toPlainDateTime()
				.toString()
				.slice(0, 16);
		}
		editorAllDay = allDay;
		updateEditorPreview();
	}

	function changeEditorTimeZone(timeZone: string): void {
		if (editorAllDay) {
			editorTimeZone = timeZone;
			updateEditorPreview();
			return;
		}
		try {
			Temporal.Now.zonedDateTimeISO(timeZone);
			const start = Temporal.ZonedDateTime.from(
				`${editorStart}[${editorTimeZone}]`
			);
			const end = Temporal.ZonedDateTime.from(
				`${editorEnd}[${editorTimeZone}]`
			);
			editorStart = start
				.withTimeZone(timeZone)
				.toPlainDateTime()
				.toString()
				.slice(0, 16);
			editorEnd = end
				.withTimeZone(timeZone)
				.toPlainDateTime()
				.toString()
				.slice(0, 16);
			editorTimeZone = timeZone;
			updateEditorPreview();
		} catch {
			editorError = 'Choose a valid time zone.';
		}
	}

	function sameEditorTime(a: string | null, b: string | null): boolean {
		if (!a || !b) return a === b;
		const date = /^\d{4}-\d{2}-\d{2}$/.test(a);
		if (date !== /^\d{4}-\d{2}-\d{2}$/.test(b)) return false;
		return date
			? a === b
			: Temporal.ZonedDateTime.compare(
					Temporal.ZonedDateTime.from(a),
					Temporal.ZonedDateTime.from(b)
				) === 0;
	}

	function chooseRecurrenceScope(
		deleting: boolean,
		seriesOnly = false,
		affected: string[] | null = null
	): Promise<DeleteScope | null> {
		if (resolveScope)
			throw new Error('A recurrence action is already awaiting confirmation');
		scopeDialog = { deleting, seriesOnly, affected };
		return new Promise((resolve) => {
			resolveScope = resolve;
		});
	}

	function finishRecurrenceScope(scope: DeleteScope | null): void {
		const resolve = resolveScope;
		resolveScope = null;
		scopeDialog = null;
		resolve?.(scope);
	}
	onDestroy(() => resolveScope?.(null));

	let recurrenceRefreshError = $state<string | null>(null);
	async function refreshRecurringViews(
		failureMessage = 'Saved on the provider, but refreshing occurrences failed'
	): Promise<void> {
		const results = await Promise.allSettled([
			loadVisibleItems(true),
			taskStore.load()
		]);
		const failed = results.filter((result) => result.status === 'rejected');
		if (results[1].status === 'fulfilled') historyVersion += 1;
		recurrenceRefreshError = failed.length
			? `${failureMessage}: ${failed.map((result) => (result.status === 'rejected' && result.reason instanceof Error ? result.reason.message : 'Refresh failed')).join('; ')}`
			: null;
	}

	/** Records the signed-in attendee's answer to a Google invitation. */
	async function respondToInvitation(
		response: InvitationResponse
	): Promise<void> {
		const original = selectedItem;
		if (!original || scopeDialog) return;
		editorError = null;
		try {
			let scope: 'series' | 'occurrence' = 'series';
			if (isRecurring(original)) {
				const chosen = await chooseRecurrenceScope(false);
				if (!chosen || chosen === 'future') return;
				scope = chosen;
			}
			const saved = await updateItem(original, {
				scope,
				etag: original.etag,
				seriesEtag: original.seriesEtag,
				responseStatus: response
			});
			if (selectedItem === original) {
				selectedItem = saved;
				editorParticipants = saved.participants ?? [];
			}
		} catch (error) {
			editorError =
				error instanceof Error ? error.message : 'Could not send the response';
		}
	}

	async function saveEntry(): Promise<void> {
		if (scopeDialog) return;
		editorError = null;
		try {
			updateEditorPreview();
			if (editorDateError) throw new Error(editorDateError);
			const destination = calendars.find(
				(calendar) => calendar.id === editorCalendarId
			);
			if (
				!destination ||
				destination.readOnly ||
				(editorKind === 'event'
					? !destination.supports.events
					: !destination.supports.tasks)
			) {
				throw new Error(
					`Choose a writable calendar that supports ${editorKind}s.`
				);
			}
			const undated = editorUndated;
			const start = undated
				? null
				: editorAllDay
					? Temporal.PlainDate.from(editorStart).toString()
					: Temporal.PlainDateTime.from(editorStart)
							.toZonedDateTime(editorTimeZone)
							.toString();
			const end = undated
				? null
				: editorAllDay
					? Temporal.PlainDate.from(editorEnd).toString()
					: Temporal.PlainDateTime.from(editorEnd)
							.toZonedDateTime(editorTimeZone)
							.toString();
			const eventDetails =
				editorKind === 'event'
					? {
							...(destination.capabilities?.availability === 'read-write'
								? { availability: editorAvailability }
								: {}),
							...(destination.capabilities?.visibility === 'read-write'
								? { visibility: editorVisibility }
								: {})
						}
					: {};
			const participantsChanged =
				JSON.stringify(editorParticipants) !==
				JSON.stringify(selectedItem?.participants ?? []);
			if (
				editorKind === 'event' &&
				participantsChanged &&
				destination.capabilities?.participantNotifications === 'controllable'
			) {
				const confirmed = window.confirm(
					'Participant changes may send invitations or updates through this provider. Continue and notify participants?'
				);
				if (!confirmed) return;
			}
			if (selectedItem) {
				let original = selectedItem;
				const completionChanged = Boolean(
					original.task &&
					editorCompleted !== (original.task.status === 'COMPLETED')
				);
				const completingOccurrence =
					completionChanged && editorCompleted && isRecurring(original);
				const patch: ItemPatch = {
					scope: 'series',
					etag: original.etag,
					seriesEtag: original.seriesEtag
				};
				if (editorTitle !== original.title) patch.title = editorTitle;
				if (editorLocation !== (original.location ?? ''))
					patch.location = editorLocation || null;
				if (editorDescription !== (original.description ?? ''))
					patch.description = editorDescription || null;
				if (editorCalendarId !== original.calendarId)
					patch.calendarId = editorCalendarId;
				const scheduleChanged =
					editorAllDay !== original.allDay ||
					undated !== (original.start === null) ||
					(!undated &&
						(!sameEditorTime(start, editorOriginalTimes?.start ?? null) ||
							!sameEditorTime(end, editorOriginalTimes?.end ?? null)));
				if (scheduleChanged) {
					patch.start = start;
					patch.end = end;
					if (!undated) patch.allDay = editorAllDay;
				}
				if (
					destination.capabilities?.timeZone === 'read-write' &&
					editorTimeZone !==
						(original.timeZone ??
							(original.start instanceof Temporal.ZonedDateTime
								? original.start.timeZoneId
								: displayZone))
				)
					patch.timeZone = editorTimeZone;
				const repeatChanged = !sameRecurrenceRule(
					editorRecurrence,
					original.recurrenceRule
				);
				if (
					destination.capabilities?.recurrence === 'read-write' &&
					repeatChanged &&
					!completingOccurrence
				) {
					if (
						editorKind === 'task' &&
						(undated || (!original.task?.start && !scheduleChanged))
					)
						throw new Error(
							'Set an explicit start schedule before repeating this task.'
						);
					patch.recurrenceRule = editorRecurrence;
				}
				if (
					destination.capabilities?.reminders === 'read-write' &&
					JSON.stringify(editorReminders) !==
						JSON.stringify(original.reminders ?? [])
				)
					patch.reminders = editorReminders;
				if (editorKind === 'event') {
					if (
						eventDetails.availability &&
						eventDetails.availability !== original.availability
					)
						patch.availability = eventDetails.availability;
					if (
						eventDetails.visibility &&
						eventDetails.visibility !== original.visibility
					)
						patch.visibility = eventDetails.visibility;
					if (
						destination.capabilities?.participants === 'read-write' &&
						participantsChanged
					) {
						patch.participants = editorParticipants;
						patch.notifyParticipants = true;
					}
				}
				const fieldsChanged = Object.keys(patch).some(
					(key) => !['scope', 'etag', 'seriesEtag'].includes(key)
				);
				if (completingOccurrence) {
					patch.scope = 'occurrence';
					patch.status = 'COMPLETED';
				} else if (isRecurring(original) && fieldsChanged) {
					const scope = await chooseRecurrenceScope(
						false,
						repeatChanged || Boolean(patch.calendarId)
					);
					if (!scope || scope === 'future') return;
					patch.scope = scope;
				}
				if (completionChanged && !completingOccurrence) {
					original = await updateItem(original, {
						scope: isRecurring(original) ? 'occurrence' : 'series',
						etag: original.etag,
						status: editorCompleted ? 'COMPLETED' : 'NEEDS-ACTION'
					});
					selectedItem = original;
					patch.etag = original.etag;
				}
				if (fieldsChanged || completingOccurrence) {
					try {
						await updateItem(original, patch);
					} catch (error) {
						if (!(error instanceof RecurrenceChangeError)) throw error;
						if (
							!(await chooseRecurrenceScope(
								false,
								true,
								error.affectedOccurrences
							))
						)
							return;
						await updateItem(original, {
							...patch,
							confirmRecurrenceChange: true
						});
					}
				}
			} else {
				const created = await itemStore.create({
					calendarId: editorCalendarId,
					title: editorTitle,
					location: editorLocation || null,
					description: editorDescription || null,
					...eventDetails,
					allDay: undated ? false : editorAllDay,
					start,
					end,
					kind: editorKind,
					...(destination.capabilities?.recurrence === 'read-write'
						? { recurrenceRule: editorRecurrence }
						: {}),
					...(destination.capabilities?.timeZone === 'read-write'
						? { timeZone: editorTimeZone }
						: {}),
					...(destination.capabilities?.reminders === 'read-write'
						? { reminders: editorReminders }
						: {}),
					...(editorKind === 'event' &&
					destination.capabilities?.participants === 'read-write' &&
					participantsChanged
						? { participants: editorParticipants, notifyParticipants: true }
						: {})
				});
				taskStore.upsertLocal(created);
				rememberDraftKind(editorKind);
				if (isRecurring(created)) await refreshRecurringViews();
				if (created.task && editorCompleted)
					await updateItem(created, {
						scope: isRecurring(created) ? 'occurrence' : 'series',
						etag: created.etag,
						status: 'COMPLETED'
					});
			}
			editorOpen = false;
			selectedItem = null;
			editorAnchor = null;
		} catch (error) {
			editorError =
				error instanceof Error ? error.message : 'Could not save entry';
		}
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

	function multiDayBarLabel(item: CalendarItem): {
		start: string | null;
		end: string | null;
		range: string | null;
	} {
		if (
			item.allDay ||
			!(item.start instanceof Temporal.ZonedDateTime) ||
			!(item.end instanceof Temporal.ZonedDateTime)
		) {
			return { start: null, end: null, range: null };
		}
		return {
			start: formatClockTime(item.start, displayZone, preferences.timeFormat),
			end: formatClockTime(item.end, displayZone, preferences.timeFormat),
			range: formatTimedRange(
				item.start,
				item.end,
				displayZone,
				preferences.timeFormat
			)
		};
	}

	function timedItemLabel(item: CalendarItem): {
		title: string;
		start: string;
		range: string;
		label: string;
	} {
		if (
			!(item.start instanceof Temporal.ZonedDateTime) ||
			!(item.end instanceof Temporal.ZonedDateTime)
		) {
			throw new TypeError(`Timed item "${item.id}" has date-only values`);
		}
		const title = item.title || '(No title)';
		const range = formatTimedRange(
			item.start,
			item.end,
			displayZone,
			preferences.timeFormat
		);
		return {
			title,
			start: formatClockTime(item.start, displayZone, preferences.timeFormat),
			range,
			label: `${title}, ${range}${isRecurring(item) ? ', Repeats' : ''}`
		};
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

	function timedPreviewForDay(date: PlainDate) {
		if (!pointerPreview || pointerPreview.allDay || pointerPreviewSpan())
			return null;
		const start = Temporal.ZonedDateTime.from(
			pointerPreview.start
		).withTimeZone(displayZone);
		if (start.toPlainDate().toString() !== date.toString()) return null;
		const end = Temporal.ZonedDateTime.from(pointerPreview.end).withTimeZone(
			displayZone
		);
		const top = minutesFromLocalMidnight(start);
		const endMinute =
			Temporal.PlainDate.compare(end.toPlainDate(), date) > 0
				? 1440
				: minutesFromLocalMidnight(end);
		return { top, height: Math.max(snapMinutes, endMinute - top) };
	}

	/** The existing item behind a pointer preview, if the drag moves one. */
	function pointerPreviewItem(): CalendarItem | null {
		if (!pointerPreview?.itemId) return null;
		return (
			itemState.items.find((item) => item.id === pointerPreview?.itemId) ?? null
		);
	}

	/** Clock-time text for a timed pointer preview, formatted like a real block. */
	function pointerPreviewTimes(): {
		start: string;
		end: string;
		range: string;
	} | null {
		if (!pointerPreview || pointerPreview.allDay) return null;
		const start = Temporal.ZonedDateTime.from(pointerPreview.start);
		const end = Temporal.ZonedDateTime.from(pointerPreview.end);
		return {
			start: formatClockTime(start, displayZone, preferences.timeFormat),
			end: formatClockTime(end, displayZone, preferences.timeFormat),
			range: formatTimedRange(start, end, displayZone, preferences.timeFormat)
		};
	}

	/** Dates a pointer preview occupies in the all-day row, if any. */
	function pointerPreviewSpan(): { start: PlainDate; end: PlainDate } | null {
		if (!pointerPreview) return null;
		if (pointerPreview.allDay) {
			return {
				start: Temporal.PlainDate.from(pointerPreview.start),
				end: Temporal.PlainDate.from(pointerPreview.end)
			};
		}
		return allDaySpan(
			{
				allDay: false,
				start: Temporal.ZonedDateTime.from(pointerPreview.start),
				end: Temporal.ZonedDateTime.from(pointerPreview.end)
			},
			displayZone
		);
	}

	function allDayPreviewGeometry() {
		const span = pointerPreviewSpan();
		if (!span) return null;
		const visibleStart = visibleRange.start.toPlainDate();
		const startDayIndex = Math.max(0, span.start.since(visibleStart).days);
		const endDayIndex = Math.min(
			dayDates.length,
			span.end.since(visibleStart).days
		);
		if (startDayIndex >= endDayIndex) return null;
		return { startDayIndex, endDayIndex };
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
			minute * pxPerMin - scrollElement.clientHeight / 3
		);
		initialScrollApplied = true;
	}

	function handleKeydown(event: KeyboardEvent): void {
		if (event.defaultPrevented) return;
		if (scopeDialog) return;
		if (settingsOpen) return;
		if (searchOpen) return;
		if (addSheetOpen) return;
		if (event.key === 'Escape' && pointerState.phase !== 'idle') {
			event.preventDefault();
			dispatchPointer({ type: 'escape' });
			return;
		}
		if (event.key === 'Escape' && editorOpen) {
			closeEditor();
			return;
		}
		if (event.key === 'Escape' && narrowScreen && sidebarOpen) {
			event.preventDefault();
			sidebarOpen = false;
			void tick().then(() =>
				document
					.querySelector<HTMLButtonElement>(
						'[aria-controls="calendar-sidebar"]'
					)
					?.focus()
			);
			return;
		}
		const target = event.target;
		if (
			target instanceof HTMLElement &&
			(target.isContentEditable ||
				target.closest('input, textarea, select, [contenteditable="true"]'))
		) {
			return;
		}
		if (
			event.key === 'Delete' &&
			editorOpen &&
			selectedItem &&
			!selectedItem.readOnly
		) {
			event.preventDefault();
			void deleteSelectedItem();
			return;
		}
		const action = actionForEvent(
			event,
			shortcutBindings,
			showGrid ? 'calendar' : 'tasks'
		);
		if (!action) return;
		if (!showGrid) {
			if (action === 'create-entry' || action === 'quick-add') {
				event.preventDefault();
				focusQuickAdd();
			} else if (action === 'toggle-sidebar') {
				event.preventDefault();
				sidebarOpen = !sidebarOpen;
			}
			return;
		}
		switch (action) {
			case 'toggle-time-zones':
				if (event.repeat || editorOpen || pointerState.phase !== 'idle') return;
				event.preventDefault();
				toggleTimeAxis();
				return;
			case 'search':
				event.preventDefault();
				openSearch();
				return;
			case 'today':
				event.preventDefault();
				goToday();
				return;
			case 'previous':
				event.preventDefault();
				navigate(-1);
				return;
			case 'next':
				event.preventDefault();
				navigate(1);
				return;
			case 'view-day':
			case 'view-three-day':
			case 'view-week':
				event.preventDefault();
				if (!narrowScreen)
					wideViewMode =
						action === 'view-day'
							? 'day'
							: action === 'view-three-day'
								? 'three-day'
								: 'week';
				return;
			case 'create-entry': {
				event.preventDefault();
				const date =
					dayDates.find((candidate) => candidate.toString() === today) ??
					dayDates[0];
				openDraft(date, nextFreeSlot(date));
				return;
			}
			case 'quick-add':
				event.preventDefault();
				openAddSheet();
				return;
			case 'toggle-sidebar':
				event.preventDefault();
				sidebarOpen = !sidebarOpen;
				return;
		}
	}

	/** Focuses a task view's quick-add field, or opens the sheet when none is offered. */
	function focusQuickAdd(): void {
		const field = document.querySelector<HTMLElement>('[data-quick-add]');
		if (field) field.focus();
		else openAddSheet();
	}

	function nextFreeSlot(date: PlainDate): number {
		const candidates = visibleItems
			.filter(
				(item) =>
					!item.allDay && !inAllDayRow(item) && isTimedItemOnDate(item, date)
			)
			.map((item) => {
				const start = toDisplayZone(item.start as ZonedDateTime, displayZone);
				const end = toDisplayZone(item.end as ZonedDateTime, displayZone);
				return {
					start:
						Temporal.PlainDate.compare(start.toPlainDate(), date) < 0
							? 0
							: minutesFromLocalMidnight(start),
					end:
						Temporal.PlainDate.compare(end.toPlainDate(), date) > 0
							? 1440
							: minutesFromLocalMidnight(end)
				};
			})
			.sort((left, right) => left.start - right.start);
		let minute = snapToStep(
			date.toString() === today ? Math.max(currentMinute, 8 * 60) : 8 * 60,
			snapMinutes
		);
		for (const item of candidates) {
			if (minute + Math.max(30, snapMinutes) <= item.start) break;
			if (
				minute < item.end &&
				minute + Math.max(30, snapMinutes) > item.start
			) {
				minute = snapToStep(item.end, snapMinutes);
			}
		}
		return Math.min(1440 - Math.max(30, snapMinutes), minute);
	}

	function isTimedItemOnDate(item: CalendarItem, date: PlainDate): boolean {
		const start = toDisplayZone(item.start as ZonedDateTime, displayZone);
		const end = toDisplayZone(item.end as ZonedDateTime, displayZone);
		const dateStart = zonedStartOfDay(date).toInstant().epochNanoseconds;
		const dateEnd = zonedStartOfDay(date.add({ days: 1 })).toInstant()
			.epochNanoseconds;
		return (
			start.toInstant().epochNanoseconds < dateEnd &&
			end.toInstant().epochNanoseconds > dateStart
		);
	}

	/**
	 * Saves a patch through whichever stores hold the item, so the grid and the
	 * task views stay in step. Tasks outside the loaded grid range or without
	 * dates only live in the task store.
	 */
	async function updateItem(
		original: CalendarItem,
		patch: ItemPatch
	): Promise<CalendarItem> {
		const startedAt = calendarStateVersion;
		const isCurrent = (calendarId: string) =>
			(calendarInvalidatedAt[calendarId] ?? 0) <= startedAt;
		const tracked = original.task !== null;
		if (tracked) taskStore.upsertLocal(applyItemPatch(original, patch));
		try {
			let saved: CalendarItem;
			if (itemStore.has(original.id)) {
				saved = await itemStore.update(original.id, patch);
			} else {
				saved = await requestItemPatch(
					fetch,
					original.id,
					patch,
					original.etag
				);
				if (!isCurrent(original.calendarId) || !isCurrent(saved.calendarId))
					throw new Error(
						'Connection changed while saving. Reload the calendar.'
					);
				itemStore.upsertLocal(saved);
			}
			if (!isCurrent(original.calendarId) || !isCurrent(saved.calendarId))
				throw new Error(
					'Connection changed while saving. Reload the calendar.'
				);
			if (saved.id !== original.id) {
				itemStore.removeLocal(original.id);
				taskStore.removeLocal(original.id);
			}
			if (tracked || saved.task) taskStore.upsertLocal(saved);
			if (isRecurring(original) || isRecurring(saved))
				await refreshRecurringViews();
			return saved;
		} catch (error) {
			if (tracked && isCurrent(original.calendarId))
				taskStore.upsertLocal(original);
			if (
				isRecurring(original) &&
				detachesOccurrence(patch) &&
				!(error instanceof RecurrenceChangeError)
			)
				await refreshRecurringViews(
					'Refreshing after the failed occurrence edit failed'
				);
			if (!itemStore.has(original.id)) {
				itemState.notice =
					error instanceof Error ? error.message : 'Could not save entry';
			}
			if (error instanceof ApiResponseError && error.conflict) {
				void taskStore.load().catch(() => undefined);
			}
			throw error;
		}
	}

	async function deleteSelectedItem(): Promise<void> {
		const item = selectedItem;
		if (!item) return;
		if (scopeDialog) return;
		const scope = isRecurring(item) ? await chooseRecurrenceScope(true) : null;
		if (isRecurring(item) && !scope) return;
		const options = {
			...(scope ? { scope } : {}),
			etag: item.etag,
			seriesEtag: item.seriesEtag
		};
		const task = taskStore.find(item.id);
		const startedAt = calendarStateVersion;
		if (task) taskStore.removeLocal(item.id);
		try {
			if (itemStore.has(item.id)) await itemStore.remove(item.id, options);
			else await requestItemDelete(fetch, item.id, options);
			editorOpen = false;
			selectedItem = null;
			if (isRecurring(item)) await refreshRecurringViews();
		} catch (error) {
			if (task && (calendarInvalidatedAt[item.calendarId] ?? 0) <= startedAt)
				taskStore.upsertLocal(task);
			itemState.notice =
				error instanceof Error ? error.message : 'Could not delete item';
			if (error instanceof ApiResponseError && error.conflict) {
				void taskStore.load().catch(() => undefined);
			}
		}
	}

	async function toggleTaskCompletion(
		item: CalendarItem,
		event?: Event
	): Promise<void> {
		event?.stopPropagation();
		if (!item.task || item.readOnly) return;
		try {
			await updateItem(item, {
				scope: item.recurrence ? 'occurrence' : 'series',
				etag: item.etag,
				status: item.task.status === 'COMPLETED' ? 'NEEDS-ACTION' : 'COMPLETED'
			});
		} catch (error) {
			itemState.notice =
				error instanceof Error ? error.message : 'Could not update task';
		}
	}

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
			calendarId: writableCalendarId() || null,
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
		const placeholder: CalendarItem | null =
			request.kind === 'task'
				? {
						id: `pending:${crypto.randomUUID()}`,
						calendarId: request.calendarId,
						kind: 'task',
						title: request.title,
						allDay: request.allDay,
						start: quickEntryValue(request.start, request.allDay),
						end: quickEntryValue(request.end, request.allDay),
						readOnly: true,
						etag: null,
						recurrence: null,
						task: {
							status: 'NEEDS-ACTION',
							completedAt: null,
							timing: request.start
								? request.allDay
									? 'date'
									: 'start-due'
								: 'undated',
							start: request.allDay
								? null
								: quickEntryValue(request.start, false),
							due: quickEntryValue(
								request.allDay ? request.start : request.end,
								request.allDay
							)
						}
					}
				: null;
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

	function quickEntryValue(
		value: string | null | undefined,
		allDay: boolean
	): CalendarDateTime | null {
		if (!value) return null;
		return allDay
			? Temporal.PlainDate.from(value)
			: Temporal.ZonedDateTime.from(value);
	}

	function handleZoomWheel(event: WheelEvent): void {
		if (
			(!event.ctrlKey && !event.metaKey) ||
			!event.cancelable ||
			!scrollElement
		)
			return;
		event.preventDefault();
		const unit =
			event.deltaMode === WheelEvent.DOM_DELTA_LINE
				? 16
				: event.deltaMode === WheelEvent.DOM_DELTA_PAGE
					? scrollElement.clientHeight
					: 1;
		queueZoom({
			deltaY: event.deltaY * unit,
			pointerY:
				event.clientY -
				scrollElement.getBoundingClientRect().top -
				scrollElement.clientTop,
			ctrlKey: event.ctrlKey,
			metaKey: event.metaKey
		});
	}

	function handleZoomTouchChange(event: TouchEvent): void {
		if (event.touches.length >= 2) {
			pinchActive = true;
			swipe = null;
			cancelInteraction();
			lastEmptyClick = null;
		}
		if (!pinchActive) {
			if (event.type === 'touchstart' && event.touches.length === 1) {
				const [touch] = Array.from(event.touches);
				swipe = startSwipe(touch.identifier, touch.clientX, touch.clientY);
			} else if (event.touches.length === 0) {
				swipe = null;
			}
			return;
		}
		if (event.cancelable) event.preventDefault();
		pinchSample = null;
		if (event.touches.length === 2 && event.type !== 'touchcancel') {
			const [first, second] = Array.from(event.touches);
			const distance = Math.hypot(
				second.clientX - first.clientX,
				second.clientY - first.clientY
			);
			if (distance > 0) {
				pinchSample = {
					ids: [first.identifier, second.identifier],
					distance,
					pointerY:
						(first.clientY + second.clientY) / 2 -
						scrollElement.getBoundingClientRect().top -
						scrollElement.clientTop
				};
			}
		}
		pinchActive = event.touches.length > 0;
	}

	function handleZoomTouchMove(event: TouchEvent): void {
		if (!pinchActive) {
			handleSwipeTouchMove(event);
			return;
		}
		if (event.cancelable) event.preventDefault();
		const previous = pinchSample;
		if (!previous || !event.cancelable) return;
		const touches = Array.from(event.touches);
		const first = touches.find((touch) => touch.identifier === previous.ids[0]);
		const second = touches.find(
			(touch) => touch.identifier === previous.ids[1]
		);
		if (!first || !second) return;
		const distance = Math.hypot(
			second.clientX - first.clientX,
			second.clientY - first.clientY
		);
		if (distance === 0) return;
		const pointerY =
			(first.clientY + second.clientY) / 2 -
			scrollElement.getBoundingClientRect().top -
			scrollElement.clientTop;
		queueZoom({
			scale: distance / previous.distance,
			previousPointerY: previous.pointerY,
			pointerY
		});
		pinchSample = { ...previous, distance, pointerY };
	}

	function handleSwipeTouchMove(event: TouchEvent): void {
		if (!swipe || event.touches.length !== 1) return;
		const [touch] = Array.from(event.touches);
		if (touch.identifier !== swipe.id) return;
		// A long press that has armed an edit, or an active drag, owns the finger.
		if (pointerState.phase !== 'idle') {
			swipe = null;
			return;
		}
		const decision = trackSwipe(swipe, touch.clientX, touch.clientY);
		swipe = decision.tracker;
		if (decision.claim && event.cancelable) event.preventDefault();
		if (decision.navigate !== null) navigate(decision.navigate);
	}

	function queueZoom(input: ZoomInput): void {
		zoomQueue.push(input);
		if (zoomFrame !== null) return;
		zoomFrame = requestAnimationFrame(() => {
			zoomFrame = null;
			const inputs = zoomQueue;
			zoomQueue = [];
			const next = applyZoomBatch(
				{ pxPerMin, scrollTop: scrollElement.scrollTop },
				inputs,
				zoomLimits(scrollElement.clientHeight)
			);
			pxPerMin = next.pxPerMin;
			gridRoot.style.setProperty('--px-per-min', String(next.pxPerMin));
			scrollElement.scrollTop = next.scrollTop;
			persistZoom(next.pxPerMin);
		});
	}

	function persistZoom(value: number): void {
		try {
			localStorage.setItem('zkoyomi.pxPerMin', String(value));
		} catch (error) {
			itemState.notice =
				error instanceof Error ? error.message : 'Could not save calendar zoom';
		}
	}

	/** Raises the zoom when the grid's visible height outgrows the full day. */
	function enforceZoomFit(): void {
		if (!scrollElement || !gridRoot || scrollElement.clientHeight === 0) return;
		const next = clampZoom(pxPerMin, zoomLimits(scrollElement.clientHeight));
		if (next === pxPerMin) return;
		const topMinute = scrollElement.scrollTop / pxPerMin;
		pxPerMin = next;
		gridRoot.style.setProperty('--px-per-min', String(next));
		scrollElement.scrollTop = topMinute * next;
		persistZoom(next);
	}

	function createAtPointer(date: PlainDate, event: MouseEvent): void {
		if (suppressClick) {
			suppressClick = false;
			event.preventDefault();
			return;
		}
		// Single taps are ignored; double taps (detail 2+) and keyboard activation (detail 0) create.
		if (event.detail === 1) return;
		const target = event.currentTarget;
		if (!(target instanceof HTMLElement)) return;
		const bounds = target.getBoundingClientRect();
		const minute = snapToStep(
			(event.clientY - bounds.top + (scrollElement?.scrollTop ?? 0)) / pxPerMin,
			snapMinutes
		);
		openDraft(date, Math.max(0, Math.min(1440, minute)), false, target);
	}

	function pointerPositionAt(point: { x: number; y: number }) {
		if (!calendarPanel || !scrollElement) return null;
		const dayCells = Array.from(
			calendarPanel.querySelectorAll<HTMLElement>('.all-day-cell')
		);
		for (const cell of dayCells) {
			const bounds = cell.getBoundingClientRect();
			if (
				point.x >= bounds.left &&
				point.x < bounds.right &&
				point.y >= bounds.top &&
				point.y < bounds.bottom
			) {
				return {
					dayIndex: Number(cell.dataset.dayIndex),
					minute: 0,
					allDay: true
				};
			}
		}
		const scrollBounds = scrollElement.getBoundingClientRect();
		if (point.y < scrollBounds.top || point.y >= scrollBounds.bottom)
			return null;
		const columns = Array.from(
			calendarPanel.querySelectorAll<HTMLElement>('.day-column')
		);
		for (const column of columns) {
			const bounds = column.getBoundingClientRect();
			if (
				point.x >= bounds.left &&
				point.x < bounds.right &&
				point.y >= bounds.top &&
				point.y < bounds.bottom
			) {
				const minute = snapToStep(
					(point.y - bounds.top) / pxPerMin,
					snapMinutes
				);
				return {
					dayIndex: Number(column.dataset.dayIndex),
					minute: Math.max(0, Math.min(1440, minute)),
					allDay: false
				};
			}
		}
		return null;
	}

	function miniDateAt(point: { x: number; y: number }): PlainDate | null {
		const element = document
			.elementFromPoint(point.x, point.y)
			?.closest<HTMLElement>('[data-mini-date]');
		return element?.dataset.miniDate
			? Temporal.PlainDate.from(element.dataset.miniDate)
			: null;
	}

	function sidebarMoveValues(
		gesture: Extract<PointerState, { phase: 'active' }>,
		date: PlainDate
	) {
		if (gesture.operation !== 'move' || gesture.target.kind !== 'item')
			return null;
		const item = itemById(gesture.target.itemId);
		if (item.readOnly || !item.start || !item.end) return null;
		if (item.allDay) {
			const start = item.start as PlainDate;
			const end = item.end as PlainDate;
			return {
				itemId: item.id,
				allDay: true,
				start: date.toString(),
				end: date.add({ days: end.since(start).days }).toString(),
				dayIndex: 0,
				title: item.title,
				calendarId: item.calendarId
			};
		}
		const start = toDisplayZone(item.start as ZonedDateTime, displayZone);
		const end = toDisplayZone(item.end as ZonedDateTime, displayZone);
		const nextStart = date
			.toPlainDateTime(start.toPlainTime())
			.toZonedDateTime(displayZone);
		return {
			itemId: item.id,
			allDay: false,
			start: nextStart.toString(),
			end: nextStart.add(end.since(start, { largestUnit: 'hours' })).toString(),
			dayIndex: 0,
			title: item.title,
			calendarId: item.calendarId
		};
	}

	function pointerTargetAt(event: PointerEvent): PointerTarget | null {
		const element = document.elementFromPoint(event.clientX, event.clientY);
		if (element instanceof HTMLInputElement && element.type === 'checkbox')
			return null;
		const button = element?.closest('button');
		if (
			button &&
			!button.matches('[data-item-id], .all-day-cell, .create-space')
		) {
			return null;
		}
		const itemElement = element?.closest<HTMLElement>('[data-item-id]');
		if (!itemElement) return { kind: 'empty' };
		const itemId = itemElement.dataset.itemId;
		if (!itemId) return { kind: 'empty' };
		const item = itemState.items.find((candidate) => candidate.id === itemId);
		if (!item) return { kind: 'empty' };
		const bounds = itemElement.getBoundingClientRect();
		const edgeDistance = 7;
		if (inAllDayRow(item)) {
			if (bounds.right - event.clientX <= edgeDistance) {
				return { kind: 'edge', itemId, editable: !item.readOnly, edge: 'end' };
			}
		} else {
			if (event.clientY - bounds.top <= edgeDistance) {
				return {
					kind: 'edge',
					itemId,
					editable: !item.readOnly,
					edge: 'start'
				};
			}
			if (bounds.bottom - event.clientY <= edgeDistance) {
				return { kind: 'edge', itemId, editable: !item.readOnly, edge: 'end' };
			}
		}
		return { kind: 'item', itemId, editable: !item.readOnly };
	}

	function instantOnGrid(dayIndex: number, minute: number): ZonedDateTime {
		const date = visibleRange.start.toPlainDate().add({ days: dayIndex });
		return date
			.toPlainDateTime('00:00')
			.add({ minutes: minute })
			.toZonedDateTime(displayZone);
	}

	function gestureValues(gesture: Extract<PointerState, { phase: 'active' }>) {
		const from = pointerPositionAt(gesture.start);
		const to = pointerPositionAt(gesture.current);
		if (!from || !to) return null;

		if (gesture.operation === 'create') {
			if (to.allDay) {
				const firstDay = from.allDay
					? Math.min(from.dayIndex, to.dayIndex)
					: to.dayIndex;
				const lastDayExclusive = from.allDay
					? Math.max(from.dayIndex, to.dayIndex) + 1
					: to.dayIndex + 1;
				const startDate = visibleRange.start
					.toPlainDate()
					.add({ days: firstDay });
				return {
					itemId: null,
					allDay: true,
					start: startDate.toString(),
					end: startDate.add({ days: lastDayExclusive - firstDay }).toString(),
					dayIndex: firstDay,
					title: '',
					calendarId: writableCalendarId()
				};
			}
			if (from.allDay) {
				const start = instantOnGrid(to.dayIndex, to.minute);
				return {
					itemId: null,
					allDay: false,
					start: start.toString(),
					end: start.add({ minutes: Math.max(30, snapMinutes) }).toString(),
					dayIndex: to.dayIndex,
					title: '',
					calendarId: writableCalendarId()
				};
			}
			const startMinute = Math.min(from.minute, to.minute);
			const endMinute = Math.max(from.minute, to.minute);
			const start = instantOnGrid(to.dayIndex, startMinute);
			const end = instantOnGrid(
				to.dayIndex,
				endMinute <= startMinute ? startMinute + snapMinutes : endMinute
			);
			return {
				itemId: null,
				allDay: false,
				start: start.toString(),
				end: end.toString(),
				dayIndex: to.dayIndex,
				title: '',
				calendarId: writableCalendarId()
			};
		}

		if (gesture.target.kind === 'empty') return null;
		const original = itemById(gesture.target.itemId);
		const originalInAllDayRow = inAllDayRow(original);
		if (gesture.operation === 'resize') {
			if (original.allDay) {
				const originalStart = original.start as PlainDate;
				const end = visibleRange.start
					.toPlainDate()
					.add({ days: to.dayIndex + 1 });
				return {
					itemId: original.id,
					allDay: true,
					start: originalStart.toString(),
					end:
						Temporal.PlainDate.compare(end, originalStart) <= 0
							? originalStart.add({ days: 1 }).toString()
							: end.toString(),
					dayIndex: to.dayIndex,
					title: original.title,
					calendarId: original.calendarId
				};
			}
			const start = toDisplayZone(original.start as ZonedDateTime, displayZone);
			const end = toDisplayZone(original.end as ZonedDateTime, displayZone);
			if (originalInAllDayRow) {
				// Multi-day bars resize by whole days, keeping the end clock time.
				const earliestEnd = start.toPlainDate().add({ days: 1 });
				const targetDate = visibleRange.start
					.toPlainDate()
					.add({ days: to.dayIndex });
				const endDate =
					Temporal.PlainDate.compare(targetDate, earliestEnd) < 0
						? earliestEnd
						: targetDate;
				return {
					itemId: original.id,
					allDay: false,
					start: start.toString(),
					end: endDate
						.toPlainDateTime(end.toPlainTime())
						.toZonedDateTime(displayZone)
						.toString(),
					dayIndex: to.dayIndex,
					title: original.title,
					calendarId: original.calendarId
				};
			}
			const target = instantOnGrid(to.dayIndex, to.minute);
			const minimumEnd = start.add({ minutes: snapMinutes });
			const nextStart =
				gesture.target.kind === 'edge' && gesture.target.edge === 'start'
					? target.toInstant().epochNanoseconds <
						end.toInstant().epochNanoseconds -
							BigInt(snapMinutes) * 60_000_000_000n
						? target
						: end.subtract({ minutes: snapMinutes })
					: start;
			const nextEnd =
				gesture.target.kind === 'edge' && gesture.target.edge === 'end'
					? target.toInstant().epochNanoseconds >
						start.toInstant().epochNanoseconds +
							BigInt(snapMinutes) * 60_000_000_000n
						? target
						: minimumEnd
					: end;
			return {
				itemId: original.id,
				allDay: false,
				start: nextStart.toString(),
				end: nextEnd.toString(),
				dayIndex: to.dayIndex,
				title: original.title,
				calendarId: original.calendarId
			};
		}

		if (to.allDay) {
			const start = visibleRange.start.toPlainDate().add({ days: to.dayIndex });
			if (originalInAllDayRow && !original.allDay) {
				// Multi-day bars move by whole days, keeping their clock times.
				const originalStart = toDisplayZone(
					original.start as ZonedDateTime,
					displayZone
				);
				const originalEnd = toDisplayZone(
					original.end as ZonedDateTime,
					displayZone
				);
				const deltaDays = originalStart.toPlainDate().until(start, {
					largestUnit: 'day'
				}).days;
				return {
					itemId: original.id,
					allDay: false,
					start: originalStart.add({ days: deltaDays }).toString(),
					end: originalEnd.add({ days: deltaDays }).toString(),
					dayIndex: to.dayIndex,
					title: original.title,
					calendarId: original.calendarId
				};
			}
			const daySpan = original.allDay
				? (original.end as PlainDate).since(original.start as PlainDate).days
				: 1;
			return {
				itemId: original.id,
				allDay: true,
				start: start.toString(),
				end: start.add({ days: Math.max(1, daySpan) }).toString(),
				dayIndex: to.dayIndex,
				title: original.title,
				calendarId: original.calendarId
			};
		}
		if (originalInAllDayRow) {
			const start = instantOnGrid(to.dayIndex, to.minute);
			return {
				itemId: original.id,
				allDay: false,
				start: start.toString(),
				end: start.add({ minutes: Math.max(30, snapMinutes) }).toString(),
				dayIndex: to.dayIndex,
				title: original.title,
				calendarId: original.calendarId
			};
		}
		const originalStart = toDisplayZone(
			original.start as ZonedDateTime,
			displayZone
		);
		const originalEnd = toDisplayZone(
			original.end as ZonedDateTime,
			displayZone
		);
		const deltaMinutes =
			(to.dayIndex - from.dayIndex) * 1440 + to.minute - from.minute;
		const candidateStart = originalStart
			.toPlainDateTime()
			.add({ minutes: deltaMinutes });
		const nextStart = candidateStart
			.toPlainDate()
			.toPlainDateTime('00:00')
			.add({
				minutes: snapToStep(
					candidateStart.hour * 60 + candidateStart.minute,
					snapMinutes
				)
			})
			.toZonedDateTime(displayZone);
		const durationMinutes =
			Number(
				originalEnd.toInstant().epochNanoseconds -
					originalStart.toInstant().epochNanoseconds
			) / 60_000_000_000;
		return {
			itemId: original.id,
			allDay: false,
			start: nextStart.toString(),
			end: nextStart.add({ minutes: durationMinutes }).toString(),
			dayIndex: to.dayIndex,
			title: original.title,
			calendarId: original.calendarId
		};
	}

	function handlePointerEffects(effects: PointerEffect[]): void {
		for (const effect of effects) {
			if (effect.type === 'click') {
				if (effect.gesture.target.kind !== 'empty') {
					const { x, y } = effect.gesture.start;
					openItem(itemById(effect.gesture.target.itemId));
					editorAnchor =
						document
							.elementFromPoint(x, y)
							?.closest<HTMLElement>('[data-item-id]') ?? null;
				} else {
					const { x, y } = effect.gesture.start;
					const now = performance.now();
					const previous = lastEmptyClick;
					if (
						!previous ||
						now - previous.time > DOUBLE_CLICK_MS ||
						Math.hypot(x - previous.x, y - previous.y) >
							DOUBLE_CLICK_DISTANCE_PX
					) {
						lastEmptyClick = { time: now, x, y };
						continue;
					}
					lastEmptyClick = null;
					const position = pointerPositionAt(effect.gesture.start);
					if (position) {
						const anchorSelector = position.allDay
							? `.all-day-cell[data-day-index="${position.dayIndex}"]`
							: `.day-column[data-day-index="${position.dayIndex}"]`;
						openDraft(
							visibleRange.start.toPlainDate().add({ days: position.dayIndex }),
							position.minute,
							position.allDay,
							calendarPanel.querySelector<HTMLElement>(anchorSelector)
						);
					}
				}
			} else if (effect.type === 'start' || effect.type === 'preview') {
				const miniDate = miniDateAt(effect.gesture.current);
				const miniValues = miniDate
					? sidebarMoveValues(effect.gesture, miniDate)
					: null;
				miniDropDate = miniValues ? miniDate!.toString() : null;
				const values = miniValues ? null : gestureValues(effect.gesture);
				pointerPreview = values;
			} else if (effect.type === 'commit') {
				stopEdgeAutoScroll();
				suppressClick = true;
				window.setTimeout(() => (suppressClick = false), 0);
				const miniDate = miniDateAt(effect.gesture.current);
				const values =
					(miniDate && sidebarMoveValues(effect.gesture, miniDate)) ??
					gestureValues(effect.gesture);
				miniDropDate = null;
				pointerPreview = null;
				if (!values) {
					itemState.notice = 'Could not determine the drop position';
					continue;
				}
				if (values.itemId) {
					const item = itemById(values.itemId);
					void (async () => {
						const scope = isRecurring(item)
							? await chooseRecurrenceScope(false)
							: 'series';
						if (!scope || scope === 'future') return;
						await updateItem(item, {
							scope,
							etag: item.etag,
							seriesEtag: item.seriesEtag,
							allDay: values.allDay,
							start: values.start,
							end: values.end
						});
					})().catch((error: unknown) => {
						itemState.notice =
							error instanceof Error
								? error.message
								: 'Could not save calendar item';
					});
				} else {
					void createPointerDraft(values);
				}
			} else if (effect.type === 'cancel') {
				stopEdgeAutoScroll();
				pointerPreview = null;
				miniDropDate = null;
			}
		}
	}

	function stopEdgeAutoScroll(): void {
		if (autoScrollFrame !== null) cancelAnimationFrame(autoScrollFrame);
		autoScrollFrame = null;
		pointerClientY = null;
	}

	function scheduleEdgeAutoScroll(): void {
		if (
			autoScrollFrame !== null ||
			pointerState.phase !== 'active' ||
			pointerClientY === null ||
			!scrollElement
		) {
			return;
		}
		autoScrollFrame = requestAnimationFrame(() => {
			autoScrollFrame = null;
			if (pointerState.phase !== 'active' || pointerClientY === null) return;
			const bounds = scrollElement.getBoundingClientRect();
			if (
				pointerState.current.x < bounds.left ||
				pointerState.current.x >= bounds.right
			)
				return;
			const edgeSize = 48;
			let delta = 0;
			if (pointerClientY < bounds.top + edgeSize) {
				delta = -Math.min(
					20,
					Math.ceil((bounds.top + edgeSize - pointerClientY) / 3)
				);
			} else if (pointerClientY > bounds.bottom - edgeSize) {
				delta = Math.min(
					20,
					Math.ceil((pointerClientY - (bounds.bottom - edgeSize)) / 3)
				);
			}
			if (delta === 0) return;
			const previousScrollTop = scrollElement.scrollTop;
			scrollElement.scrollTop += delta;
			if (scrollElement.scrollTop === previousScrollTop) return;
			dispatchPointer({
				type: 'move',
				pointerId: pointerState.pointerId,
				point: { x: pointerState.current.x, y: pointerState.current.y }
			});
			scheduleEdgeAutoScroll();
		});
	}

	function dispatchPointer(input: PointerInput): void {
		const transition = transitionPointer(pointerState, input);
		pointerState = transition.state;
		handlePointerEffects(transition.effects);
	}

	function createPointerDraft(
		values: NonNullable<typeof pointerPreview>
	): void {
		selectedItem = null;
		editorAnchor = null;
		editorTitle = values.title;
		editorLocation = '';
		editorDescription = '';
		editorAvailability = 'busy';
		editorVisibility = 'default';
		editorTimeZone = displayZone;
		editorRecurrence = null;
		editorReminders = [];
		editorParticipants = [];
		editorCalendarId = values.calendarId;
		editorKind = 'event';
		editorCompleted = false;
		editorAllDay = values.allDay;
		editorPendingDuration = null;
		applyRememberedDraftKind();
		applyDraftReminderDefault();
		editorStart = values.allDay
			? values.start
			: Temporal.ZonedDateTime.from(values.start)
					.withTimeZone(displayZone)
					.toPlainDateTime()
					.toString()
					.slice(0, 16);
		editorEnd = values.allDay
			? values.end
			: Temporal.ZonedDateTime.from(values.end)
					.withTimeZone(displayZone)
					.toPlainDateTime()
					.toString()
					.slice(0, 16);
		editorError = null;
		editorOpen = true;
		updateEditorPreview();
	}

	function handlePointerDown(event: PointerEvent): void {
		if (pinchActive) return;
		if (event.pointerType === 'touch' && touchOrigin) {
			cancelInteraction();
			return;
		}
		if (
			event.target instanceof Element &&
			event.target.closest('.time-axis-header')
		)
			return;
		if (settingsOpen) return;
		if (event.button !== 0 || pointerState.phase !== 'idle') return;
		const target = pointerTargetAt(event);
		if (!target) return;
		if (event.pointerType === 'touch') {
			touchOrigin = {
				pointerId: event.pointerId,
				x: event.clientX,
				y: event.clientY,
				target
			};
			touchLongPress = window.setTimeout(() => {
				const origin = touchOrigin;
				if (!origin || !calendarPanel) return;
				calendarPanel.setPointerCapture(origin.pointerId);
				dispatchPointer({
					type: 'down',
					pointerId: origin.pointerId,
					point: { x: origin.x, y: origin.y },
					target
				});
				touchOrigin = null;
				touchLongPress = null;
			}, 300);
			return;
		}
		event.preventDefault();
		calendarPanel.setPointerCapture(event.pointerId);
		pointerClientY = event.clientY;
		dispatchPointer({
			type: 'down',
			target,
			pointerId: event.pointerId,
			point: { x: event.clientX, y: event.clientY },
			ctrlKey: event.ctrlKey,
			metaKey: event.metaKey
		});
	}

	function handlePointerMove(event: PointerEvent): void {
		if (touchOrigin && event.pointerId === touchOrigin.pointerId) {
			const distance = Math.hypot(
				event.clientX - touchOrigin.x,
				event.clientY - touchOrigin.y
			);
			if (distance > 4 && touchLongPress !== null) {
				window.clearTimeout(touchLongPress);
				touchLongPress = null;
				touchOrigin = null;
				return;
			}
		}
		if (pointerState.phase === 'idle') return;
		dispatchPointer({
			type: 'move',
			pointerId: event.pointerId,
			point: { x: event.clientX, y: event.clientY },
			ctrlKey: event.ctrlKey,
			metaKey: event.metaKey
		});
		pointerClientY = event.clientY;
		scheduleEdgeAutoScroll();
	}

	function handlePointerUp(event: PointerEvent): void {
		if (touchLongPress !== null) {
			window.clearTimeout(touchLongPress);
			touchLongPress = null;
		}
		if (touchOrigin) {
			touchOrigin = null;
			return;
		}
		stopEdgeAutoScroll();
		if (pointerState.phase === 'idle') return;
		dispatchPointer({
			type: 'up',
			pointerId: event.pointerId,
			point: { x: event.clientX, y: event.clientY },
			ctrlKey: event.ctrlKey,
			metaKey: event.metaKey
		});
		if (calendarPanel.hasPointerCapture(event.pointerId)) {
			calendarPanel.releasePointerCapture(event.pointerId);
		}
	}

	function handlePointerCancel(event: PointerEvent): void {
		if (touchLongPress !== null) window.clearTimeout(touchLongPress);
		touchLongPress = null;
		touchOrigin = null;
		stopEdgeAutoScroll();
		if (pointerState.phase === 'idle') return;
		dispatchPointer({
			type: 'cancel',
			pointerId: event.pointerId,
			point: { x: event.clientX, y: event.clientY }
		});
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
		try {
			preferences = readPreferences(localStorage);
			taskTimeFormat.set(preferences.timeFormat);
			wideViewMode = preferences.defaultView ?? 'week';
		} catch (error) {
			preferenceError =
				error instanceof Error
					? error.message
					: 'Could not restore General preferences';
		}
		try {
			timeAxisPreferences = readTimeAxisPreferences(localStorage);
		} catch (error) {
			preferenceError =
				error instanceof Error
					? error.message
					: 'Could not restore time-axis preferences';
			timeAxisPreferences = { ...defaultTimeAxisPreferences };
		}
		try {
			shortcutPreferences = readShortcutPreferences(localStorage);
		} catch (error) {
			preferenceError =
				error instanceof Error
					? error.message
					: 'Could not restore keyboard shortcuts';
			shortcutPreferences = { ...defaultShortcutPreferences };
		}
		now = Temporal.Now.zonedDateTimeISO(displayZone);
		focusDate = now.toPlainDate();
		mounted = true;
		gridScroller = scrollElement;
		const supportsHomeScreenBadge =
			window.matchMedia('(display-mode: standalone)').matches &&
			typeof navigator.setAppBadge === 'function' &&
			typeof Notification !== 'undefined';
		if (supportsHomeScreenBadge) badgePermission = Notification.permission;
		void notificationStatus()
			.then((status) => {
				reminderNotifications = status;
				syncReminderRegistration();
			})
			.catch(() => undefined);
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
		try {
			const storedZoom = Number(localStorage.getItem('zkoyomi.pxPerMin'));
			if (
				Number.isFinite(storedZoom) &&
				storedZoom > 0 &&
				storedZoom <= MAX_PX_PER_MIN
			) {
				pxPerMin = storedZoom;
			}
		} catch (error) {
			itemState.notice =
				error instanceof Error
					? error.message
					: 'Could not restore calendar zoom';
		}
		const zoomFitObserver = new ResizeObserver(enforceZoomFit);
		zoomFitObserver.observe(scrollElement);
		// Non-passive touch listeners let iOS resize rows instead of zooming the page.
		const touchChanges = ['touchstart', 'touchend', 'touchcancel'] as const;
		for (const type of touchChanges)
			scrollElement.addEventListener(type, handleZoomTouchChange, {
				passive: false
			});
		scrollElement.addEventListener('touchmove', handleZoomTouchMove, {
			passive: false
		});
		// Older WebKit ignores touch-action for page pinch; its proprietary gesture events still cancel it.
		const cancelPageGesture = (event: Event) => event.preventDefault();
		const gestureTypes = ['gesturestart', 'gesturechange'] as const;
		for (const type of gestureTypes)
			document.addEventListener(type, cancelPageGesture, { passive: false });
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
				if (supportsHomeScreenBadge) badgePermission = Notification.permission;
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
			zoomFitObserver.disconnect();
			for (const type of touchChanges)
				scrollElement.removeEventListener(type, handleZoomTouchChange);
			scrollElement.removeEventListener('touchmove', handleZoomTouchMove);
			for (const type of gestureTypes)
				document.removeEventListener(type, cancelPageGesture);
			if (zoomFrame !== null) cancelAnimationFrame(zoomFrame);
			stopEdgeAutoScroll();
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
			if (!scrollElement) return;
			if (hidden) {
				savedGridScroll = scrollElement.scrollTop;
			} else if (savedGridScroll !== null) {
				const restored = savedGridScroll;
				savedGridScroll = null;
				void tick().then(() => {
					scrollElement.scrollTop = restored;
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
			dropDate={miniDropDate}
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
			onpointerdown={handlePointerDown}
			onpointermove={handlePointerMove}
			onpointerup={handlePointerUp}
			onpointercancel={handlePointerCancel}
			onlostpointercapture={handlePointerCancel}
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
			<div class="day-heading-grid" style:--day-count={dayDates.length}>
				<div class="axis-heading">
					<TimeAxisHeader
						timeZones={secondaryAxisZones}
						{displayZone}
						collapsed={timeAxisPreferences.collapsed}
						referenceTime={axisReferenceTime}
						onTimeZonesChange={(timeZones) =>
							changeTimeAxisPreferences({ ...timeAxisPreferences, timeZones })}
						onToggleCollapsed={toggleTimeAxis}
					/>
				</div>
				{#each dayDates as date (date.toString())}
					<div class:today={date.toString() === today} class="day-heading">
						<span>{formatDayLabel(date)}</span>
						<strong>{formatDayNumber(date)}</strong>
					</div>
				{/each}
			</div>

			<div
				class="all-day-grid"
				style:--day-count={dayDates.length}
				style:--row-count={Math.max(1, allDayLayout.visibleRowCount)}
			>
				<div class="all-day-gutter"></div>
				{#each dayDates as date, dayIndex (date.toString())}
					<button
						class="all-day-cell"
						data-day-index={dayIndex}
						style={`grid-column:${dayIndex + 2}; grid-row:1 / span ${Math.max(1, allDayLayout.visibleRowCount)}`}
						aria-label={`Create all-day entry on ${date.toString()}`}
						onclick={(event) => {
							if (event.detail !== 1)
								openDraft(date, undefined, true, event.currentTarget);
						}}
					></button>
				{/each}
				{#each visibleAllDayBars as bar (`${bar.itemId}:${bar.startDayIndex}`)}
					{@const item = itemById(bar.itemId)}
					{@const times = multiDayBarLabel(item)}
					{@const barTitle = `${item.title || '(No title)'}${times.range ? `, ${times.range}` : ''}${isRecurring(item) ? ', Repeats' : ''}`}
					<button
						class="item-chip all-day-bar"
						data-item-id={bar.itemId}
						class:resizable={!item.readOnly}
						class:completed={item.task?.status === 'COMPLETED'}
						class:editing={editorOpen && selectedItem?.id === item.id}
						class:dragging={pointerPreview?.itemId === item.id}
						style={`--calendar-color:${calendarColor(item.calendarId)}; grid-column:${bar.startDayIndex + 2} / ${bar.endDayIndex + 2}; grid-row:${bar.row + 1};`}
						onclick={(event) => openItem(item, event)}
						title={barTitle}
						aria-label={[
							bar.continuesLeft && 'Continues before visible range',
							barTitle,
							bar.continuesRight && 'Continues after visible range'
						]
							.filter(Boolean)
							.join(' ')}
					>
						{#if bar.continuesLeft}<span
								aria-label="Continues before visible range"
							>
								‹
							</span>{/if}
						{@render taskCheck(item)}
						{#if times.start && !bar.continuesLeft}<span
								class="bar-time bar-time-start"
							>
								{times.start}
							</span>{/if}
						<span class="chip-title">{item.title || '(No title)'}</span>
						{#if times.end && !bar.continuesRight}<span
								class="bar-time bar-time-end"
							>
								{times.end}
							</span>{/if}
						{#if isRecurring(item)}<span
								class="repeat-indicator"
								aria-label="Repeats"
								title="Repeats"
							>
								<RepeatIcon />
							</span>{/if}
						{#if bar.continuesRight}<span
								aria-label="Continues after visible range"
							>
								›
							</span>{/if}
					</button>
				{/each}
				{#if previewBar && pointerPreview}
					{@const ghostItem = pointerPreviewItem()}
					{@const ghostTimes = pointerPreviewTimes()}
					<div
						class="item-chip all-day-bar all-day-ghost"
						class:completed={ghostItem?.task?.status === 'COMPLETED'}
						style={`--calendar-color:${calendarColor(pointerPreview.calendarId)}; grid-column:${previewBar.startDayIndex + 2} / ${previewBar.endDayIndex + 2}; grid-row:1`}
					>
						{@render ghostCheck(ghostItem)}
						{#if ghostTimes}<span class="bar-time bar-time-start">
								{ghostTimes.start}
							</span>{/if}
						<span class="chip-title">
							{pointerPreview.title || 'New entry'}
						</span>
						{#if ghostTimes}<span class="bar-time bar-time-end">
								{ghostTimes.end}
							</span>{/if}
						{#if ghostItem && isRecurring(ghostItem)}<span
								class="repeat-indicator"
								aria-hidden="true"
							>
								<RepeatIcon />
							</span>{/if}
					</div>
				{/if}
				{#if editorPreviewBar}
					<div
						class="all-day-ghost draft-ghost"
						data-draft-preview
						style={`--calendar-color:${calendarColor(editorPreview?.calendarId ?? editorCalendarId)}; grid-column:${editorPreviewBar.startDayIndex + 2} / ${editorPreviewBar.endDayIndex + 2}; grid-row:1`}
					>
						<span class="chip-title">{editorPreview?.title || 'Draft'}</span>
						{#if isRecurring( { recurrence: null, recurrenceRule: editorRecurrence } )}<span
								class="repeat-indicator"
								aria-label="Repeats"
							>
								<RepeatIcon />
							</span>{/if}
					</div>
				{/if}
				{#each allDayLayout.overflowCounts as count, dayIndex (dayIndex)}
					{#if count > 0}
						<button
							class="overflow-button"
							style={`grid-column:${dayIndex + 2}; grid-row:${Math.max(1, allDayLayout.visibleRowCount)}`}
							onclick={() =>
								(overflowDay = overflowDay === dayIndex ? null : dayIndex)}
						>
							+{count} more
						</button>
					{/if}
				{/each}
				{#if overflowDay !== null}
					<div
						class="overflow-popover"
						style={`grid-column:${overflowDay + 2}; grid-row:${Math.max(1, allDayLayout.visibleRowCount) + 1}`}
					>
						<button
							class="overflow-close"
							aria-label="Close overflow items"
							onclick={() => (overflowDay = null)}
						>
							×
						</button>
						{#each hiddenAllDayItemsForDay(overflowDay) as item (item.id)}
							<button
								class="item-chip"
								data-item-id={item.id}
								class:completed={item.task?.status === 'COMPLETED'}
								style:--calendar-color={calendarColor(item.calendarId)}
								aria-label={`${item.title || '(No title)'}${isRecurring(item) ? ', Repeats' : ''}`}
								onclick={(event) => openItem(item, event)}
							>
								{@render taskCheck(item)}
								<span class="chip-title">{item.title || '(No title)'}</span>
								{#if isRecurring(item)}<span
										class="repeat-indicator"
										aria-hidden="true"
										title="Repeats"
									>
										<RepeatIcon />
									</span>{/if}
							</button>
						{/each}
					</div>
				{/if}
			</div>

			<div
				class="time-scroll"
				bind:this={scrollElement}
				onwheel={handleZoomWheel}
			>
				<div
					class="time-grid"
					bind:this={gridRoot}
					style:--day-count={dayDates.length}
					style:--px-per-min={pxPerMin}
				>
					<div class="time-axis">
						{#each axisZoneIds as timeZone (timeZone)}
							<div class="hour-column">
								{#each Array.from({ length: 23 }, (_, index) => index + 1) as hour (hour)}
									{#if pxPerMin >= 0.75 || hour % 2 === 0}
										{@const projectedTime = focusDate
											.toZonedDateTime({
												timeZone: displayZone,
												plainTime: `${hour.toString().padStart(2, '0')}:00`
											})
											.withTimeZone(timeZone)}
										<div
											class="hour-label"
											data-time-zone={timeZone}
											data-hour={hour}
											style:--hour={hour}
										>
											{formatClockTime(
												projectedTime,
												timeZone,
												preferences.timeFormat,
												'axis'
											)}
										</div>
									{/if}
								{/each}
							</div>
						{/each}
					</div>
					{#each dayDates as date, dayIndex (date.toString())}
						{@const timePreview = timedPreviewForDay(date)}
						{@const editorTimePreview = draftTimedGeometry(date)}
						<div
							class:today={date.toString() === today}
							class="day-column"
							data-day-index={dayIndex}
						>
							<button
								class="create-space"
								data-day-index={dayIndex}
								aria-label={`Create entry on ${date.toString()}`}
								onclick={(event) => createAtPointer(date, event)}
							></button>
							<div class="timed-content-area">
								{#each timedBlocksForDay(dayIndex) as block (`${block.item.id}:${block.startMinute}`)}
									{@const label = timedItemLabel(block.item)}
									<button
										class="timed-item"
										data-item-id={block.item.id}
										class:resizable={!block.item.readOnly}
										class:completed={block.item.task?.status === 'COMPLETED'}
										class:editing={editorOpen &&
											selectedItem?.id === block.item.id}
										class:dragging={pointerPreview?.itemId === block.item.id}
										style={`--calendar-color:${calendarColor(block.item.calendarId)}; --top-min:${block.top}; --height-min:${block.height}; --left-frac:${block.leftFraction}; --width-frac:${block.widthFraction};`}
										title={label.label}
										aria-label={label.label}
										onclick={(event) => openItem(block.item, event)}
									>
										{@render taskCheck(block.item)}
										<span class="timed-item-content">
											<span class="timed-title">
												{label.title}<span class="start-suffix">
													, {label.start}
												</span>
											</span>
											<span class="time-range">{label.range}</span>
										</span>
										{#if isRecurring(block.item)}<span
												class="repeat-indicator"
												aria-hidden="true"
												title="Repeats"
											>
												<RepeatIcon />
											</span>{/if}
									</button>
								{/each}
								{#if timePreview && pointerPreview}
									{@const ghostItem = pointerPreviewItem()}
									{@const ghostTimes = pointerPreviewTimes()}
									<div
										class="timed-item timed-ghost"
										class:completed={ghostItem?.task?.status === 'COMPLETED'}
										style={`--calendar-color:${calendarColor(pointerPreview.calendarId)}; --top-min:${timePreview.top}; --height-min:${timePreview.height}; --left-frac:0; --width-frac:1;`}
									>
										{@render ghostCheck(ghostItem)}
										<span class="timed-item-content">
											<span class="timed-title">
												{pointerPreview.title ||
													'New entry'}{#if ghostTimes}<span
														class="start-suffix"
													>
														, {ghostTimes.start}
													</span>{/if}
											</span>
											{#if ghostTimes}<span class="time-range">
													{ghostTimes.range}
												</span>{/if}
										</span>
										{#if ghostItem && isRecurring(ghostItem)}<span
												class="repeat-indicator"
												aria-hidden="true"
											>
												<RepeatIcon />
											</span>{/if}
									</div>
								{/if}
								{#if editorTimePreview}
									<div
										class="timed-ghost draft-ghost"
										data-draft-preview
										style={`--calendar-color:${calendarColor(editorPreview?.calendarId ?? editorCalendarId)}; --top-min:${editorTimePreview.top}; --height-min:${editorTimePreview.height};`}
									>
										<span class="chip-title">
											{editorPreview?.title || 'Draft'}
										</span>
										{#if isRecurring( { recurrence: null, recurrenceRule: editorRecurrence } )}<span
												class="repeat-indicator"
												aria-label="Repeats"
											>
												<RepeatIcon />
											</span>{/if}
									</div>
								{/if}
							</div>
							{#if dayDates.some((day) => day.toString() === today)}
								<div
									class="current-time"
									class:today={date.toString() === today}
									style={`--current-minute:${currentMinute}`}
								></div>
							{/if}
						</div>
					{/each}
				</div>
			</div>
		</section>
	</div>

	{#if scopeDialog}
		<RecurrenceDialog {...scopeDialog} onChoose={finishRecurrenceScope} />
	{/if}

	{#if narrowScreen && mounted}
		<MobileDock
			mode={tasksMode ? 'tasks' : 'calendar'}
			{lastTaskView}
			overdueCount={overdueTaskCount ?? 0}
			scroller={tasksMode ? workspaceElement : gridScroller}
			suppressed={sidebarOpen || addSheetOpen || editorOpen || settingsOpen}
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
		open={editorOpen}
		{selectedItem}
		anchor={editorAnchor}
		calendars={editorCalendars}
		{editorTitle}
		{editorLocation}
		{editorDescription}
		{editorAvailability}
		{editorVisibility}
		{editorTimeZone}
		{editorRecurrence}
		{editorReminders}
		{editorParticipants}
		{editorKind}
		{editorCalendarId}
		{editorAllDay}
		{editorStart}
		{editorEnd}
		{editorCompleted}
		editorError={editorError ?? editorDateError}
		allDayReminderTime={preferences.allDayReminderTime ?? '08:00'}
		timeFormat={preferences.timeFormat}
		showSource={preferences.showEntrySource ?? false}
		onClose={closeEditor}
		onSave={saveEntry}
		onDelete={deleteSelectedItem}
		onTitleChange={changeEditorTitle}
		onLocationChange={(value) => (editorLocation = value)}
		onDescriptionChange={(value) => (editorDescription = value)}
		onAvailabilityChange={(value) => (editorAvailability = value)}
		onVisibilityChange={(value) => (editorVisibility = value)}
		onTimeZoneChange={changeEditorTimeZone}
		onRecurrenceChange={(value) => (editorRecurrence = value)}
		onRemindersChange={(value) => (editorReminders = value)}
		onParticipantsChange={(value) => (editorParticipants = value)}
		onKindChange={changeEditorKind}
		onCalendarChange={changeEditorCalendar}
		onAllDayChange={changeEditorAllDay}
		onStartChange={changeEditorStart}
		onEndChange={changeEditorEnd}
		onCompletedChange={(value) => (editorCompleted = value)}
		onRespond={respondToInvitation}
	/>
	{#if settingsOpen}
		<SettingsPanel
			{preferences}
			{preferenceError}
			{badgePermission}
			{badgePermissionPending}
			{badgePermissionError}
			onEnableBadge={enableHomeScreenBadge}
			{reminderNotifications}
			{reminderNotificationsPending}
			{reminderNotificationsError}
			{reminderNotificationsNotice}
			{reminderCalendarSyncFailed}
			onToggleReminderNotifications={toggleReminderNotifications}
			onSendTestNotification={sendTestNotification}
			onReminderCalendarsChange={changeReminderCalendars}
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
	.repeat-indicator {
		position: absolute;
		top: 3px;
		right: 3px;
	}

	.item-chip:has(> .repeat-indicator),
	.timed-item:has(> .repeat-indicator),
	.draft-ghost:has(> .repeat-indicator) {
		padding-right: 21px;
	}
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

	.day-heading-grid,
	.all-day-grid,
	.time-grid {
		display: grid;
		grid-template-columns: var(--axis-width) repeat(
				var(--day-count),
				minmax(0, 1fr)
			);
	}

	.day-heading-grid {
		position: sticky;
		z-index: 4;
		top: 0;
		height: 36px;
		border-bottom: 1px solid var(--border);
		background: var(--surface);
	}

	.axis-heading,
	.day-heading {
		border-right: 1px solid var(--border);
	}

	.axis-heading {
		position: relative;
		z-index: 5;
		overflow: visible;
	}

	.day-heading {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		font-size: 12px;
		color: var(--text-muted);
	}

	.day-heading strong {
		display: grid;
		width: 28px;
		height: 28px;
		place-items: center;
		border-radius: 50%;
		color: var(--text);
		font-size: 13px;
	}

	.day-heading.today strong {
		background: var(--accent);
		color: var(--accent-foreground);
	}

	.all-day-grid {
		position: relative;
		grid-template-rows: repeat(var(--row-count), minmax(28px, auto));
		border-bottom: 1px solid var(--border-strong);
		background: var(--surface);
	}

	.all-day-gutter {
		grid-column: 1;
		grid-row: 1 / span var(--row-count);
		border-right: 1px solid var(--border);
	}

	.all-day-cell {
		border: 0;
		border-right: 1px solid var(--border);
		padding: 0;
		background: transparent;
		cursor: pointer;
	}

	.item-chip {
		position: relative;
		z-index: 2;
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 6px;
		overflow: hidden;
		border: 0;
		border-left: 3px solid var(--calendar-color);
		border-radius: 3px;
		margin: 0 0 2px 2px;
		padding: 3px 5px;
		background: color-mix(in srgb, var(--calendar-color) 20%, var(--surface));
		font-size: 11px;
		font-weight: 400;
		text-align: left;
		white-space: nowrap;
		cursor: pointer;
	}

	.chip-title {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.bar-time {
		flex: 0 0 auto;
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}

	.bar-time-end {
		margin-left: auto;
	}

	.all-day-bar {
		align-self: center;
		min-height: 26px;
	}

	/* Cursor affordances matching the 7px resize hit zones in pointerTargetAt. */
	.all-day-bar.resizable::after,
	.timed-item.resizable::before,
	.timed-item.resizable::after {
		position: absolute;
		content: '';
	}

	.all-day-bar.resizable::after {
		top: 0;
		right: 0;
		bottom: 0;
		width: 7px;
		cursor: ew-resize;
	}

	.timed-item.resizable::before,
	.timed-item.resizable::after {
		right: 0;
		left: 0;
		height: 7px;
		cursor: ns-resize;
	}

	.timed-item.resizable::before {
		top: 0;
	}

	.timed-item .task-check {
		position: relative;
		z-index: 1;
	}

	.timed-item.resizable::after {
		bottom: 0;
	}

	.all-day-ghost,
	.timed-ghost,
	.item-chip.all-day-ghost,
	.timed-item.timed-ghost {
		z-index: 4;
		pointer-events: none;
	}

	/* Unsaved editor drafts keep a dashed outline; drag previews look like the real block. */
	.draft-ghost {
		display: flex;
		gap: 6px;
		overflow: hidden;
		border: 1px dashed var(--calendar-color);
		border-radius: 3px;
		padding: 4px;
		background: color-mix(in srgb, var(--calendar-color) 20%, var(--surface));
		color: var(--text);
		font-size: 11px;
	}

	.all-day-ghost.draft-ghost {
		position: relative;
		align-self: center;
		height: 22px;
		margin: 0 0 2px 2px;
	}

	.timed-ghost.draft-ghost {
		position: absolute;
		top: calc(var(--top-min) * 1px * var(--px-per-min));
		left: 2px;
		width: calc(100% - 2px);
		height: calc(var(--height-min) * 1px * var(--px-per-min));
	}

	.dragging {
		opacity: 0.3;
	}

	.overflow-button {
		z-index: 3;
		align-self: center;
		justify-self: start;
		border: 0;
		padding: 3px 6px;
		background: transparent;
		color: var(--text-muted);
		font-size: 10px;
		cursor: pointer;
	}

	.overflow-popover {
		position: relative;
		z-index: 6;
		display: flex;
		max-height: 180px;
		flex-direction: column;
		gap: 3px;
		overflow-y: auto;
		overscroll-behavior: none;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 22px 4px 4px;
		background: var(--surface-raised);
		box-shadow: 0 4px 16px rgb(0 0 0 / 14%);
	}

	.overflow-close {
		position: absolute;
		top: 2px;
		right: 4px;
		border: 0;
		background: transparent;
		cursor: pointer;
	}

	.time-scroll {
		min-height: 0;
		flex: 1;
		overflow: auto;
		/* Vertical panning stays native; sideways moves remain cancelable so a swipe can navigate. */
		touch-action: pan-y;
		overscroll-behavior: none;
		overscroll-behavior-y: none;
		/* No visible scrollbar: a classic one would narrow the grid and misalign its columns from the fixed day headings. */
		scrollbar-width: none;
	}

	.time-scroll::-webkit-scrollbar {
		display: none;
	}

	.time-grid {
		--hour-height: calc(60px * var(--px-per-min));
		position: relative;
		min-height: calc(1440px * var(--px-per-min));
	}

	.time-axis,
	.day-column {
		position: relative;
		min-height: calc(1440px * var(--px-per-min));
	}

	.time-axis {
		display: grid;
		grid-template-columns: var(--axis-zone-tracks);
		border-right: 1px solid var(--border);
		background: var(--surface);
	}

	.hour-column {
		position: relative;
	}

	.hour-label {
		position: absolute;
		top: calc(var(--hour) * var(--hour-height) - 7px);
		inset-inline: 0;
		padding-inline: var(--axis-label-padding);
		color: var(--text-muted);
		font-size: 10px;
		line-height: 14px;
		text-align: center;
		white-space: nowrap;
	}

	.day-column {
		border-right: 1px solid var(--border);
		background-image: repeating-linear-gradient(
			to bottom,
			transparent 0,
			transparent calc(var(--hour-height) - 1px),
			var(--border) calc(var(--hour-height) - 1px),
			var(--border) var(--hour-height)
		);
	}

	.create-space {
		position: absolute;
		z-index: 0;
		inset: 0;
		width: 100%;
		height: 100%;
		border: 0;
		padding: 0;
		background: transparent;
		cursor: crosshair;
	}

	.timed-content-area {
		position: absolute;
		inset: 0 6px 0 0;
		pointer-events: none;
	}

	.day-column.today {
		background-color: color-mix(in srgb, var(--accent) 3%, var(--surface));
	}

	.timed-item {
		position: absolute;
		z-index: 1;
		top: calc(var(--top-min) * 1px * var(--px-per-min));
		left: calc(var(--left-frac) * 100% + 2px);
		display: flex;
		width: calc(var(--width-frac) * 100% - 2px);
		/* Top padding shrinks toward 1px so short blocks keep their title visible. */
		--pad-top: clamp(
			1px,
			calc((var(--height-min) * 1px * var(--px-per-min) - 20px) / 3),
			4px
		);
		height: max(16px, calc(var(--height-min) * 1px * var(--px-per-min) - 2px));
		min-height: 16px;
		align-items: flex-start;
		gap: 6px;
		overflow: hidden;
		border: 0;
		border-left: 3px solid var(--calendar-color);
		border-radius: 3px;
		padding: var(--pad-top) 4px 1px;
		background: color-mix(in srgb, var(--calendar-color) 20%, var(--surface));
		text-align: left;
		cursor: pointer;
		pointer-events: auto;
	}

	.timed-item {
		container-type: size;
	}

	.timed-item-content {
		display: flex;
		min-width: 0;
		flex-direction: column;
	}

	.timed-title {
		display: block;
		overflow: hidden;
		font-size: 11px;
		font-weight: 400;
		line-height: 15px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.time-range {
		display: none;
		overflow: hidden;
		font-size: 11px;
		font-weight: 400;
		line-height: 13px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	@container (min-height: 31px) and (min-width: 96px) {
		.timed-item .time-range {
			display: block;
		}

		.timed-item .start-suffix {
			display: none;
		}
	}

	.timed-item.editing,
	.all-day-bar.editing {
		background: color-mix(in srgb, var(--calendar-color) 38%, var(--surface));
	}

	.timed-item .task-check {
		margin-top: 1.5px;
	}

	.completed {
		opacity: 0.55;
		text-decoration: line-through;
	}

	.current-time {
		position: absolute;
		z-index: 2;
		top: calc(var(--current-minute) * 1px * var(--px-per-min));
		right: 0;
		left: 0;
		height: 2px;
		background: var(--danger);
		pointer-events: none;
	}

	.current-time.today::before {
		position: absolute;
		top: -4px;
		left: -5px;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--danger);
		content: '';
	}

	.timed-item:focus-visible,
	.item-chip:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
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

		.time-scroll {
			padding-bottom: var(--dock-clearance);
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

		.day-heading-grid,
		.all-day-grid,
		.time-grid {
			grid-template-columns: var(--axis-width) repeat(
					var(--day-count),
					minmax(0, 1fr)
				);
		}

		.calendar-panel {
			--axis-zone-width: 40px;
			--axis-label-padding: 3px;
			overflow-x: hidden;
		}
	}
</style>
