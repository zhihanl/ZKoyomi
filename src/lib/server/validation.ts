import { Temporal } from 'temporal-polyfill';
import type {
	CalendarDateTime,
	CalendarItem,
	ItemPatch,
	TaskInfo
} from '../calendar/types.js';
import { HttpError } from './errors.js';

function record(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const taskStatuses: TaskInfo['status'][] = [
	'NEEDS-ACTION',
	'IN-PROCESS',
	'COMPLETED',
	'CANCELLED'
];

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
		'calendarId'
	]);
	if (Object.keys(value).some((key) => !allowed.has(key))) {
		throw new HttpError(400, 'Patch contains an unsupported field');
	}
	if (value.scope !== 'series' && value.scope !== 'occurrence') {
		throw new HttpError(400, 'Patch scope must be "series" or "occurrence"');
	}
	if (value.etag !== null && typeof value.etag !== 'string') {
		throw new HttpError(400, 'Patch etag must be a string or null');
	}
	const patch: ServerItemPatch = { scope: value.scope, etag: value.etag };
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
	for (const key of ['start', 'end'] as const) {
		const candidate = value[key];
		if (candidate !== undefined) {
			if (typeof candidate !== 'string')
				throw new HttpError(400, `Patch ${key} must be a string`);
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
				dateTime !== undefined &&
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
		'end'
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
	if (typeof value.title !== 'string' || value.title.length > 2000) {
		throw new HttpError(
			400,
			'Draft title must be a string up to 2000 characters'
		);
	}
	if (typeof value.start !== 'string' || typeof value.end !== 'string') {
		throw new HttpError(400, 'Draft start and end are required');
	}
	const patch = validatePatch({
		scope: 'series',
		etag: null,
		start: value.start,
		end: value.end
	});
	const start: CalendarDateTime = /^\d{4}-\d{2}-\d{2}$/.test(patch.start ?? '')
		? Temporal.PlainDate.from(patch.start!)
		: Temporal.ZonedDateTime.from(patch.start!);
	const end: CalendarDateTime = /^\d{4}-\d{2}-\d{2}$/.test(patch.end ?? '')
		? Temporal.PlainDate.from(patch.end!)
		: Temporal.ZonedDateTime.from(patch.end!);
	if (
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
		allDay: start instanceof Temporal.PlainDate
	};
}
