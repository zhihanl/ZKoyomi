import { getContext, setContext } from 'svelte';
import type { Readable } from 'svelte/store';
import type { Temporal } from 'temporal-polyfill';
import type { Calendar, CalendarItem, Reminder, Source } from '../types.js';
import type { TimeFormat } from '../preferences.js';
import type { ItemCreate } from '../client-store.js';
import type { TaskClock } from './derive.js';
import type { CompletedCursor } from './store.js';

/** What quick entry needs to parse text and build a create request. */
export interface QuickEntryEnvironment {
	/** Every calendar, so `#name` can target event calendars too. */
	readonly calendars: Calendar[];
	readonly timeZone: string;
	readonly now: Temporal.ZonedDateTime;
	readonly snapMinutes: number;
	readonly allDayReminderTime: string;
	defaultReminders(
		kind: 'event' | 'task',
		calendar: Calendar | undefined,
		dated: boolean
	): Reminder[];
}

/** Shared task state and actions the shell provides to task routes. */
export interface TaskContext {
	readonly tasks: CalendarItem[];
	readonly loading: boolean;
	readonly loaded: boolean;
	readonly error: string | null;
	/** Whether the calendar list has loaded. */
	readonly calendarsLoaded: boolean;
	readonly calendars: Calendar[];
	readonly sources: Source[];
	readonly clock: TaskClock;
	readonly timeFormat: Readable<TimeFormat>;
	/** Destination for quick-add outside calendar views, if any is writable. */
	readonly defaultCalendar: Calendar | null;
	readonly editingItemId: string | null;
	readonly historyVersion: number;
	readonly quickEntry: QuickEntryEnvironment;
	reload(): Promise<void>;
	openTask(item: CalendarItem, anchor: HTMLElement): void;
	toggleCompletion(item: CalendarItem): Promise<void>;
	/** Creates an entry optimistically for tasks and returns the saved item. */
	quickAdd(request: ItemCreate): Promise<CalendarItem>;
	loadCompleted(
		calendarId: string,
		cursor: CompletedCursor
	): Promise<CalendarItem[]>;
}

const key = Symbol('task-context');

export function setTaskContext(context: TaskContext): void {
	setContext(key, context);
}

export function getTaskContext(): TaskContext {
	const context = getContext<TaskContext | undefined>(key);
	if (!context) throw new Error('Task views must be rendered inside AppShell');
	return context;
}
