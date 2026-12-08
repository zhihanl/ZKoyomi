import { Temporal } from 'temporal-polyfill';
import type { CalendarDateTime, CalendarItem } from '../types.js';
import {
	RECENT_COMPLETED_DAYS,
	compareCompletion,
	completionKey
} from './history.js';

/** The instant and display zone that task classification is relative to. */
export interface TaskClock {
	now: Temporal.Instant;
	zone: string;
}

export type TaskBucket =
	'undated' | 'overdue' | 'today' | 'tomorrow' | 'later' | 'completed';

export function isOpenTask(item: CalendarItem): boolean {
	return item.task !== null && item.task.status !== 'COMPLETED';
}

/** A task is scheduled by its due value, or its start when it has no due. */
export function scheduledValue(item: CalendarItem): CalendarDateTime | null {
	return item.task?.due ?? item.task?.start ?? null;
}

export function isDateOnly(
	value: CalendarDateTime
): value is Temporal.PlainDate {
	return value instanceof Temporal.PlainDate;
}

export function scheduledDate(
	item: CalendarItem,
	zone: string
): Temporal.PlainDate | null {
	const value = scheduledValue(item);
	if (!value) return null;
	return isDateOnly(value) ? value : value.withTimeZone(zone).toPlainDate();
}

export function today(clock: TaskClock): Temporal.PlainDate {
	return clock.now.toZonedDateTimeISO(clock.zone).toPlainDate();
}

/**
 * Timed tasks are overdue from their scheduled instant; date-only tasks once
 * their date has ended in the display zone.
 */
export function isOverdue(item: CalendarItem, clock: TaskClock): boolean {
	if (!isOpenTask(item)) return false;
	const value = scheduledValue(item);
	if (!value) return false;
	return isDateOnly(value)
		? Temporal.PlainDate.compare(value, today(clock)) < 0
		: Temporal.Instant.compare(value.toInstant(), clock.now) <= 0;
}

export function classifyTask(item: CalendarItem, clock: TaskClock): TaskBucket {
	if (!isOpenTask(item)) return 'completed';
	const date = scheduledDate(item, clock.zone);
	if (!date) return 'undated';
	if (isOverdue(item, clock)) return 'overdue';
	const current = today(clock);
	if (date.equals(current)) return 'today';
	if (date.equals(current.add({ days: 1 }))) return 'tomorrow';
	return 'later';
}

/** Date, then date-only before timed, then time, then title. */
export function compareScheduled(
	a: CalendarItem,
	b: CalendarItem,
	zone: string
): number {
	const aValue = scheduledValue(a);
	const bValue = scheduledValue(b);
	if (!aValue || !bValue)
		return (aValue ? 1 : 0) - (bValue ? 1 : 0) || compareTitle(a, b);
	const aDate = scheduledDate(a, zone)!;
	const bDate = scheduledDate(b, zone)!;
	const byDate = Temporal.PlainDate.compare(aDate, bDate);
	if (byDate) return byDate;
	const aTimed = !isDateOnly(aValue);
	const bTimed = !isDateOnly(bValue);
	if (aTimed !== bTimed) return aTimed ? 1 : -1;
	if (aTimed && bTimed) {
		const byTime = Temporal.Instant.compare(
			(aValue as Temporal.ZonedDateTime).toInstant(),
			(bValue as Temporal.ZonedDateTime).toInstant()
		);
		if (byTime) return byTime;
	}
	return compareTitle(a, b);
}

function compareTitle(a: CalendarItem, b: CalendarItem): number {
	return (
		a.title.localeCompare(b.title) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
	);
}

function seriesKey(item: CalendarItem): string {
	return item.recurrence?.seriesId ?? item.id;
}

/**
 * Keeps one task per recurring series using `pick` to choose between two
 * occurrences; non-recurring tasks pass through.
 */
function onePerSeries(
	items: readonly CalendarItem[],
	pick: (current: CalendarItem, candidate: CalendarItem) => CalendarItem
): CalendarItem[] {
	const chosen = new Map<string, CalendarItem>();
	for (const item of items) {
		const key = seriesKey(item);
		const current = chosen.get(key);
		chosen.set(key, current ? pick(current, item) : item);
	}
	return [...chosen.values()];
}

/** Overdue tasks, keeping only the most recent missed occurrence per series. */
function overdueTasks(
	tasks: readonly CalendarItem[],
	clock: TaskClock
): CalendarItem[] {
	return onePerSeries(
		tasks.filter((item) => isOverdue(item, clock)),
		(current, candidate) =>
			compareScheduled(candidate, current, clock.zone) > 0 ? candidate : current
	).sort((a, b) => compareScheduled(a, b, clock.zone));
}

function onDate(
	item: CalendarItem,
	date: Temporal.PlainDate,
	zone: string
): boolean {
	return scheduledDate(item, zone)?.equals(date) ?? false;
}

export interface InboxSections {
	open: CalendarItem[];
}

export function inboxSections(tasks: readonly CalendarItem[]): InboxSections {
	return {
		open: tasks
			.filter((item) => isOpenTask(item) && scheduledValue(item) === null)
			.sort(compareTitle)
	};
}

export interface DaySections {
	date: Temporal.PlainDate;
	overdue: CalendarItem[];
	open: CalendarItem[];
	completed: CalendarItem[];
}

/** Sections for Today (with Overdue) or Tomorrow (without). */
export function daySections(
	tasks: readonly CalendarItem[],
	clock: TaskClock,
	day: 'today' | 'tomorrow'
): DaySections {
	const date = today(clock).add({ days: day === 'today' ? 0 : 1 });
	const byTime = (a: CalendarItem, b: CalendarItem) =>
		compareScheduled(a, b, clock.zone);
	return {
		date,
		overdue: day === 'today' ? overdueTasks(tasks, clock) : [],
		open: tasks
			.filter((item) => classifyTask(item, clock) === day)
			.sort(byTime),
		completed: tasks
			.filter((item) => !isOpenTask(item) && onDate(item, date, clock.zone))
			.sort(byTime)
	};
}

export interface DateGroup {
	date: Temporal.PlainDate;
	items: CalendarItem[];
}

export interface CalendarSections {
	undated: CalendarItem[];
	groups: DateGroup[];
	/** Completed in the last 30 days, newest first. */
	completed: CalendarItem[];
}

/**
 * Sections for one calendar. Each recurring series appears once: its most
 * recent missed occurrence when overdue, otherwise its next open occurrence.
 */
export function calendarSections(
	tasks: readonly CalendarItem[],
	calendarId: string,
	clock: TaskClock
): CalendarSections {
	const own = tasks.filter((item) => item.calendarId === calendarId);
	const open = own.filter(isOpenTask);
	const undated = open
		.filter((item) => scheduledValue(item) === null)
		.sort(compareTitle);
	const overdue = overdueTasks(open, clock);
	const overdueSeries = new Set(overdue.map(seriesKey));
	const upcoming = onePerSeries(
		open.filter(
			(item) =>
				scheduledValue(item) !== null &&
				!isOverdue(item, clock) &&
				!overdueSeries.has(seriesKey(item))
		),
		(current, candidate) =>
			compareScheduled(candidate, current, clock.zone) < 0 ? candidate : current
	);
	const groups: DateGroup[] = [];
	for (const item of [...overdue, ...upcoming].sort((a, b) =>
		compareScheduled(a, b, clock.zone)
	)) {
		const date = scheduledDate(item, clock.zone)!;
		const last = groups.at(-1);
		if (last?.date.equals(date)) last.items.push(item);
		else groups.push({ date, items: [item] });
	}
	const recent = clock.now.subtract({ hours: RECENT_COMPLETED_DAYS * 24 });
	return {
		undated,
		groups,
		completed: own
			.filter(
				(item) =>
					!isOpenTask(item) &&
					Temporal.Instant.compare(completionKey(item), recent) >= 0
			)
			.sort(compareCompletion)
	};
}

export interface TaskCounts {
	inbox: number;
	today: number;
	tomorrow: number;
	overdue: number;
}

export function taskCounts(
	tasks: readonly CalendarItem[],
	clock: TaskClock
): TaskCounts {
	const overdue = overdueTasks(tasks, clock).length;
	let inbox = 0;
	let todayCount = 0;
	let tomorrow = 0;
	for (const item of tasks) {
		const bucket = classifyTask(item, clock);
		if (bucket === 'undated') inbox += 1;
		else if (bucket === 'today') todayCount += 1;
		else if (bucket === 'tomorrow') tomorrow += 1;
	}
	return { inbox, today: todayCount + overdue, tomorrow, overdue };
}
