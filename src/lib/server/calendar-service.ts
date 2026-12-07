import { Temporal } from 'temporal-polyfill';
import type { Calendar, CalendarItem, Source } from '../calendar/types.js';
import {
	createCaldavItem,
	deleteCaldavItem,
	fetchCaldavItems,
	listCaldavCalendars,
	patchCaldavItem
} from './providers/caldav.js';
import { HttpError } from './errors.js';
import {
	createGoogleItem,
	deleteGoogleItem,
	fetchGoogleItems,
	listGoogleCalendars,
	patchGoogleItem
} from './providers/google.js';
import { providerCache } from './cache.js';
import {
	getSources,
	getSourceGeneration,
	type ServerSource
} from './sources.js';
import type { ServerItemPatch } from './validation.js';

export interface CalendarListResponse {
	sources: Source[];
	calendars: Calendar[];
}
let sourceGeneration = getSourceGeneration();

function refreshSourceCaches(): void {
	if (sourceGeneration !== getSourceGeneration()) {
		providerCache.invalidate();
		sourceGeneration = getSourceGeneration();
	}
}

function providerKey(source: ServerSource, range: string): string {
	return `${source.id}:${source.provider}:${range}`;
}

async function loadCalendars(): Promise<CalendarListResponse> {
	const generation = getSourceGeneration();
	const sources = await getSources();
	const calendars = (
		await Promise.all(
			sources.map((source) =>
				source.provider === 'caldav'
					? listCaldavCalendars(source)
					: listGoogleCalendars(source)
			)
		)
	).flat();
	if (generation !== getSourceGeneration())
		throw new HttpError(
			409,
			'Connections changed while loading calendars. Refresh and retry.',
			true
		);
	return {
		sources: sources.map(({ id, provider, name }) => ({ id, provider, name })),
		calendars
	};
}

export function getCalendarList(): Promise<CalendarListResponse> {
	refreshSourceCaches();
	return providerCache.get(
		`calendar-list:${getSourceGeneration()}`,
		loadCalendars
	);
}

function parseRangeValue(value: string, label: string): Temporal.Instant {
	try {
		if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
			return Temporal.PlainDate.from(value).toZonedDateTime('UTC').toInstant();
		}
		try {
			return Temporal.Instant.from(value);
		} catch {
			return Temporal.ZonedDateTime.from(value).toInstant();
		}
	} catch {
		throw new HttpError(
			400,
			`Query parameter "${label}" must be an ISO date/time`
		);
	}
}

export async function getItems(
	from: string,
	to: string
): Promise<CalendarItem[]> {
	const generation = getSourceGeneration();
	const fromInstant = parseRangeValue(from, 'from');
	const toInstant = parseRangeValue(to, 'to');
	if (Temporal.Instant.compare(toInstant, fromInstant) <= 0) {
		throw new HttpError(400, 'Query parameter "to" must be after "from"');
	}
	const normalizedFrom = fromInstant.toString();
	const normalizedTo = toInstant.toString();
	const calendarList = await getCalendarList();
	const sources = await getSources();
	const calendars = calendarList.calendars;
	const results = await Promise.all(
		calendars.map(async (calendar) => {
			const source = sources.find(
				(candidate) => candidate.id === calendar.sourceId
			);
			if (!source) return [];
			const cacheKey = providerKey(
				source,
				`${getSourceGeneration()}:${calendar.id}:${normalizedFrom}:${normalizedTo}`
			);
			return providerCache.get(cacheKey, () =>
				source.provider === 'caldav'
					? fetchCaldavItems(source, calendar, normalizedFrom, normalizedTo)
					: fetchGoogleItems(source, calendar, normalizedFrom, normalizedTo)
			);
		})
	);
	if (generation !== getSourceGeneration())
		throw new HttpError(
			409,
			'Connections changed while loading items. Refresh and retry.',
			true
		);
	return results.flat();
}

async function sourceForCalendarId(calendarId: string): Promise<{
	source: ServerSource;
	calendar: Calendar;
}> {
	const [list, sources] = await Promise.all([getCalendarList(), getSources()]);
	const calendar = list.calendars.find((entry) => entry.id === calendarId);
	if (!calendar) throw new HttpError(404, 'Calendar not found');
	const source = sources.find((entry) => entry.id === calendar.sourceId);
	if (!source) throw new HttpError(404, 'Calendar source not found');
	return { source, calendar };
}

async function sourceForItem(id: string): Promise<ServerSource> {
	let calendarId: string;
	try {
		calendarId = (await import('../calendar/identity.js')).decodeItemId(
			id
		).calendarId;
	} catch {
		throw new HttpError(400, 'Invalid item id');
	}
	return (await sourceForCalendarId(calendarId)).source;
}

export async function patchItem(
	id: string,
	patch: ServerItemPatch
): Promise<CalendarItem> {
	const source = await sourceForItem(id);
	let targetCalendar: Calendar | undefined;
	if (patch.calendarId) {
		const target = await sourceForCalendarId(patch.calendarId);
		if (target.source.id !== source.id) {
			throw new HttpError(
				400,
				'Items can only be moved within the same source'
			);
		}
		if (target.calendar.readOnly) {
			throw new HttpError(403, 'Target calendar is read-only');
		}
		targetCalendar = target.calendar;
	}
	const result =
		source.provider === 'caldav'
			? await patchCaldavItem(source, id, patch, targetCalendar)
			: await patchGoogleItem(source, id, patch, targetCalendar);
	providerCache.invalidate();
	return result;
}

export async function deleteItem(
	id: string,
	etag?: string | null
): Promise<void> {
	const source = await sourceForItem(id);
	if (source.provider === 'caldav') await deleteCaldavItem(source, id, etag);
	else await deleteGoogleItem(source, id, etag);
	providerCache.invalidate();
}

export async function createItem(
	calendarId: string,
	draft: Partial<CalendarItem> & { title: string; kind: 'event' | 'task' }
): Promise<CalendarItem> {
	const { source } = await sourceForCalendarId(calendarId);
	const item =
		source.provider === 'caldav'
			? await createCaldavItem(source, calendarId, draft)
			: await createGoogleItem(source, calendarId, draft);
	providerCache.invalidate();
	return item;
}

export function clearCalendarCachesForTests(): void {
	providerCache.invalidate();
}
