import { Temporal } from 'temporal-polyfill';
import type { ItemCreate } from './client-store.js';
import type { CalendarDateTime, CalendarItem } from './types.js';

export function quickEntryValue(
	value: string | null | undefined,
	allDay: boolean
): CalendarDateTime | null {
	if (!value) return null;
	return allDay
		? Temporal.PlainDate.from(value)
		: Temporal.ZonedDateTime.from(value);
}

/** A read-only task row shown while a quick-added task is being created. */
export function quickAddPlaceholder(request: ItemCreate): CalendarItem | null {
	if (request.kind !== 'task') return null;
	return {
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
			start: request.allDay ? null : quickEntryValue(request.start, false),
			due: quickEntryValue(
				request.allDay ? request.start : request.end,
				request.allDay
			)
		}
	};
}
