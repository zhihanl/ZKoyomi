import { getContext, setContext } from 'svelte';
import type { Readable } from 'svelte/store';
import type { Temporal } from 'temporal-polyfill';
import type { Calendar, CalendarItem, Source } from '../types.js';
import type { TimeFormat } from '../preferences.js';
import type { TaskClock } from './derive.js';
import type { CompletedCursor } from './store.js';

export interface QuickAddRequest {
	title: string;
	calendarId: string;
	/** A date-only task on this date, or undated when null. */
	date: Temporal.PlainDate | null;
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
	reload(): Promise<void>;
	openTask(item: CalendarItem, anchor: HTMLElement): void;
	toggleCompletion(item: CalendarItem): Promise<void>;
	quickAdd(request: QuickAddRequest): Promise<void>;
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
