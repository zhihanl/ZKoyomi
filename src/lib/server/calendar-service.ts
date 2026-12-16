import { Temporal } from 'temporal-polyfill';
import type {
	Calendar,
	CalendarItem,
	Source,
	ItemDelete,
	ItemSource
} from '../calendar/types.js';
import {
	createCaldavItem,
	deleteCaldavItem,
	fetchCaldavItems,
	fetchCaldavItemSource,
	fetchCaldavTasks,
	listCaldavCalendars,
	patchCaldavItem,
	searchCaldavItems
} from './providers/caldav/index.js';
import { HttpError } from './errors.js';
import {
	createGoogleItem,
	deleteGoogleItem,
	fetchGoogleItems,
	fetchGoogleItemSource,
	listGoogleCalendars,
	patchGoogleItem,
	searchGoogleItems
} from './providers/google.js';
import { providerCache } from './cache.js';
import {
	COMPLETED_PAGE_SIZE,
	MAX_COMPLETED_PAGE_SIZE,
	RECENT_COMPLETED_DAYS,
	compareCompletion,
	completionKey,
	isBeforeCursor,
	isCompletedTask
} from '../calendar/tasks/history.js';
import type { TaskWindow } from './ical/parse.js';
import {
	getSources,
	getSourceGeneration,
	type ServerSource
} from './sources.js';
import type { ServerItemPatch } from './validation.js';
import { createLogger, describeError, elapsed } from './log.js';

const log = createLogger('Calendar');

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

async function discoverCalendars(source: ServerSource): Promise<Calendar[]> {
	return source.provider === 'caldav'
		? listCaldavCalendars(source)
		: listGoogleCalendars(source);
}

export async function getSourceCalendars(
	sourceId: string
): Promise<{ id: string; name: string; color: string; enabled: boolean }[]> {
	const generation = getSourceGeneration();
	const source = (await getSources()).find((entry) => entry.id === sourceId);
	if (!source) throw new HttpError(404, 'Connection not found');
	const calendars = await discoverCalendars(source);
	if (generation !== getSourceGeneration())
		throw new HttpError(
			409,
			'Connections changed while loading calendars. Refresh and retry.',
			true
		);
	const disabled = new Set(source.disabledCalendarIds ?? []);
	return calendars.map(({ id, name, color }) => ({
		id,
		name,
		color,
		enabled: !disabled.has(id)
	}));
}

async function loadCalendars(): Promise<CalendarListResponse> {
	const generation = getSourceGeneration();
	const startedAt = Date.now();
	const sources = await getSources();
	log.debug('Discovering calendars', {
		sources: sources.map((source) => `${source.id}(${source.provider})`)
	});
	const calendars = (
		await Promise.all(
			sources.map(async (source) => {
				const disabled = new Set(source.disabledCalendarIds ?? []);
				const discovered = await discoverCalendars(source);
				const enabled = discovered.filter(
					(calendar) => !disabled.has(calendar.id)
				);
				log.debug('Discovered calendars', {
					source: source.id,
					total: discovered.length,
					enabled: enabled.length
				});
				return enabled;
			})
		)
	).flat();
	if (generation !== getSourceGeneration())
		throw new HttpError(
			409,
			'Connections changed while loading calendars. Refresh and retry.',
			true
		);
	log.debug('Calendar list ready', {
		calendars: calendars.length,
		duration: elapsed(startedAt)
	});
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
	const startedAt = Date.now();
	const calendarList = await getCalendarList();
	const sources = await getSources();
	const calendars = calendarList.calendars;
	log.debug('Loading items', {
		from: normalizedFrom,
		to: normalizedTo,
		calendars: calendars.length
	});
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
			try {
				return await providerCache.get(cacheKey, () =>
					source.provider === 'caldav'
						? fetchCaldavItems(source, calendar, normalizedFrom, normalizedTo)
						: fetchGoogleItems(source, calendar, normalizedFrom, normalizedTo)
				);
			} catch (error) {
				log.error('Loading items failed', {
					source: source.id,
					provider: source.provider,
					calendar: calendar.id,
					from: normalizedFrom,
					to: normalizedTo,
					...describeError(error)
				});
				throw error;
			}
		})
	);
	if (generation !== getSourceGeneration())
		throw new HttpError(
			409,
			'Connections changed while loading items. Refresh and retry.',
			true
		);
	const items = results.flat();
	log.debug('Loaded items', {
		from: normalizedFrom,
		to: normalizedTo,
		items: items.length,
		duration: elapsed(startedAt)
	});
	return items;
}

export const SEARCH_RESULT_LIMIT = 50;
export const MAX_SEARCH_QUERY_LENGTH = 200;

export interface SearchResult {
	items: CalendarItem[];
	/** Whether more matches exist beyond `items`. */
	truncated: boolean;
	/** Names of calendars whose provider rejected the search. */
	failedCalendars: string[];
}

/** Parses and normalizes the `q` search parameter. */
export function parseSearchQuery(params: URLSearchParams): string {
	const query = params.get('q')?.trim() ?? '';
	if (!query) throw new HttpError(400, 'Query parameter "q" is required');
	if (query.length > MAX_SEARCH_QUERY_LENGTH)
		throw new HttpError(
			400,
			`Query parameter "q" must be at most ${MAX_SEARCH_QUERY_LENGTH} characters`
		);
	return query;
}

function searchStart(item: CalendarItem): Temporal.Instant | null {
	if (item.start === null) return null;
	return item.start instanceof Temporal.PlainDate
		? item.start.toZonedDateTime('UTC').toInstant()
		: item.start.toInstant();
}

/** Undated tasks first by title, then dated entries newest first. */
export function compareSearchResults(a: CalendarItem, b: CalendarItem): number {
	const aStart = searchStart(a);
	const bStart = searchStart(b);
	if (aStart === null || bStart === null) {
		if (aStart !== null) return 1;
		if (bStart !== null) return -1;
	} else {
		const byStart = Temporal.Instant.compare(bStart, aStart);
		if (byStart !== 0) return byStart;
	}
	return a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
}

/**
 * Searches every enabled calendar for entries whose title contains `query`,
 * case-insensitively. Each recurring series appears once. Provider failures
 * for individual calendars are reported instead of failing the search.
 */
export async function searchItems(
	query: string,
	now: Temporal.Instant = Temporal.Now.instant(),
	limit = SEARCH_RESULT_LIMIT
): Promise<SearchResult> {
	const generation = getSourceGeneration();
	const needle = query.toLocaleLowerCase();
	const nowValue = now.toString();
	const [{ calendars }, sources] = await Promise.all([
		getCalendarList(),
		getSources()
	]);
	const failedCalendars: string[] = [];
	const startedAt = Date.now();
	log.debug('Searching', {
		queryLength: query.length,
		calendars: calendars.length
	});
	const results = await Promise.all(
		calendars.map(async (calendar) => {
			const source = sources.find((entry) => entry.id === calendar.sourceId);
			if (!source) return [];
			try {
				return source.provider === 'caldav'
					? await searchCaldavItems(source, calendar, query, nowValue)
					: await searchGoogleItems(source, calendar, query, nowValue);
			} catch (error) {
				log.warn('Search failed for a calendar; continuing without it', {
					source: source.id,
					provider: source.provider,
					calendar: calendar.id,
					...describeError(error)
				});
				failedCalendars.push(calendar.name);
				return [];
			}
		})
	);
	if (generation !== getSourceGeneration())
		throw new HttpError(
			409,
			'Connections changed while searching. Refresh and retry.',
			true
		);
	const seen = new Set<string>();
	const items = results
		.flat()
		.filter((item) => item.title.toLocaleLowerCase().includes(needle))
		.filter((item) => {
			const key = item.recurrence?.seriesId ?? item.id;
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		})
		.sort(compareSearchResults);
	log.debug('Search finished', {
		matches: items.length,
		returned: Math.min(items.length, limit),
		failedCalendars: failedCalendars.length,
		duration: elapsed(startedAt)
	});
	return {
		items: items.slice(0, limit),
		truncated: items.length > limit,
		failedCalendars: failedCalendars.sort()
	};
}

/**
 * The recurring-task window. It uses UTC day boundaries so the provider cache
 * key changes once a day, and spans every zone's yesterday through tomorrow.
 */
export function taskWindow(now: Temporal.Instant): TaskWindow {
	const today = now.toZonedDateTimeISO('UTC').toPlainDate();
	const at = (date: Temporal.PlainDate) =>
		date.toZonedDateTime('UTC').toInstant().toString();
	return {
		from: at(today.subtract({ days: 2 })),
		to: at(today.add({ days: 4 }))
	};
}

async function loadCalendarTasks(
	source: ServerSource,
	calendar: Calendar,
	window: TaskWindow
): Promise<CalendarItem[]> {
	if (source.provider !== 'caldav' || !calendar.supports.tasks) return [];
	return providerCache.get(
		providerKey(
			source,
			`${getSourceGeneration()}:tasks:${calendar.id}:${window.from}:${window.to}`
		),
		() => fetchCaldavTasks(source, calendar, window)
	);
}

function inWindow(item: CalendarItem, window: TaskWindow): boolean {
	const date = item.task?.due ?? item.task?.start;
	if (!date) return false;
	const instant =
		date instanceof Temporal.PlainDate
			? date.toZonedDateTime('UTC').toInstant()
			: date.toInstant();
	return (
		Temporal.Instant.compare(instant, Temporal.Instant.from(window.from)) >=
			0 &&
		Temporal.Instant.compare(instant, Temporal.Instant.from(window.to)) < 0
	);
}

/**
 * Returns the task snapshot: open tasks and occurrences, plus tasks completed
 * recently or scheduled inside the recurring-task window.
 */
export async function getTasks(
	now: Temporal.Instant = Temporal.Now.instant()
): Promise<CalendarItem[]> {
	const generation = getSourceGeneration();
	const window = taskWindow(now);
	const recent = now.subtract({ hours: RECENT_COMPLETED_DAYS * 24 });
	const startedAt = Date.now();
	const [{ calendars }, sources] = await Promise.all([
		getCalendarList(),
		getSources()
	]);
	log.debug('Loading tasks', { window: `${window.from}/${window.to}` });
	const results = await Promise.all(
		calendars.map((calendar) => {
			const source = sources.find((entry) => entry.id === calendar.sourceId);
			return source ? loadCalendarTasks(source, calendar, window) : [];
		})
	);
	if (generation !== getSourceGeneration())
		throw new HttpError(
			409,
			'Connections changed while loading tasks. Refresh and retry.',
			true
		);
	const tasks = results
		.flat()
		.filter(
			(item) =>
				!isCompletedTask(item) ||
				Temporal.Instant.compare(completionKey(item), recent) >= 0 ||
				inWindow(item, window)
		);
	log.debug('Loaded tasks', {
		tasks: tasks.length,
		duration: elapsed(startedAt)
	});
	return tasks;
}

export interface CompletedTaskQuery {
	calendarId: string;
	before: Temporal.Instant;
	beforeId: string | null;
	limit: number;
}

/** Parses completed-history query parameters. */
export function parseCompletedTaskQuery(
	params: URLSearchParams
): CompletedTaskQuery {
	const calendarId = params.get('calendarId');
	if (!calendarId)
		throw new HttpError(400, 'Query parameter "calendarId" is required');
	const beforeValue = params.get('before');
	if (!beforeValue)
		throw new HttpError(400, 'Query parameter "before" is required');
	let before: Temporal.Instant;
	try {
		before = Temporal.Instant.from(beforeValue);
	} catch {
		throw new HttpError(400, 'Query parameter "before" must be an instant');
	}
	const limitValue = params.get('limit');
	const limit = limitValue === null ? COMPLETED_PAGE_SIZE : Number(limitValue);
	if (!Number.isInteger(limit) || limit < 1 || limit > MAX_COMPLETED_PAGE_SIZE)
		throw new HttpError(
			400,
			`Query parameter "limit" must be an integer from 1 to ${MAX_COMPLETED_PAGE_SIZE}`
		);
	return { calendarId, before, beforeId: params.get('beforeId'), limit };
}

/** Returns one page of a calendar's completed tasks, newest first. */
export async function getCompletedTasks(
	query: CompletedTaskQuery,
	now: Temporal.Instant = Temporal.Now.instant()
): Promise<CalendarItem[]> {
	const { source, calendar } = await sourceForCalendarId(query.calendarId);
	if (!calendar.supports.tasks) throw new HttpError(404, 'Task list not found');
	const tasks = await loadCalendarTasks(source, calendar, taskWindow(now));
	return tasks
		.filter(
			(item) =>
				isCompletedTask(item) &&
				isBeforeCursor(item, query.before, query.beforeId)
		)
		.sort(compareCompletion)
		.slice(0, query.limit);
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

const itemWriteListeners = new Set<() => void>();

/** The provider's stored object for an item; never cached, for debugging only. */
export async function getItemSource(id: string): Promise<ItemSource> {
	const source = await sourceForItem(id);
	log.debug('Reading item source', {
		source: source.id,
		provider: source.provider,
		item: id
	});
	return source.provider === 'caldav'
		? fetchCaldavItemSource(source, id)
		: fetchGoogleItemSource(source, id);
}

/** Runs `listener` after any item is created, changed, or deleted here. */
export function onItemWrite(listener: () => void): () => void {
	itemWriteListeners.add(listener);
	return () => itemWriteListeners.delete(listener);
}

function notifyItemWrite(): void {
	for (const listener of itemWriteListeners) {
		try {
			listener();
		} catch (error) {
			// Listeners must not disturb the write that triggered them.
			log.warn('Item write listener failed', describeError(error));
		}
	}
}

export async function patchItem(
	id: string,
	patch: ServerItemPatch
): Promise<CalendarItem> {
	const source = await sourceForItem(id);
	const startedAt = Date.now();
	if (patch.responseStatus !== undefined && source.provider !== 'google')
		throw new HttpError(
			400,
			'Invitation responses are only supported for Google events'
		);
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
	log.debug('Patching item', {
		source: source.id,
		provider: source.provider,
		item: id,
		fields: Object.keys(patch),
		targetCalendar: targetCalendar?.id
	});
	try {
		const item =
			source.provider === 'caldav'
				? await patchCaldavItem(source, id, patch, targetCalendar)
				: await patchGoogleItem(source, id, patch, targetCalendar);
		log.info('Patched item', {
			source: source.id,
			item: id,
			kind: item.kind,
			duration: elapsed(startedAt)
		});
		return item;
	} catch (error) {
		log.warn('Patching item failed', {
			source: source.id,
			item: id,
			...describeError(error)
		});
		throw error;
	} finally {
		providerCache.invalidate();
		notifyItemWrite();
	}
}

export async function deleteItem(
	id: string,
	etag?: string | null,
	options: ItemDelete = {}
): Promise<void> {
	const source = await sourceForItem(id);
	const startedAt = Date.now();
	log.debug('Deleting item', {
		source: source.id,
		provider: source.provider,
		item: id,
		scope: options.scope
	});
	try {
		if (source.provider === 'caldav')
			await deleteCaldavItem(source, id, etag, options);
		else await deleteGoogleItem(source, id, etag, options);
		log.info('Deleted item', {
			source: source.id,
			item: id,
			duration: elapsed(startedAt)
		});
	} catch (error) {
		log.warn('Deleting item failed', {
			source: source.id,
			item: id,
			...describeError(error)
		});
		throw error;
	} finally {
		providerCache.invalidate();
		notifyItemWrite();
	}
}

export async function createItem(
	calendarId: string,
	draft: Partial<CalendarItem> & { title: string; kind: 'event' | 'task' }
): Promise<CalendarItem> {
	const { source } = await sourceForCalendarId(calendarId);
	const startedAt = Date.now();
	log.debug('Creating item', {
		source: source.id,
		provider: source.provider,
		calendar: calendarId,
		kind: draft.kind,
		allDay: draft.allDay,
		recurring: Boolean(draft.recurrenceRule)
	});
	try {
		const item =
			source.provider === 'caldav'
				? await createCaldavItem(source, calendarId, draft)
				: await createGoogleItem(source, calendarId, draft);
		log.info('Created item', {
			source: source.id,
			calendar: calendarId,
			item: item.id,
			kind: item.kind,
			duration: elapsed(startedAt)
		});
		providerCache.invalidate();
		notifyItemWrite();
		return item;
	} catch (error) {
		log.warn('Creating item failed', {
			source: source.id,
			calendar: calendarId,
			...describeError(error)
		});
		throw error;
	}
}

export function clearCalendarCachesForTests(): void {
	providerCache.invalidate();
}
