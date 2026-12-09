import { Temporal } from 'temporal-polyfill';
import type {
	CalendarDateTime,
	CalendarItem,
	PlainDate,
	ScheduledItem,
	ZonedDateTime
} from './types.js';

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

function optionalNullableString(
	record: JsonRecord,
	key: string
): string | null | undefined {
	const value = record[key];
	if (value === undefined) return undefined;
	if (value === null || typeof value === 'string') return value;
	throw new TypeError(
		`Calendar item field "${key}" must be a string or null when present`
	);
}

function optionalChoice<T extends string>(
	record: JsonRecord,
	key: string,
	choices: readonly T[]
): T | undefined {
	const value = record[key];
	if (value === undefined) return undefined;
	if (typeof value === 'string' && choices.includes(value as T))
		return value as T;
	throw new TypeError(`Calendar item field "${key}" is invalid`);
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
		'date',
		'undated'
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
		completedAt,
		start: optionalDateTime(value.start, 'task.start'),
		due: optionalDateTime(value.due, 'task.due')
	};
}

function optionalDateTime(
	value: unknown,
	label: string
): CalendarDateTime | null {
	if (value === null || value === undefined) return null;
	if (typeof value !== 'string')
		throw new TypeError(`Calendar item ${label} must be a string or null`);
	return /^\d{4}-\d{2}-\d{2}$/.test(value)
		? Temporal.PlainDate.from(value)
		: Temporal.ZonedDateTime.from(value);
}

export function isScheduledItem(item: CalendarItem): item is ScheduledItem {
	return item.start !== null && item.end !== null;
}

function parseReminders(value: unknown): CalendarItem['reminders'] {
	if (value === undefined) return undefined;
	if (!Array.isArray(value))
		throw new TypeError('Calendar item reminders must be an array');
	return value.map((reminder) => {
		if (!isRecord(reminder))
			throw new TypeError('Calendar item reminder must be an object');
		if (
			(reminder.method !== 'popup' && reminder.method !== 'email') ||
			typeof reminder.minutes !== 'number' ||
			!Number.isInteger(reminder.minutes) ||
			reminder.minutes < 0
		) {
			throw new TypeError('Calendar item reminder is invalid');
		}
		return { method: reminder.method, minutes: reminder.minutes };
	});
}

function parseParticipants(value: unknown): CalendarItem['participants'] {
	if (value === undefined) return undefined;
	if (!Array.isArray(value))
		throw new TypeError('Calendar item participants must be an array');
	return value.map((participant) => {
		if (!isRecord(participant) || typeof participant.email !== 'string')
			throw new TypeError('Calendar item participant is invalid');
		return {
			email: participant.email,
			...(typeof participant.name === 'string'
				? { name: participant.name }
				: {}),
			...(typeof participant.optional === 'boolean'
				? { optional: participant.optional }
				: {}),
			...(['needsAction', 'declined', 'tentative', 'accepted'].includes(
				participant.responseStatus as string
			)
				? {
						responseStatus: participant.responseStatus as
							'needsAction' | 'declined' | 'tentative' | 'accepted'
					}
				: {}),
			...(participant.self === true ? { self: true } : {})
		};
	});
}

function parseRecurrenceRule(value: unknown): CalendarItem['recurrenceRule'] {
	if (value === undefined) return undefined;
	if (value === null) return null;
	if (!isRecord(value))
		throw new TypeError('Calendar item recurrenceRule must be an object');
	if (
		!['none', 'daily', 'weekly', 'monthly', 'yearly'].includes(
			value.frequency as string
		)
	)
		throw new TypeError('Calendar item recurrenceRule.frequency is invalid');
	return {
		frequency: value.frequency as
			'none' | 'daily' | 'weekly' | 'monthly' | 'yearly',
		...(typeof value.interval === 'number' ? { interval: value.interval } : {}),
		...(typeof value.custom === 'string' ? { custom: value.custom } : {})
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
	if ((item.kind === 'task') !== (item.task !== null)) {
		throw new TypeError(
			'Calendar item task data must be present exactly when kind is "task"'
		);
	}
	if (item.start === null || item.end === null) {
		if (item.kind !== 'task' || item.start !== item.end) {
			throw new TypeError(
				'Only tasks may omit dates, and they must omit both start and end'
			);
		}
		if (item.allDay) {
			throw new TypeError('Undated tasks cannot be all-day');
		}
		return;
	}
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

	if (item.start === null || item.end === null) {
		const undated = { ...item, allDay: false, start: null, end: null };
		assertCalendarItemInvariants(undated);
		return undated;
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
		start: item.start?.toString() ?? null,
		end: item.end?.toString() ?? null,
		task:
			item.task === null
				? null
				: {
						...item.task,
						completedAt: item.task.completedAt?.toString() ?? null,
						start: item.task.start?.toString() ?? null,
						due: item.task.due?.toString() ?? null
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
		start:
			parsed.start === null
				? null
				: dateFromString(requiredString(parsed, 'start')),
		end:
			parsed.end === null
				? null
				: dateFromString(requiredString(parsed, 'end')),
		readOnly: parsed.readOnly,
		etag: parsed.etag,
		seriesEtag: optionalNullableString(parsed, 'seriesEtag'),
		recurrence: parseRecurrence(parsed.recurrence),
		task: parseTask(parsed.task),
		location: optionalNullableString(parsed, 'location'),
		description: optionalNullableString(parsed, 'description'),
		availability: optionalChoice(parsed, 'availability', ['busy', 'free']),
		visibility: optionalChoice(parsed, 'visibility', [
			'default',
			'public',
			'private',
			'confidential'
		]),
		timeZone:
			parsed.timeZone === null
				? null
				: typeof parsed.timeZone === 'string'
					? parsed.timeZone
					: parsed.timeZone === undefined
						? undefined
						: (() => {
								throw new TypeError(
									'Calendar item field "timeZone" must be a string or null'
								);
							})(),
		recurrenceRule: parseRecurrenceRule(parsed.recurrenceRule),
		reminders: parseReminders(parsed.reminders),
		participants: parseParticipants(parsed.participants)
	};
	assertCalendarItemInvariants(item);
	return item;
}
