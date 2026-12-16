import { type DAVCalendar, type DAVCalendarObject } from 'tsdav';
import type {
	Calendar,
	CalendarItem,
	ItemSource
} from '../../../calendar/types.js';
import { decodeItemId } from '../../../calendar/identity.js';
import { HttpError } from '../../errors.js';
import { elapsed } from '../../log.js';
import {
	parseCalendarObject,
	parseSearchObject,
	parseTaskObject,
	type TaskWindow
} from '../../ical/parse.js';
import type { ServerSource } from '../../sources.js';

import {
	type CaldavHandle,
	caldavRangeCache,
	caldavTaskCache,
	caldavTodoObjectCache,
	currentGeneration,
	log,
	failRequest,
	caldavTime,
	caldavTimeRangeValue,
	calendarVersion,
	findRemoteCalendar,
	fetchObject
} from './shared.js';

async function loadTodoObjects(
	handle: CaldavHandle,
	actual: DAVCalendar,
	calendar: Calendar,
	version: string,
	startedAt: number
): Promise<DAVCalendarObject[]> {
	const cached = caldavTodoObjectCache.get(calendar.id);
	if (cached?.version === version) return cached.objects;
	const objects = await handle.client.fetchCalendarObjects({
		calendar: actual,
		filters: [
			{
				'comp-filter': {
					_attributes: { name: 'VCALENDAR' },
					'comp-filter': { _attributes: { name: 'VTODO' } }
				}
			}
		]
	});
	if (startedAt === currentGeneration())
		caldavTodoObjectCache.set(calendar.id, { version, objects });
	return objects;
}

export async function fetchCaldavItems(
	source: ServerSource,
	calendar: Calendar,
	from: string,
	to: string
): Promise<CalendarItem[]> {
	const startedAt = currentGeneration();
	const startedMs = Date.now();
	const details = { source: source.id, calendar: calendar.id, from, to };
	try {
		const { handle, actual, version } = await calendarVersion(source, calendar);
		const cacheKey = `${calendar.id}:${from}:${to}`;
		const cached = caldavRangeCache.get(cacheKey);
		if (cached?.version === version) {
			log.debug('Range unchanged on server; reusing parsed items', {
				...details,
				items: cached.items.length
			});
			return cached.items;
		}
		const timeRange = { start: caldavTime(from), end: caldavTime(to) };
		log.debug('Fetching range', {
			...details,
			components: [
				...(calendar.supports.events ? ['VEVENT'] : []),
				...(calendar.supports.tasks ? ['VTODO'] : [])
			]
		});
		const [events, todos] = await Promise.all([
			calendar.supports.events
				? handle.client.fetchCalendarObjects({
						calendar: actual,
						filters: [
							{
								'comp-filter': {
									_attributes: { name: 'VCALENDAR' },
									'comp-filter': {
										_attributes: { name: 'VEVENT' },
										'time-range': {
											_attributes: {
												start: caldavTimeRangeValue(timeRange.start),
												end: caldavTimeRangeValue(timeRange.end)
											}
										}
									}
								}
							}
						],
						timeRange,
						expand: false
					})
				: Promise.resolve([]),
			calendar.supports.tasks
				? loadTodoObjects(handle, actual, calendar, version, startedAt)
				: Promise.resolve([])
		]);
		const objects = [
			...new Map(
				[...events, ...todos].map((object) => [object.url, object] as const)
			).values()
		];
		const items = objects.flatMap((object) =>
			object.data
				? parseCalendarObject(
						String(object.data),
						calendar,
						source,
						object.url,
						object.etag ?? null,
						from,
						to
					)
				: []
		);
		if (startedAt === currentGeneration())
			caldavRangeCache.set(cacheKey, { version, items });
		log.debug('Fetched range', {
			...details,
			objects: objects.length,
			items: items.length,
			duration: elapsed(startedMs)
		});
		return items;
	} catch (error) {
		failRequest('Fetching items', source, error, {
			calendar: calendar.id,
			from,
			to,
			duration: elapsed(startedMs)
		});
	}
}

/**
 * Finds every object in a calendar whose SUMMARY contains `query`, matched
 * case-insensitively without a time range. Series are collapsed to one item.
 */
export async function searchCaldavItems(
	source: ServerSource,
	calendar: Calendar,
	query: string,
	now: string
): Promise<CalendarItem[]> {
	const { handle, actual } = await calendarVersion(source, calendar);
	const componentNames = [
		...(calendar.supports.events ? ['VEVENT'] : []),
		...(calendar.supports.tasks ? ['VTODO'] : [])
	];
	const responses = await Promise.all(
		componentNames.map((component) =>
			handle.client.fetchCalendarObjects({
				calendar: actual,
				filters: [
					{
						'comp-filter': {
							_attributes: { name: 'VCALENDAR' },
							'comp-filter': {
								_attributes: { name: component },
								'prop-filter': {
									_attributes: { name: 'SUMMARY' },
									'text-match': {
										_attributes: { collation: 'i;unicode-casemap' },
										_text: query
									}
								}
							}
						}
					}
				]
			})
		)
	);
	const objects = [
		...new Map(
			responses.flat().map((object) => [object.url, object] as const)
		).values()
	];
	return objects.flatMap((object) =>
		object.data
			? parseSearchObject(
					String(object.data),
					calendar,
					source,
					object.url,
					object.etag ?? null,
					now
				)
			: []
	);
}

export async function fetchCaldavTasks(
	source: ServerSource,
	calendar: Calendar,
	window: TaskWindow
): Promise<CalendarItem[]> {
	if (!calendar.supports.tasks) return [];
	const startedAt = currentGeneration();
	const startedMs = Date.now();
	const windowKey = `${window.from}/${window.to}`;
	const details = {
		source: source.id,
		calendar: calendar.id,
		window: windowKey
	};
	try {
		const { handle, actual, version } = await calendarVersion(source, calendar);
		const cached = caldavTaskCache.get(calendar.id);
		if (cached?.version === version && cached.window === windowKey) {
			log.debug('Tasks unchanged on server; reusing parsed items', {
				...details,
				items: cached.items.length
			});
			return cached.items;
		}
		log.debug('Fetching tasks', details);
		const objects = await loadTodoObjects(
			handle,
			actual,
			calendar,
			version,
			startedAt
		);
		const items = objects.flatMap((object) =>
			object.data
				? parseTaskObject(
						String(object.data),
						calendar,
						source,
						object.url,
						object.etag ?? null,
						window
					)
				: []
		);
		if (startedAt === currentGeneration())
			caldavTaskCache.set(calendar.id, { version, window: windowKey, items });
		log.debug('Fetched tasks', {
			...details,
			objects: objects.length,
			items: items.length,
			duration: elapsed(startedMs)
		});
		return items;
	} catch (error) {
		failRequest('Fetching tasks', source, error, {
			calendar: calendar.id,
			duration: elapsed(startedMs)
		});
	}
}

export async function fetchCaldavItemSource(
	source: ServerSource,
	id: string
): Promise<ItemSource> {
	currentGeneration();
	const locator = decodeItemId(id);
	if (typeof locator.objectRef === 'string')
		throw new HttpError(400, 'Invalid CalDAV item locator');
	const startedMs = Date.now();
	try {
		const { handle, calendar } = await findRemoteCalendar(
			source,
			locator.calendarId
		);
		const object = await fetchObject(handle, calendar, locator.objectRef.href);
		return {
			provider: 'caldav',
			contentType: 'text/calendar',
			href: object.url,
			etag: object.etag ?? null,
			data: String(object.data)
		};
	} catch (error) {
		if (error instanceof HttpError) throw error;
		failRequest('Reading item source', source, error, {
			calendar: locator.calendarId,
			duration: elapsed(startedMs)
		});
	}
}
