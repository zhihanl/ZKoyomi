import { Temporal } from 'temporal-polyfill';
import type { CalendarItem, PlainDate, ZonedDateTime } from './types.js';

const DEFAULT_TIMED_DURATION_MINUTES = 30;

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(record: JsonRecord, key: string): string {
	const value = record[key];
	if (typeof value !== 'string') {
		throw new TypeError(`Calendar item field "${key}" must be a string`);
	}
	return value;
}

function parseRecurrence(value: unknown): CalendarItem['recurrence'] {
	if (value === null) return null;
	if (!isRecord(value))
		throw new TypeError('Calendar item recurrence must be an object or null');
	if (typeof value.isException !== 'boolean') {
		throw new TypeError(
			'Calendar item recurrence.isException must be a boolean'
		);
	}
	return {
		seriesId: requiredString(value, 'seriesId'),
		recurrenceId: requiredString(value, 'recurrenceId'),
		isException: value.isException
	};
}

function parseTask(value: unknown): CalendarItem['task'] {
	if (value === null) return null;
	if (!isRecord(value))
		throw new TypeError('Calendar item task must be an object or null');

	const statuses = [
		'NEEDS-ACTION',
		'IN-PROCESS',
		'COMPLETED',
		'CANCELLED'
	] as const;
	const timings = [
		'start-due',
		'start-duration',
		'start-only',
		'due-only',
		'date'
	] as const;
	const status = value.status;
	const timing = value.timing;
	if (!statuses.includes(status as (typeof statuses)[number])) {
		throw new TypeError('Calendar item task.status is invalid');
	}
	if (!timings.includes(timing as (typeof timings)[number])) {
		throw new TypeError('Calendar item task.timing is invalid');
	}

	const completedAt =
		value.completedAt === null
			? null
			: typeof value.completedAt === 'string'
				? Temporal.Instant.from(value.completedAt)
				: (() => {
						throw new TypeError(
							'Calendar item task.completedAt must be a string or null'
						);
					})();

	return {
		status: status as (typeof statuses)[number],
		timing: timing as (typeof timings)[number],
		completedAt
	};
}

function isPlainDate(value: unknown): value is PlainDate {
	return value instanceof Temporal.PlainDate;
}

function isZonedDateTime(value: unknown): value is ZonedDateTime {
	return value instanceof Temporal.ZonedDateTime;
}

function compareDates(
	start: CalendarItem['start'],
	end: CalendarItem['end']
): number {
	if (isPlainDate(start) && isPlainDate(end))
		return Temporal.PlainDate.compare(end, start);
	if (isZonedDateTime(start) && isZonedDateTime(end)) {
		return Temporal.ZonedDateTime.compare(end, start);
	}
	throw new TypeError(
		'Calendar item start and end must both be PlainDate or both be ZonedDateTime'
	);
}

export function assertCalendarItemInvariants(item: CalendarItem): void {
	const startIsDate = isPlainDate(item.start);
	const endIsDate = isPlainDate(item.end);
	if (
		(!startIsDate && !isZonedDateTime(item.start)) ||
		(!endIsDate && !isZonedDateTime(item.end)) ||
		startIsDate !== endIsDate
	) {
		throw new TypeError(
			'Calendar item start and end must use the same Temporal type'
		);
	}
	if (item.allDay !== startIsDate) {
		throw new TypeError(
			'Calendar item allDay must match its Temporal value type'
		);
	}
	if (compareDates(item.start, item.end) <= 0) {
		throw new RangeError('Calendar item end must be after start');
	}
	if ((item.kind === 'task') !== (item.task !== null)) {
		throw new TypeError(
			'Calendar item task data must be present exactly when kind is "task"'
		);
	}
}

export function correctCalendarItem(
	item: CalendarItem,
	defaultTimedDurationMinutes = DEFAULT_TIMED_DURATION_MINUTES
): CalendarItem {
	if (
		!Number.isFinite(defaultTimedDurationMinutes) ||
		defaultTimedDurationMinutes <= 0
	) {
		throw new RangeError(
			'Default timed duration must be a positive finite number'
		);
	}

	const startIsDate = isPlainDate(item.start);
	const endIsDate = isPlainDate(item.end);
	if (
		(!startIsDate && !isZonedDateTime(item.start)) ||
		(!endIsDate && !isZonedDateTime(item.end))
	) {
		throw new TypeError(
			'Calendar item start and end must be Temporal PlainDate or ZonedDateTime values'
		);
	}
	if (startIsDate !== endIsDate) {
		throw new TypeError(
			'Calendar item start and end must use the same Temporal type'
		);
	}

	const allDay = startIsDate;
	let end = item.end;
	if (compareDates(item.start, end) <= 0) {
		end = startIsDate
			? (item.start as PlainDate).add({ days: 1 })
			: (item.start as ZonedDateTime).add({
					minutes: defaultTimedDurationMinutes
				});
	}

	const corrected = { ...item, allDay, end };
	assertCalendarItemInvariants(corrected);
	return corrected;
}

export function serializeCalendarItem(item: CalendarItem): string {
	assertCalendarItemInvariants(item);
	return JSON.stringify({
		...item,
		start: item.start.toString(),
		end: item.end.toString(),
		task:
			item.task === null
				? null
				: {
						...item.task,
						completedAt: item.task.completedAt?.toString() ?? null
					}
	});
}

export function parseCalendarItem(json: string): CalendarItem {
	let parsed: unknown;
	try {
		parsed = JSON.parse(json);
	} catch (error) {
		throw new SyntaxError('Calendar item JSON is invalid', { cause: error });
	}
	if (!isRecord(parsed))
		throw new TypeError('Calendar item JSON must contain an object');
	if (typeof parsed.allDay !== 'boolean') {
		throw new TypeError('Calendar item field "allDay" must be a boolean');
	}
	if (typeof parsed.readOnly !== 'boolean') {
		throw new TypeError('Calendar item field "readOnly" must be a boolean');
	}
	if (parsed.kind !== 'event' && parsed.kind !== 'task') {
		throw new TypeError('Calendar item field "kind" is invalid');
	}
	if (parsed.etag !== null && typeof parsed.etag !== 'string') {
		throw new TypeError('Calendar item field "etag" must be a string or null');
	}

	const dateFromString = parsed.allDay
		? (value: string) => Temporal.PlainDate.from(value)
		: (value: string) => Temporal.ZonedDateTime.from(value);
	const item: CalendarItem = {
		id: requiredString(parsed, 'id'),
		calendarId: requiredString(parsed, 'calendarId'),
		kind: parsed.kind,
		title: requiredString(parsed, 'title'),
		allDay: parsed.allDay,
		start: dateFromString(requiredString(parsed, 'start')),
		end: dateFromString(requiredString(parsed, 'end')),
		readOnly: parsed.readOnly,
		etag: parsed.etag,
		recurrence: parseRecurrence(parsed.recurrence),
		task: parseTask(parsed.task)
	};
	assertCalendarItemInvariants(item);
	return item;
}
