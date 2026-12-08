import { Temporal } from 'temporal-polyfill';
import type { CalendarItem } from '../types.js';

/** Default and maximum page sizes for completed task history. */
export const COMPLETED_PAGE_SIZE = 50;
export const MAX_COMPLETED_PAGE_SIZE = 200;
/** Completed tasks newer than this are part of the task snapshot. */
export const RECENT_COMPLETED_DAYS = 30;

const unknownCompletion = Temporal.Instant.fromEpochMilliseconds(0);

export function isCompletedTask(item: CalendarItem): boolean {
	return item.task?.status === 'COMPLETED';
}

/**
 * The instant used to order completed history. Tasks completed without a
 * recorded time sort after every task with one.
 */
export function completionKey(item: CalendarItem): Temporal.Instant {
	return item.task?.completedAt ?? unknownCompletion;
}

/** Newest first, then by id so paging is stable across equal instants. */
export function compareCompletion(a: CalendarItem, b: CalendarItem): number {
	return (
		Temporal.Instant.compare(completionKey(b), completionKey(a)) ||
		(a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
	);
}

/** Whether `item` sorts after the paging cursor. */
export function isBeforeCursor(
	item: CalendarItem,
	before: Temporal.Instant,
	beforeId: string | null
): boolean {
	const order = Temporal.Instant.compare(completionKey(item), before);
	return order < 0 || (order === 0 && beforeId !== null && item.id < beforeId);
}

/**
 * Combines the snapshot's recent completed tasks with older pages. Pages may
 * hold stale copies, so anything the snapshot now tracks is taken from it.
 */
export function mergeCompletedHistory(
	recent: readonly CalendarItem[],
	older: readonly CalendarItem[],
	tracked: readonly CalendarItem[]
): CalendarItem[] {
	const trackedIds = new Set(tracked.map((item) => item.id));
	const merged = new Map(recent.map((item) => [item.id, item]));
	for (const item of older) {
		if (!trackedIds.has(item.id) && !merged.has(item.id)) {
			merged.set(item.id, item);
		}
	}
	return [...merged.values()].sort(compareCompletion);
}
