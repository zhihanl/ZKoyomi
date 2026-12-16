import type { Writable } from 'svelte/store';
import {
	defaultReminders,
	type GeneralPreferences,
	type TimeFormat
} from './preferences.js';
import { resolveDefaultTaskCalendar } from './preferences.js';
import { taskCounts } from './tasks/derive.js';
import type { TaskContext } from './tasks/context.js';
import type { createTaskStore } from './tasks/store.js';
import type { ItemCreate } from './client-store.js';
import type { Calendar, CalendarItem, Instant, Source } from './types.js';

export interface TaskShellHost {
	readonly clockNow: Instant;
	readonly displayZone: string;
	readonly calendars: Calendar[];
	readonly preferences: GeneralPreferences;
	readonly taskState: {
		tasks: CalendarItem[];
		loading: boolean;
		loaded: boolean;
		error: string | null;
	};
	readonly calendarsLoaded: boolean;
	readonly sources: Source[];
	readonly tasksMode: boolean;
	readonly routeId: string | null;
	readonly params: { view?: string; id?: string };
	readonly taskTimeFormat: Writable<TimeFormat>;
	readonly editingItemId: string | null;
	readonly historyVersion: number;
	readonly taskStore: Pick<
		ReturnType<typeof createTaskStore>,
		'load' | 'loadCompleted'
	>;
	openTask(item: CalendarItem, anchor: HTMLElement): void;
	toggleCompletion(item: CalendarItem): Promise<void>;
	quickAdd(request: ItemCreate): Promise<CalendarItem>;
}

/**
 * Derives what the task views and task sidebar need from the shell and
 * packages it as the `TaskContext` they consume.
 */
export function createTaskShell(host: TaskShellHost) {
	const taskClock = $derived({ now: host.clockNow, zone: host.displayZone });
	const taskCalendars = $derived(
		host.calendars.filter((calendar) => calendar.supports.tasks)
	);
	const defaultTaskCalendar = $derived(
		resolveDefaultTaskCalendar(
			host.calendars,
			host.preferences.defaultTaskCalendarId
		)
	);
	const sidebarTaskCounts = $derived(
		host.taskState.loaded ? taskCounts(host.taskState.tasks, taskClock) : null
	);
	const overdueTaskCount = $derived(sidebarTaskCounts?.overdue);
	const currentTaskView = $derived(
		host.routeId === '/tasks/[view=taskView]'
			? (host.params.view ?? null)
			: host.routeId === '/tasks/calendar/[id]'
				? `calendar:${host.params.id}`
				: null
	);
	const taskTitle = $derived.by(() => {
		if (!host.tasksMode) return null;
		if (host.routeId === '/tasks/[view=taskView]') {
			const view = host.params.view;
			return view === 'inbox'
				? 'Inbox'
				: view === 'tomorrow'
					? 'Tomorrow'
					: 'Today';
		}
		if (host.routeId === '/tasks/calendar/[id]') {
			const calendar = taskCalendars.find(
				(candidate) => candidate.id === host.params.id
			);
			return (
				calendar?.name ?? (host.calendarsLoaded ? 'Task list not found' : '')
			);
		}
		return 'Tasks';
	});

	const taskContext: TaskContext = {
		get tasks() {
			return host.taskState.tasks;
		},
		get loading() {
			return host.taskState.loading;
		},
		get loaded() {
			return host.taskState.loaded;
		},
		get error() {
			return host.taskState.error;
		},
		get calendarsLoaded() {
			return host.calendarsLoaded;
		},
		get calendars() {
			return taskCalendars;
		},
		get sources() {
			return host.sources;
		},
		get clock() {
			return taskClock;
		},
		timeFormat: host.taskTimeFormat,
		get defaultCalendar() {
			return defaultTaskCalendar;
		},
		get editingItemId() {
			return host.editingItemId;
		},
		get historyVersion() {
			return host.historyVersion;
		},
		quickEntry: {
			get calendars() {
				return host.calendars;
			},
			get timeZone() {
				return host.displayZone;
			},
			get now() {
				return host.clockNow.toZonedDateTimeISO(host.displayZone);
			},
			get snapMinutes() {
				return host.preferences.snapMinutes;
			},
			get allDayReminderTime() {
				return host.preferences.allDayReminderTime ?? '08:00';
			},
			defaultReminders: (kind, calendar, dated) =>
				defaultReminders(host.preferences, kind, calendar, dated)
		},
		reload: () => host.taskStore.load(),
		openTask: (item, anchor) => host.openTask(item, anchor),
		toggleCompletion: (item) => host.toggleCompletion(item),
		quickAdd: (request) => host.quickAdd(request),
		loadCompleted: (calendarId, cursor) =>
			host.taskStore.loadCompleted(calendarId, cursor)
	};

	return {
		context: taskContext,
		get sidebarTaskCounts() {
			return sidebarTaskCounts;
		},
		get taskCalendars() {
			return taskCalendars;
		},
		get defaultTaskCalendar() {
			return defaultTaskCalendar;
		},
		get overdueTaskCount() {
			return overdueTaskCount;
		},
		get currentTaskView() {
			return currentTaskView;
		},
		get taskTitle() {
			return taskTitle;
		}
	};
}
