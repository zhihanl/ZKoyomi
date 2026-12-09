import { Temporal } from 'temporal-polyfill';
import type {
	CalendarDateTime,
	CalendarItem,
	ItemPatch,
	ItemDelete,
	TaskInfo
} from '../calendar/types.js';
import { HttpError } from './errors.js';
import {
	isRecurrenceDay,
	recurrenceRuleError
} from '../calendar/recurrence.js';
import { MAX_REMINDER_MINUTES } from '../calendar/reminders.js';

function record(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const taskStatuses: TaskInfo['status'][] = [
	'NEEDS-ACTION',
	'IN-PROCESS',
	'COMPLETED',
	'CANCELLED'
];

function validateRecurrenceRule(
	value: unknown
): NonNullable<NonNullable<ServerItemPatch['recurrenceRule']>> | null {
	if (value === null) return null;
	if (!record(value))
		throw new HttpError(400, 'Recurrence rule must be an object or null');
	if (
		!['none', 'daily', 'weekly', 'monthly', 'yearly'].includes(
			String(value.frequency)
		)
	) {
		throw new HttpError(400, 'Recurrence frequency is invalid');
	}
	if (
		value.interval !== undefined &&
		(typeof value.interval !== 'number' ||
			!Number.isInteger(value.interval) ||
			value.interval < 1)
	) {
		throw new HttpError(400, 'Recurrence interval must be a positive integer');
	}
	if (value.custom !== undefined && typeof value.custom !== 'string') {
		throw new HttpError(400, 'Custom recurrence rule must be a string');
	}
	if (
		value.byDay !== undefined &&
		(!Array.isArray(value.byDay) || !value.byDay.every(isRecurrenceDay))
	)
		throw new HttpError(400, 'Recurrence weekdays are invalid');
	for (const key of ['bySetPos', 'count'] as const)
		if (value[key] !== undefined && typeof value[key] !== 'number')
			throw new HttpError(400, `Recurrence ${key} must be a number`);
	if (value.until !== undefined && typeof value.until !== 'string')
		throw new HttpError(400, 'Recurrence end date must be a string');
	const rule = {
		frequency: value.frequency as
			'none' | 'daily' | 'weekly' | 'monthly' | 'yearly',
		...(typeof value.interval === 'number' ? { interval: value.interval } : {}),
		...(Array.isArray(value.byDay) && value.byDay.every(isRecurrenceDay)
			? { byDay: value.byDay }
			: {}),
		...(typeof value.bySetPos === 'number' ? { bySetPos: value.bySetPos } : {}),
		...(typeof value.count === 'number' ? { count: value.count } : {}),
		...(typeof value.until === 'string' ? { until: value.until } : {}),
		...(typeof value.custom === 'string' ? { custom: value.custom } : {})
	};
	const error = recurrenceRuleError(rule);
	if (error) throw new HttpError(400, error);
	return rule;
}

function validateReminders(value: unknown): CalendarItem['reminders'] | null {
	if (value === null) return null;
	if (!Array.isArray(value))
		throw new HttpError(400, 'Reminders must be an array or null');
	return value.map((reminder) => {
		if (
			!record(reminder) ||
			(reminder.method !== 'popup' && reminder.method !== 'email') ||
			typeof reminder.minutes !== 'number' ||
			!Number.isInteger(reminder.minutes) ||
			reminder.minutes < 0 ||
			reminder.minutes > MAX_REMINDER_MINUTES
		) {
			throw new HttpError(
				400,
				'Reminder must contain a supported method and minutes up to 12 months'
			);
		}
		return { method: reminder.method, minutes: reminder.minutes };
	});
}

function validateParticipants(
	value: unknown
): CalendarItem['participants'] | null {
	if (value === null) return null;
	if (!Array.isArray(value))
		throw new HttpError(400, 'Participants must be an array or null');
	return value.map((participant) => {
		if (
			!record(participant) ||
			typeof participant.email !== 'string' ||
			!participant.email
		) {
			throw new HttpError(400, 'Participant must contain an email');
		}
		if (participant.name !== undefined && typeof participant.name !== 'string')
			throw new HttpError(400, 'Participant name must be a string');
		if (
			participant.optional !== undefined &&
			typeof participant.optional !== 'boolean'
		)
			throw new HttpError(400, 'Participant optional must be a boolean');
		return {
			email: participant.email,
			...(typeof participant.name === 'string'
				? { name: participant.name }
				: {}),
			...(typeof participant.optional === 'boolean'
				? { optional: participant.optional }
				: {})
		};
	});
}

export interface ServerItemPatch extends ItemPatch {
	calendarId?: string;
}

export async function readJsonBody(request: Request): Promise<unknown> {
	try {
		return await request.json();
	} catch {
		throw new HttpError(400, 'Request body must contain valid JSON');
	}
}

export function validatePatch(value: unknown): ServerItemPatch {
	if (!record(value)) throw new HttpError(400, 'Patch body must be an object');
	const allowed = new Set([
		'scope',
		'etag',
		'title',
		'allDay',
		'start',
		'end',
		'status',
		'calendarId',
		'location',
		'description',
		'availability',
		'visibility',
		'timeZone',
		'recurrence',
		'recurrenceRule',
		'reminders',
		'participants',
		'notifyParticipants',
		'responseStatus',
		'seriesEtag',
		'confirmRecurrenceChange'
	]);
	if (Object.keys(value).some((key) => !allowed.has(key))) {
		throw new HttpError(400, 'Patch contains an unsupported field');
	}
	if (value.responseStatus !== undefined) {
		if (
			value.responseStatus !== 'accepted' &&
			value.responseStatus !== 'declined' &&
			value.responseStatus !== 'tentative'
		)
			throw new HttpError(
				400,
				'responseStatus must be "accepted", "declined", or "tentative"'
			);
		const others = Object.keys(value).filter(
			(key) => !['scope', 'etag', 'seriesEtag', 'responseStatus'].includes(key)
		);
		if (others.length)
			throw new HttpError(
				400,
				'An invitation response cannot be combined with other changes'
			);
	}
	if (value.scope !== 'series' && value.scope !== 'occurrence') {
		throw new HttpError(400, 'Patch scope must be "series" or "occurrence"');
	}
	if (value.etag !== null && typeof value.etag !== 'string') {
		throw new HttpError(400, 'Patch etag must be a string or null');
	}
	const patch: ServerItemPatch = { scope: value.scope, etag: value.etag };
	if (value.seriesEtag !== undefined) {
		if (value.seriesEtag !== null && typeof value.seriesEtag !== 'string')
			throw new HttpError(400, 'seriesEtag must be a string or null');
		patch.seriesEtag = value.seriesEtag;
	}
	if (value.confirmRecurrenceChange !== undefined) {
		if (typeof value.confirmRecurrenceChange !== 'boolean')
			throw new HttpError(400, 'confirmRecurrenceChange must be a boolean');
		if (value.confirmRecurrenceChange && !value.etag)
			throw new HttpError(400, 'Confirmed recurrence changes require an etag');
		patch.confirmRecurrenceChange = value.confirmRecurrenceChange;
	}
	if (value.calendarId !== undefined) {
		if (typeof value.calendarId !== 'string' || value.calendarId.length === 0) {
			throw new HttpError(400, 'Patch calendarId must be a non-empty string');
		}
		patch.calendarId = value.calendarId;
	}
	if (value.title !== undefined) {
		if (typeof value.title !== 'string' || value.title.length > 2000) {
			throw new HttpError(
				400,
				'Patch title must be a string up to 2000 characters'
			);
		}
		patch.title = value.title;
	}
	if (value.allDay !== undefined) {
		if (typeof value.allDay !== 'boolean')
			throw new HttpError(400, 'Patch allDay must be a boolean');
		patch.allDay = value.allDay;
	}
	if ((value.start === null) !== (value.end === null)) {
		throw new HttpError(
			400,
			'Patch start and end must both be null to remove a task date'
		);
	}
	if (value.start === null) {
		if (value.allDay !== undefined)
			throw new HttpError(400, 'Patch allDay requires a start value');
		patch.start = null;
		patch.end = null;
	}
	for (const key of ['start', 'end'] as const) {
		const candidate = value[key];
		if (candidate !== undefined && candidate !== null) {
			if (typeof candidate !== 'string')
				throw new HttpError(400, `Patch ${key} must be a string or null`);
			try {
				if (/^\d{4}-\d{2}-\d{2}$/.test(candidate))
					Temporal.PlainDate.from(candidate);
				else Temporal.ZonedDateTime.from(candidate);
			} catch {
				throw new HttpError(
					400,
					`Patch ${key} must be a Temporal date/time string`
				);
			}
			patch[key] = candidate;
		}
	}
	if (patch.allDay !== undefined) {
		if (!patch.start) {
			throw new HttpError(400, 'Patch allDay requires a start value');
		}
		for (const dateTime of [patch.start, patch.end]) {
			if (
				dateTime != null &&
				patch.allDay !== /^\d{4}-\d{2}-\d{2}$/.test(dateTime)
			) {
				throw new HttpError(
					400,
					'Patch allDay must match the start and end value types'
				);
			}
		}
	}
	if (patch.start && patch.end) {
		try {
			const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(patch.start);
			if (dateOnly !== /^\d{4}-\d{2}-\d{2}$/.test(patch.end)) {
				throw new Error('Temporal types differ');
			}
			const compared = dateOnly
				? Temporal.PlainDate.compare(
						Temporal.PlainDate.from(patch.end),
						Temporal.PlainDate.from(patch.start)
					)
				: Temporal.ZonedDateTime.compare(
						Temporal.ZonedDateTime.from(patch.end),
						Temporal.ZonedDateTime.from(patch.start)
					);
			if (compared <= 0) throw new Error('End must be after start');
		} catch {
			throw new HttpError(
				400,
				'Patch end must be after start and match the start value type'
			);
		}
	}
	if (value.status !== undefined) {
		if (!taskStatuses.includes(value.status as TaskInfo['status'])) {
			throw new HttpError(400, 'Patch status is invalid');
		}
		patch.status = value.status as TaskInfo['status'];
	}
	for (const [key, maximumLength] of [
		['location', 1000],
		['description', 20000]
	] as const) {
		const candidate = value[key];
		if (candidate !== undefined) {
			if (
				candidate !== null &&
				(typeof candidate !== 'string' || candidate.length > maximumLength)
			) {
				throw new HttpError(
					400,
					`Patch ${key} must be a string up to ${maximumLength} characters or null`
				);
			}
			patch[key] = candidate;
		}
	}
	if (value.availability !== undefined) {
		if (value.availability !== 'busy' && value.availability !== 'free') {
			throw new HttpError(400, 'Patch availability must be "busy" or "free"');
		}
		patch.availability = value.availability;
	}
	if (value.visibility !== undefined) {
		if (
			value.visibility !== 'default' &&
			value.visibility !== 'public' &&
			value.visibility !== 'private' &&
			value.visibility !== 'confidential'
		) {
			throw new HttpError(400, 'Patch visibility is invalid');
		}
		patch.visibility = value.visibility;
	}
	if (value.timeZone !== undefined) {
		if (value.timeZone !== null && typeof value.timeZone !== 'string') {
			throw new HttpError(400, 'Patch timeZone must be a string or null');
		}
		try {
			if (value.timeZone !== null)
				Temporal.Now.zonedDateTimeISO(value.timeZone as string);
		} catch {
			throw new HttpError(400, 'Patch timeZone must be a valid IANA time zone');
		}
		patch.timeZone = value.timeZone;
	}
	for (const key of ['recurrence', 'recurrenceRule'] as const) {
		if (value[key] !== undefined)
			patch[key] = validateRecurrenceRule(value[key]);
	}
	if (
		(patch.recurrence !== undefined || patch.recurrenceRule !== undefined) &&
		patch.scope !== 'series'
	)
		throw new HttpError(400, 'Recurrence rules can only change for the series');
	if (value.reminders !== undefined)
		patch.reminders = validateReminders(value.reminders);
	if (value.participants !== undefined)
		patch.participants = validateParticipants(value.participants);
	if (value.notifyParticipants !== undefined) {
		if (typeof value.notifyParticipants !== 'boolean') {
			throw new HttpError(400, 'notifyParticipants must be a boolean');
		}
		patch.notifyParticipants = value.notifyParticipants;
	}
	if (
		value.responseStatus === 'accepted' ||
		value.responseStatus === 'declined' ||
		value.responseStatus === 'tentative'
	)
		patch.responseStatus = value.responseStatus;
	return patch;
}

export function validateDraft(value: unknown): Partial<CalendarItem> & {
	title: string;
	kind: 'event' | 'task';
	calendarId: string;
} {
	if (!record(value)) throw new HttpError(400, 'Draft body must be an object');
	const allowed = new Set([
		'calendarId',
		'title',
		'kind',
		'allDay',
		'start',
		'end',
		'location',
		'description',
		'availability',
		'visibility',
		'timeZone',
		'recurrence',
		'recurrenceRule',
		'reminders',
		'participants',
		'notifyParticipants'
	]);
	if (Object.keys(value).some((key) => !allowed.has(key))) {
		throw new HttpError(400, 'Draft contains an unsupported field');
	}
	if (typeof value.calendarId !== 'string' || !value.calendarId) {
		throw new HttpError(400, 'Draft calendarId is required');
	}
	if (value.kind !== 'event' && value.kind !== 'task') {
		throw new HttpError(400, 'Draft kind must be "event" or "task"');
	}
	if (
		value.kind === 'task' &&
		(value.availability !== undefined || value.visibility !== undefined)
	) {
		throw new HttpError(
			400,
			'Availability and visibility are only supported for events'
		);
	}
	if (typeof value.title !== 'string' || value.title.length > 2000) {
		throw new HttpError(
			400,
			'Draft title must be a string up to 2000 characters'
		);
	}
	const undated =
		value.kind === 'task' &&
		(value.start === undefined || value.start === null) &&
		(value.end === undefined || value.end === null);
	if (
		!undated &&
		(typeof value.start !== 'string' || typeof value.end !== 'string')
	) {
		throw new HttpError(
			400,
			value.kind === 'task'
				? 'Task drafts need both start and end, or neither'
				: 'Draft start and end are required'
		);
	}
	if (undated && value.allDay === true) {
		throw new HttpError(400, 'Undated tasks cannot be all-day');
	}
	const patch = validatePatch({
		scope: 'series',
		etag: null,
		...(undated ? {} : { start: value.start, end: value.end }),
		...(value.location !== undefined ? { location: value.location } : {}),
		...(value.description !== undefined
			? { description: value.description }
			: {}),
		...(value.availability !== undefined
			? { availability: value.availability }
			: {}),
		...(value.visibility !== undefined ? { visibility: value.visibility } : {}),
		...(value.timeZone !== undefined ? { timeZone: value.timeZone } : {}),
		...(value.recurrence !== undefined ? { recurrence: value.recurrence } : {}),
		...(value.recurrenceRule !== undefined
			? { recurrenceRule: value.recurrenceRule }
			: {}),
		...(value.reminders !== undefined ? { reminders: value.reminders } : {}),
		...(value.participants !== undefined
			? { participants: value.participants }
			: {}),
		...(value.notifyParticipants !== undefined
			? { notifyParticipants: value.notifyParticipants }
			: {})
	});
	const parseDateTime = (text: string): CalendarDateTime =>
		/^\d{4}-\d{2}-\d{2}$/.test(text)
			? Temporal.PlainDate.from(text)
			: Temporal.ZonedDateTime.from(text);
	const start = patch.start ? parseDateTime(patch.start) : null;
	const end = patch.end ? parseDateTime(patch.end) : null;
	const repeat =
		patch.recurrenceRule !== undefined
			? patch.recurrenceRule
			: patch.recurrence;
	if (undated && repeat && (repeat.frequency !== 'none' || repeat.custom))
		throw new HttpError(400, 'Recurring tasks require a start schedule');
	if (
		start !== null &&
		value.allDay !== undefined &&
		(typeof value.allDay !== 'boolean' ||
			value.allDay !== start instanceof Temporal.PlainDate)
	) {
		throw new HttpError(
			400,
			'Draft allDay must match its start and end values'
		);
	}
	return {
		calendarId: value.calendarId,
		title: value.title,
		kind: value.kind,
		start,
		end,
		allDay: start instanceof Temporal.PlainDate,
		...(patch.location !== undefined ? { location: patch.location } : {}),
		...(patch.description !== undefined
			? { description: patch.description }
			: {}),
		...(patch.availability !== undefined
			? { availability: patch.availability }
			: {}),
		...(patch.visibility !== undefined ? { visibility: patch.visibility } : {}),
		...(patch.timeZone !== undefined ? { timeZone: patch.timeZone } : {}),
		...(patch.recurrenceRule !== undefined
			? { recurrenceRule: patch.recurrenceRule }
			: patch.recurrence !== undefined
				? { recurrenceRule: patch.recurrence }
				: {}),
		...(patch.reminders !== undefined
			? { reminders: patch.reminders ?? [] }
			: {}),
		...(patch.participants !== undefined
			? { participants: patch.participants ?? [] }
			: {})
	};
}

export function validateDelete(value: unknown): ItemDelete {
	if (!record(value)) throw new HttpError(400, 'Delete body must be an object');
	if (
		Object.keys(value).some(
			(key) => !['scope', 'etag', 'seriesEtag'].includes(key)
		)
	)
		throw new HttpError(400, 'Delete contains an unsupported field');
	const result: ItemDelete = {};
	if (value.scope !== undefined) {
		if (!['occurrence', 'series', 'future'].includes(String(value.scope)))
			throw new HttpError(
				400,
				'Delete scope must be occurrence, series, or future'
			);
		result.scope = value.scope as ItemDelete['scope'];
	}
	for (const key of ['etag', 'seriesEtag'] as const) {
		if (value[key] !== undefined) {
			if (value[key] !== null && typeof value[key] !== 'string')
				throw new HttpError(400, `${key} must be a string or null`);
			result[key] = value[key];
		}
	}
	return result;
}
