import { randomUUID } from 'node:crypto';
import ICAL from 'ical.js';
import {
	DAVClient,
	DAVNamespace,
	getDAVAttribute,
	type DAVCalendar,
	type DAVCalendarObject
} from 'tsdav';
import { Temporal } from 'temporal-polyfill';
import type {
	Calendar,
	CalendarCapabilities,
	CalendarItem,
	ItemDelete,
	ItemSource
} from '../../calendar/types.js';
import { decodeItemId } from '../../calendar/identity.js';
import { detachesOccurrence } from '../../calendar/recurrence.js';
import { MAX_REMINDER_MINUTES } from '../../calendar/reminders.js';
import { HttpError, providerHttpError } from '../errors.js';
import { createLogger, elapsed } from '../log.js';
import {
	parseCalendarObject,
	parseSearchObject,
	parseTaskObject,
	type TaskWindow
} from '../ical/parse.js';
import {
	createCalendarObject,
	detachCalendarOccurrence,
	deleteCalendarSeries,
	patchCalendarObject
} from '../ical/write.js';
import { getSourceGeneration, type ServerSource } from '../sources.js';
import type { ServerItemPatch } from '../validation.js';

interface CaldavHandle {
	client: DAVClient;
	calendars: DAVCalendar[];
}

const handles = new Map<string, Promise<CaldavHandle>>();
const calendarRefs = new Map<
	string,
	{ source: ServerSource; calendar: Calendar }
>();
const caldavRangeCache = new Map<
	string,
	{ version: string; items: CalendarItem[] }
>();
const caldavTaskCache = new Map<
	string,
	{ version: string; window: string; items: CalendarItem[] }
>();
const caldavTodoObjectCache = new Map<
	string,
	{ version: string; objects: DAVCalendarObject[] }
>();
let generation = getSourceGeneration();
let epoch = 0;

const caldavCapabilities: CalendarCapabilities = {
	location: 'read-write',
	description: 'read-write',
	timeZone: 'read-only',
	recurrence: 'read-write',
	reminders: 'read-write',
	reminderLimitMinutes: MAX_REMINDER_MINUTES,
	availability: 'unsupported',
	visibility: 'unsupported',
	participants: 'unsupported',
	participantNotifications: 'uncontrolled'
};

function assertEventFieldWritable(
	calendar: Calendar,
	kind: CalendarItem['kind'],
	field: 'availability' | 'visibility'
): void {
	if (kind !== 'event' || calendar.capabilities?.[field] !== 'read-write') {
		throw new HttpError(
			400,
			`${field === 'availability' ? 'Availability' : 'Visibility'} is not writable on this calendar`
		);
	}
}

export function invalidateCaldav(): void {
	handles.clear();
	calendarRefs.clear();
	caldavRangeCache.clear();
	caldavTaskCache.clear();
	caldavTodoObjectCache.clear();
	generation = getSourceGeneration();
	epoch += 1;
}

function currentGeneration(): number {
	if (generation !== getSourceGeneration()) invalidateCaldav();
	return epoch;
}

function stableId(sourceId: string, href: string): string {
	return `caldav:${sourceId}:${Buffer.from(href).toString('base64url')}`;
}

function supportedComponents(calendar: DAVCalendar): {
	events: boolean;
	tasks: boolean;
} {
	const components = calendar.components ?? [];
	return {
		events: components.length === 0 || components.includes('VEVENT'),
		tasks: components.includes('VTODO')
	};
}

function discoveryFailureReason(error: unknown): string {
	if (error instanceof HttpError) return error.message;
	if (!(error instanceof Error)) return 'unknown error';
	if (error.message.startsWith('Invalid credentials:'))
		return 'authentication rejected';
	if (error.message === 'cannot find principalUrl')
		return 'principal discovery failed';
	if (error.message === 'cannot find homeUrl')
		return 'calendar home discovery failed';
	const cause = error.cause;
	if (cause && typeof cause === 'object' && 'code' in cause) {
		const code = cause.code;
		if (
			typeof code === 'string' &&
			[
				'ECONNREFUSED',
				'ECONNRESET',
				'ENOTFOUND',
				'ETIMEDOUT',
				'EHOSTUNREACH',
				'ENETUNREACH'
			].includes(code)
		)
			return `network error ${code}`;
	}
	return 'provider or network error';
}

const log = createLogger('CalDAV');

/** Logs a sanitized failure and converts unknown errors into a safe 502. */
function failRequest(
	operation: string,
	source: ServerSource,
	error: unknown,
	details: Record<string, unknown> = {}
): never {
	log.error(`${operation} failed`, {
		source: source.id,
		...details,
		reason: discoveryFailureReason(error)
	});
	if (error instanceof HttpError) throw error;
	throw new HttpError(502, `${operation} failed for ${source.name}`);
}

async function loadHandle(source: ServerSource): Promise<CaldavHandle> {
	currentGeneration();
	let handlePromise = handles.get(source.id);
	if (!handlePromise) {
		const startedAt = Date.now();
		log.debug('Connecting', {
			source: source.id,
			authMethod:
				source.authMethod ?? (source.accessToken ? 'Bearer' : 'Basic'),
			configuredCalendars: source.calendars?.length ?? 'discover'
		});
		handlePromise = (async () => {
			const client = new DAVClient({
				serverUrl: source.url!,
				credentials: {
					username: source.username,
					password: source.password,
					accessToken: source.accessToken
				},
				authMethod:
					source.authMethod ?? (source.accessToken ? 'Bearer' : 'Basic')
			});
			const authMethod =
				source.authMethod ?? (source.accessToken ? 'Bearer' : 'Basic');
			const credentials =
				source.username || source.password
					? `${source.username ?? ''}:${source.password ?? ''}`
					: '';
			if (!source.calendars || authMethod === 'Digest') {
				await client.login({ loadCollections: false, loadObjects: false });
			} else if (authMethod === 'Bearer' && source.accessToken) {
				client.authHeaders = { authorization: `Bearer ${source.accessToken}` };
			} else if (credentials) {
				client.authHeaders = {
					authorization: `Basic ${Buffer.from(credentials).toString('base64')}`
				};
			}
			const account = {
				accountType: 'caldav' as const,
				serverUrl: source.url!,
				credentials: {
					username: source.username,
					password: source.password,
					accessToken: source.accessToken
				}
			};
			if (source.calendars) client.account = account;
			const calendars: DAVCalendar[] = source.calendars
				? source.calendars.map((calendar) => ({
						url: new URL(calendar.url, source.url).toString(),
						displayName: calendar.name,
						components: calendar.components ?? [],
						calendarColor: calendar.color
					}))
				: await client.fetchCalendars({
						projectedProps: {
							displayname: true,
							resourcetype: true,
							supportedCalendarComponentSet: true,
							calendarColor: true,
							ctag: true,
							syncToken: true
						}
					});
			return { client, calendars };
		})();
		handles.set(source.id, handlePromise);
		handlePromise.then(
			(handle) =>
				log.debug('Connected', {
					source: source.id,
					calendars: handle.calendars.length,
					duration: elapsed(startedAt)
				}),
			(error: unknown) => {
				log.warn('Connecting failed', {
					source: source.id,
					reason: discoveryFailureReason(error),
					duration: elapsed(startedAt)
				});
				if (handles.get(source.id) === handlePromise) handles.delete(source.id);
			}
		);
	}
	return handlePromise;
}

function readOnlyFromPrivileges(value: unknown): boolean {
	const text = JSON.stringify(value).toLowerCase();
	return !text.includes('write-content') && !text.includes('write');
}

async function listSourceCalendars(source: ServerSource): Promise<Calendar[]> {
	const startedAt = currentGeneration();
	const handle = await loadHandle(source);
	const calendars: Calendar[] = [];
	for (const remote of handle.calendars) {
		if (!remote.url) continue;
		const id = stableId(source.id, remote.url);
		let privileges: unknown = null;
		let privilegesResolved = false;
		let privilegeLookupFailed = false;
		try {
			privileges = await handle.client.propfind({
				url: remote.url,
				depth: '0',
				props: {
					'cs:calendar-home-set': {},
					'd:current-user-privilege-set': {
						'd:privilege': [
							{ 'd:read': {} },
							{ 'd:write': {} },
							{ 'd:write-content': {} }
						]
					}
				}
			});
			privilegesResolved = true;
		} catch {
			privilegeLookupFailed = true;
		}
		const configured = source.calendars?.find(
			(candidate) =>
				new URL(
					candidate.url,
					source.url!.endsWith('/') ? source.url : `${source.url}/`
				).toString() === remote.url
		);
		const color =
			configured?.color ??
			(typeof remote.calendarColor === 'string' &&
			/^#[\da-f]{6}$/i.test(remote.calendarColor)
				? remote.calendarColor
				: '#4285f4');
		const calendar: Calendar = {
			id,
			sourceId: source.id,
			name:
				typeof remote.displayName === 'string'
					? remote.displayName
					: (new URL(remote.url).pathname.split('/').filter(Boolean).at(-1) ??
						'Calendar'),
			color,
			readOnly:
				source.calendars?.find(
					(configured) =>
						new URL(
							configured.url,
							source.url!.endsWith('/') ? source.url : `${source.url}/`
						).toString() === remote.url
				)?.readOnly === true ||
				privilegeLookupFailed ||
				!privilegesResolved ||
				readOnlyFromPrivileges(privileges),
			supports: supportedComponents(remote),
			capabilities: caldavCapabilities,
			visible: true
		};
		if (startedAt === currentGeneration())
			calendarRefs.set(id, { source, calendar });
		calendars.push(calendar);
	}
	return calendars;
}

export async function listCaldavCalendars(
	source: ServerSource
): Promise<Calendar[]> {
	const startedAt = Date.now();
	log.debug('Discovering calendars', { source: source.id });
	try {
		const calendars = await listSourceCalendars(source);
		log.debug('Discovered calendars', {
			source: source.id,
			calendars: calendars.length,
			duration: elapsed(startedAt)
		});
		return calendars;
	} catch (error) {
		log.error('Calendar discovery failed', {
			source: source.id,
			reason: discoveryFailureReason(error),
			duration: elapsed(startedAt)
		});
		throw new HttpError(
			502,
			`Unable to list CalDAV calendars for ${source.name}`
		);
	}
}

export async function testCaldavConnection(
	source: ServerSource
): Promise<void> {
	const signal = AbortSignal.timeout(15_000);
	const startedAt = Date.now();
	log.debug('Testing connection', {
		source: source.id,
		authMethod: source.authMethod ?? 'Basic'
	});
	const client = new DAVClient({
		serverUrl: source.url!,
		credentials: {
			username: source.username,
			password: source.password,
			accessToken: source.accessToken
		},
		authMethod: source.authMethod ?? 'Basic',
		fetchOptions: { signal }
	});
	try {
		await client.login({ loadCollections: false, loadObjects: false });
		const calendars = source.calendars
			? source.calendars.map((calendar) => ({
					url: new URL(calendar.url, source.url).toString()
				}))
			: await client.fetchCalendars({ fetchOptions: { signal } });
		if (!calendars.length)
			throw new HttpError(502, 'No CalDAV calendars discovered');
		for (const calendar of calendars) {
			const response = await client.propfind({
				url: calendar.url,
				depth: '0',
				props: { 'd:resourcetype': {} },
				fetchOptions: { signal }
			});
			if (!response.length || response.some((entry) => entry.status >= 400))
				throw new HttpError(502, 'CalDAV discovery failed');
		}
		log.info('Connection test passed', {
			source: source.id,
			calendars: calendars.length,
			duration: elapsed(startedAt)
		});
	} catch (error) {
		log.warn('Connection test failed', {
			source: source.id,
			reason: discoveryFailureReason(error),
			duration: elapsed(startedAt)
		});
		throw new HttpError(
			502,
			'CalDAV connection test failed. Check the URL, authentication, and server availability.'
		);
	}
}

function caldavTime(value: string): string {
	return new Date(value).toISOString();
}

function caldavTimeRangeValue(isoTime: string): string {
	return isoTime
		.replaceAll('-', '')
		.replaceAll(':', '')
		.replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Fetches every VTODO in a collection without a `time-range` filter, cached
 * per collection version. Grid ranges deliberately avoid server-side VTODO
 * time-range matching: sabre/dav (Nextcloud, Baikal) only tests a recurring
 * task's master DTSTART/DUE, so later occurrences never match. Recurrence is
 * expanded and range-filtered locally instead.
 */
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

function paddedInstant(value: CalendarItem['start'], days: number): string {
	if (value === null)
		return Temporal.Now.instant()
			.add({ hours: days * 24 })
			.toString();
	if (value instanceof Temporal.PlainDate) {
		return value.add({ days }).toZonedDateTime('UTC').toInstant().toString();
	}
	return value.add({ days }).toInstant().toString();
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

async function calendarVersion(
	source: ServerSource,
	calendar: Calendar
): Promise<{ handle: CaldavHandle; actual: DAVCalendar; version: string }> {
	const reference = calendarRefs.get(calendar.id);
	const handle = await loadHandle(source);
	const remote = reference
		? handle.calendars.find(
				(candidate) =>
					stableId(source.id, candidate.url) === reference.calendar.id
			)
		: undefined;
	const actual =
		remote ??
		handle.calendars.find(
			(candidate) => stableId(source.id, candidate.url) === calendar.id
		);
	if (!actual) throw new HttpError(404, 'CalDAV calendar not found');
	const versionResponse = await handle.client.propfind({
		url: actual.url,
		depth: '0',
		props: {
			'cs:getctag': {},
			'd:sync-token': {}
		}
	});
	const version = JSON.stringify(versionResponse[0]?.props ?? versionResponse);
	return { handle, actual, version };
}

/**
 * Fetches every VTODO in a calendar without a time range. Results are cached
 * per calendar until the collection version or the occurrence window changes.
 */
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

export async function fetchCaldavSyncSnapshot(
	source: ServerSource,
	calendarId: string
): Promise<DAVCalendarObject[]> {
	const startedAt = currentGeneration();
	if (!calendarRefs.has(calendarId)) await listCaldavCalendars(source);
	const reference = calendarRefs.get(calendarId);
	if (!reference || reference.source.id !== source.id)
		throw new HttpError(404, 'CalDAV calendar not found');
	if (!reference.calendar.supports.tasks)
		throw new HttpError(400, 'Calendar does not support tasks');
	const { handle, calendar } = await findRemoteCalendar(source, calendarId);

	function davText(raw: unknown): string | undefined {
		if (typeof raw === 'string') return raw || undefined;
		if (raw && typeof raw === 'object') {
			if ('_cdata' in raw && typeof raw._cdata === 'string' && raw._cdata)
				return raw._cdata;
			if ('_text' in raw && typeof raw._text === 'string' && raw._text)
				return raw._text;
		}
		return undefined;
	}

	async function collectionVersion(): Promise<string> {
		const responses = await handle.client.propfind({
			url: calendar.url,
			depth: '0',
			props: { 'cs:getctag': {}, 'd:sync-token': {} }
		});
		if (
			responses.length !== 1 ||
			!responses[0].ok ||
			responses[0].status >= 400
		)
			throw new HttpError(502, 'Unable to verify CalDAV sync calendar');
		const props = responses[0].props;
		const value = davText(props?.getctag) ?? davText(props?.syncToken);
		if (!value?.trim())
			throw new HttpError(
				502,
				'CalDAV calendar does not provide a collection version for safe sync'
			);
		return value;
	}

	try {
		const before = await collectionVersion();
		const responses = await handle.client.davRequest({
			url: calendar.url,
			init: {
				method: 'REPORT',
				namespace: 'c',
				headers: { depth: '1' },
				body: {
					'calendar-query': {
						_attributes: getDAVAttribute([
							DAVNamespace.DAV,
							DAVNamespace.CALDAV
						]),
						'd:prop': { 'd:getetag': {}, 'c:calendar-data': {} },
						filter: [
							{
								'comp-filter': {
									_attributes: { name: 'VCALENDAR' },
									'comp-filter': { _attributes: { name: 'VTODO' } }
								}
							}
						]
					}
				}
			}
		});
		if (!responses.length)
			throw new HttpError(502, 'CalDAV sync listing is incomplete');
		const base = new URL(
			calendar.url.endsWith('/') ? calendar.url : `${calendar.url}/`
		);
		const objects: DAVCalendarObject[] = [];
		const ids = new Set<string>();
		for (const response of responses) {
			const raw: unknown = response.raw;
			if (
				!response.ok ||
				response.status >= 400 ||
				!raw ||
				typeof raw !== 'object' ||
				!('multistatus' in raw) ||
				!raw.multistatus ||
				typeof raw.multistatus !== 'object'
			)
				throw new HttpError(502, 'CalDAV sync listing is incomplete');
			if (!('response' in raw.multistatus)) {
				if (responses.length !== 1)
					throw new HttpError(502, 'CalDAV sync listing is incomplete');
				continue;
			}
			const etag = davText(response.props?.getetag);
			const text = davText(response.props?.calendarData);
			if (
				!response.href ||
				!etag ||
				!text ||
				response.propStats?.some((stat) => !stat.ok)
			)
				throw new HttpError(502, 'CalDAV sync listing is incomplete');
			const url = new URL(response.href, base);
			if (
				url.origin !== base.origin ||
				url.username ||
				url.password ||
				url.search ||
				url.hash ||
				!url.pathname.startsWith(base.pathname) ||
				ids.has(url.href)
			)
				throw new HttpError(502, 'CalDAV sync listing has invalid item URLs');
			ids.add(url.href);
			const root = new ICAL.Component(ICAL.parse(text));
			if (
				root.name !== 'vcalendar' ||
				!root.getAllSubcomponents('vtodo').length
			)
				throw new HttpError(
					502,
					'CalDAV sync listing contains an invalid task'
				);
			objects.push({ url: url.href, etag, data: text });
		}
		if (before !== (await collectionVersion()))
			throw new HttpError(
				409,
				'CalDAV calendar changed while loading sync data. Retry.',
				true
			);
		if (startedAt !== currentGeneration())
			throw new HttpError(
				409,
				'Connections changed while loading CalDAV sync data. Retry.',
				true
			);
		return objects;
	} catch (error) {
		if (error instanceof HttpError) throw error;
		log.error('Loading sync snapshot failed', {
			source: source.id,
			calendar: calendarId,
			reason: discoveryFailureReason(error)
		});
		throw new HttpError(502, 'Unable to load CalDAV sync data');
	}
}

/** Parses a written object, including undated tasks outside any range. */
function parseWrittenObject(
	data: string,
	calendar: Calendar,
	source: ServerSource,
	href: string,
	etag: string | null,
	from: string,
	to: string
): CalendarItem[] {
	return [
		...parseCalendarObject(data, calendar, source, href, etag, from, to),
		...parseTaskObject(data, calendar, source, href, etag, { from, to }).filter(
			(item) => item.start === null
		)
	];
}

async function findRemoteCalendar(
	source: ServerSource,
	calendarId: string
): Promise<{
	handle: CaldavHandle;
	calendar: DAVCalendar;
	normalized: Calendar;
}> {
	const handle = await loadHandle(source);
	const remote = handle.calendars.find(
		(candidate) => stableId(source.id, candidate.url) === calendarId
	);
	if (!remote) throw new HttpError(404, 'CalDAV calendar not found');
	const normalized = calendarRefs.get(calendarId)?.calendar ?? {
		id: calendarId,
		sourceId: source.id,
		name: String(remote.displayName ?? 'Calendar'),
		color: '#4285f4',
		readOnly: false,
		supports: supportedComponents(remote),
		capabilities: caldavCapabilities,
		visible: true
	};
	return { handle, calendar: remote, normalized };
}

async function fetchObject(
	handle: CaldavHandle,
	calendar: DAVCalendar,
	href: string
): Promise<DAVCalendarObject> {
	const objects = await handle.client.fetchCalendarObjects({
		calendar,
		objectUrls: [href],
		useMultiGet: true
	});
	const object =
		objects.find((candidate) => candidate.url === href) ?? objects[0];
	if (!object?.data) throw new HttpError(404, 'Calendar item not found');
	return object;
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

export async function patchCaldavItem(
	source: ServerSource,
	id: string,
	patch: ServerItemPatch,
	targetCalendar?: Calendar
): Promise<CalendarItem> {
	const locator = decodeItemId(id);
	if (typeof locator.objectRef === 'string')
		throw new HttpError(400, 'Invalid CalDAV item locator');
	const objectRef = locator.objectRef;
	const { handle, calendar, normalized } = await findRemoteCalendar(
		source,
		locator.calendarId
	);
	if (normalized.readOnly) throw new HttpError(403, 'Calendar is read-only');
	const object = await fetchObject(handle, calendar, locator.objectRef.href);
	if (patch.etag && object.etag && patch.etag !== object.etag)
		throw new HttpError(409, 'Item changed on provider', true);
	if (patch.confirmRecurrenceChange && object.etag && !patch.etag)
		throw new HttpError(
			409,
			'Reload the item before confirming a recurrence change',
			true
		);
	const root = new ICAL.Component(ICAL.parse(String(object.data)));
	const component = root.getAllSubcomponents().find((entry) => {
		const uid = entry.getFirstPropertyValue('uid');
		return uid === objectRef.uid && !entry.hasProperty('recurrence-id');
	});
	if (!component) throw new HttpError(404, 'Calendar item not found');
	if (
		targetCalendar &&
		((component.name === 'vevent' && !targetCalendar.supports.events) ||
			(component.name === 'vtodo' && !targetCalendar.supports.tasks))
	)
		throw new HttpError(400, 'Target calendar does not support this item type');
	if (patch.availability !== undefined)
		assertEventFieldWritable(
			normalized,
			component.name === 'vevent' ? 'event' : 'task',
			'availability'
		);
	if (patch.timeZone !== undefined)
		throw new HttpError(
			400,
			'Time zone changes are not writable on CalDAV calendars'
		);
	if (patch.participants !== undefined)
		throw new HttpError(
			400,
			'Participants are not writable on CalDAV calendars'
		);
	if (patch.visibility !== undefined)
		assertEventFieldWritable(
			normalized,
			component.name === 'vevent' ? 'event' : 'task',
			'visibility'
		);
	if (patch.start === null || patch.end === null) {
		if (component.name !== 'vtodo')
			throw new HttpError(400, 'Only tasks can remove their dates');
		if (
			(component.hasProperty('rrule') || component.hasProperty('rdate')) &&
			!(locator.recurrenceId && detachesOccurrence(patch)) &&
			patch.recurrenceRule !== null &&
			patch.recurrence !== null
		)
			throw new HttpError(400, 'Recurring tasks cannot remove their dates');
	}
	if (locator.recurrenceId && detachesOccurrence(patch)) {
		if (object.etag && !patch.etag)
			throw new HttpError(
				409,
				'Reload the occurrence before detaching it',
				true
			);
		const destination =
			targetCalendar && targetCalendar.id !== normalized.id
				? await findRemoteCalendar(source, targetCalendar.id)
				: { calendar, normalized };
		const uid = randomUUID();
		const filename = `${uid}.ics`;
		const href = new URL(filename, destination.calendar.url).toString();
		const detached = detachCalendarOccurrence(
			String(object.data),
			objectRef.uid,
			patch,
			locator.recurrenceId,
			uid
		);
		const [item] = parseWrittenObject(
			detached.standalone,
			destination.normalized,
			source,
			href,
			null,
			'0001-01-01T00:00:00Z',
			'9999-12-31T23:59:59Z'
		);
		if (!item)
			throw new HttpError(502, 'Unable to read the detached occurrence');
		let created: Response;
		try {
			created = await handle.client.createCalendarObject({
				calendar: destination.calendar,
				iCalString: detached.standalone,
				filename
			});
		} catch {
			invalidateCaldav();
			throw new HttpError(
				502,
				'Creating the independent copy could not be confirmed. The original occurrence was not excluded. Refresh before retrying.'
			);
		}
		if (created.status >= 500) {
			invalidateCaldav();
			throw new HttpError(
				502,
				'Creating the independent copy could not be confirmed. The original occurrence was not excluded. Refresh before retrying.'
			);
		}
		if (!created.ok) throw providerHttpError(created.status);
		invalidateCaldav();
		let response: Response;
		try {
			response = await handle.client.updateObject({
				url: object.url,
				data: detached.series,
				etag: patch.etag ?? object.etag,
				headers: object.etag ? { 'If-Match': object.etag } : undefined
			});
		} catch {
			throw new HttpError(
				502,
				'An independent copy was created, but excluding the original occurrence could not be confirmed. Refresh before retrying.'
			);
		}
		if (!response.ok) {
			if (response.status >= 500)
				throw new HttpError(
					502,
					'An independent copy was created, but excluding the original occurrence could not be confirmed. Refresh before retrying.'
				);
			try {
				const cleanup = await handle.client.deleteObject({
					url: href,
					etag: created.headers.get('etag') ?? undefined
				});
				if (!cleanup.ok) throw providerHttpError(cleanup.status);
			} catch {
				throw new HttpError(
					502,
					'The occurrence could not be excluded, and its independent copy could not be removed. Refresh before retrying.'
				);
			}
			throw providerHttpError(response.status);
		}
		return { ...item, etag: created.headers.get('etag') };
	}
	const updatedData = patchCalendarObject(
		String(object.data),
		objectRef.uid,
		patch,
		locator.recurrenceId
	);
	if (targetCalendar && targetCalendar.id !== normalized.id) {
		const destination = handle.calendars.find(
			(entry) => stableId(source.id, entry.url) === targetCalendar.id
		);
		if (!destination) throw new HttpError(404, 'Target calendar not found');
		const filename = new URL(object.url).pathname
			.split('/')
			.filter(Boolean)
			.at(-1);
		if (!filename)
			throw new HttpError(502, 'CalDAV object URL has no filename');
		const created = await handle.client.createCalendarObject({
			calendar: destination,
			iCalString: updatedData,
			filename
		});
		if (!created.ok) throw providerHttpError(created.status);
		const deleted = await handle.client.deleteObject({
			url: object.url,
			etag: patch.etag ?? object.etag
		});
		if (!deleted.ok) {
			try {
				await handle.client.deleteObject({
					url: new URL(filename, destination.url).toString()
				});
			} catch {
				// Leave cleanup to the provider when the destination cannot be removed.
			}
			throw providerHttpError(deleted.status);
		}
		const destinationHref = new URL(filename, destination.url).toString();
		const items = parseWrittenObject(
			updatedData,
			targetCalendar,
			source,
			destinationHref,
			created.headers.get('etag'),
			new Date(Date.now() - 366 * 86400000).toISOString(),
			new Date(Date.now() + 366 * 86400000).toISOString()
		);
		return (
			items.find(
				(item) => item.recurrence?.recurrenceId === locator.recurrenceId
			) ?? items[0]
		);
	}
	const response = await handle.client.updateObject({
		url: object.url,
		data: updatedData,
		etag: patch.etag ?? undefined,
		headers: patch.etag ? { 'If-Match': patch.etag } : undefined
	});
	if (!response.ok) throw providerHttpError(response.status);
	const items = parseWrittenObject(
		updatedData,
		normalized,
		source,
		object.url,
		response.headers.get('etag') ?? object.etag ?? null,
		new Date(Date.now() - 366 * 86400000).toISOString(),
		new Date(Date.now() + 366 * 86400000).toISOString()
	);
	return items.find((item) => item.id === id) ?? items[0];
}

export async function deleteCaldavItem(
	source: ServerSource,
	id: string,
	etag?: string | null,
	options: ItemDelete = {}
): Promise<void> {
	const locator = decodeItemId(id);
	if (typeof locator.objectRef === 'string')
		throw new HttpError(400, 'Invalid CalDAV item locator');
	const objectRef = locator.objectRef;
	const { handle, calendar, normalized } = await findRemoteCalendar(
		source,
		locator.calendarId
	);
	if (normalized.readOnly) throw new HttpError(403, 'Calendar is read-only');
	const object = await fetchObject(handle, calendar, objectRef.href);
	if (etag && object.etag && etag !== object.etag)
		throw new HttpError(409, 'Item changed on provider', true);
	if (options.scope || locator.recurrenceId) {
		const updatedData = deleteCalendarSeries(
			String(object.data),
			objectRef.uid,
			options.scope ?? 'occurrence',
			locator.recurrenceId
		);
		const retained = new ICAL.Component(ICAL.parse(updatedData))
			.getAllSubcomponents()
			.some((entry) => entry.name === 'vevent' || entry.name === 'vtodo');
		if (!retained) {
			const response = await handle.client.deleteObject({
				url: object.url,
				etag: etag ?? object.etag,
				headers: etag ? { 'If-Match': etag } : undefined
			});
			if (!response.ok) throw providerHttpError(response.status);
			return;
		}
		const response = await handle.client.updateObject({
			url: object.url,
			data: updatedData,
			etag: etag ?? object.etag,
			headers: etag ? { 'If-Match': etag } : undefined
		});
		if (!response.ok) throw providerHttpError(response.status);
		return;
	}
	const response = await handle.client.deleteObject({
		url: object.url,
		etag: etag ?? object.etag,
		headers: etag ? { 'If-Match': etag } : undefined
	});
	if (!response.ok) throw providerHttpError(response.status);
}

export async function createCaldavItem(
	source: ServerSource,
	calendarId: string,
	draft: Partial<CalendarItem> & { title: string; kind: 'event' | 'task' }
): Promise<CalendarItem> {
	const { handle, calendar, normalized } = await findRemoteCalendar(
		source,
		calendarId
	);
	if (normalized.readOnly) throw new HttpError(403, 'Calendar is read-only');
	if (draft.kind === 'event' && !normalized.supports.events)
		throw new HttpError(400, 'Calendar does not support events');
	if (draft.kind === 'task' && !normalized.supports.tasks)
		throw new HttpError(400, 'Calendar does not support tasks');
	if (draft.availability !== undefined)
		assertEventFieldWritable(normalized, draft.kind, 'availability');
	if (draft.visibility !== undefined)
		assertEventFieldWritable(normalized, draft.kind, 'visibility');
	if (
		(!draft.start || !draft.end) &&
		(draft.kind !== 'task' || draft.start || draft.end)
	)
		throw new HttpError(400, 'Draft start and end are required');
	const uid = randomUUID();
	const data = createCalendarObject(draft, uid);
	const filename = `${uid}.ics`;
	const response = await handle.client.createCalendarObject({
		calendar,
		iCalString: data,
		filename
	});
	if (!response.ok) throw providerHttpError(response.status);
	const href = new URL(filename, calendar.url).toString();
	const items = parseWrittenObject(
		data,
		normalized,
		source,
		href,
		response.headers.get('etag'),
		paddedInstant(draft.start ?? null, -1),
		paddedInstant(draft.end ?? null, 1)
	);
	if (!items[0])
		throw new HttpError(502, 'Provider returned an unreadable calendar item');
	return items[0];
}

export function resetCaldavForTests(): void {
	invalidateCaldav();
}
