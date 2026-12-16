import { DAVClient, type DAVCalendar, type DAVCalendarObject } from 'tsdav';
import { Temporal } from 'temporal-polyfill';
import type {
	Calendar,
	CalendarCapabilities,
	CalendarItem
} from '../../../calendar/types.js';
import { MAX_REMINDER_MINUTES } from '../../../calendar/reminders.js';
import { HttpError } from '../../errors.js';
import { createLogger, elapsed } from '../../log.js';
import { parseCalendarObject, parseTaskObject } from '../../ical/parse.js';
import { getSourceGeneration, type ServerSource } from '../../sources.js';

export interface CaldavHandle {
	client: DAVClient;
	calendars: DAVCalendar[];
}

export const handles = new Map<string, Promise<CaldavHandle>>();
export const calendarRefs = new Map<
	string,
	{ source: ServerSource; calendar: Calendar }
>();
export const caldavRangeCache = new Map<
	string,
	{ version: string; items: CalendarItem[] }
>();
export const caldavTaskCache = new Map<
	string,
	{ version: string; window: string; items: CalendarItem[] }
>();
export const caldavTodoObjectCache = new Map<
	string,
	{ version: string; objects: DAVCalendarObject[] }
>();
let generation = getSourceGeneration();
let epoch = 0;

export const caldavCapabilities: CalendarCapabilities = {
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

export function assertEventFieldWritable(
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

export function currentGeneration(): number {
	if (generation !== getSourceGeneration()) invalidateCaldav();
	return epoch;
}

export function stableId(sourceId: string, href: string): string {
	return `caldav:${sourceId}:${Buffer.from(href).toString('base64url')}`;
}

export function supportedComponents(calendar: DAVCalendar): {
	events: boolean;
	tasks: boolean;
} {
	const components = calendar.components ?? [];
	return {
		events: components.length === 0 || components.includes('VEVENT'),
		tasks: components.includes('VTODO')
	};
}

export function discoveryFailureReason(error: unknown): string {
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

export const log = createLogger('CalDAV');

/** Logs a sanitized failure and converts unknown errors into a safe 502. */
export function failRequest(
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

export async function loadHandle(source: ServerSource): Promise<CaldavHandle> {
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

export function readOnlyFromPrivileges(value: unknown): boolean {
	const text = JSON.stringify(value).toLowerCase();
	return !text.includes('write-content') && !text.includes('write');
}

export function caldavTime(value: string): string {
	return new Date(value).toISOString();
}

export function caldavTimeRangeValue(isoTime: string): string {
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

export function paddedInstant(
	value: CalendarItem['start'],
	days: number
): string {
	if (value === null)
		return Temporal.Now.instant()
			.add({ hours: days * 24 })
			.toString();
	if (value instanceof Temporal.PlainDate) {
		return value.add({ days }).toZonedDateTime('UTC').toInstant().toString();
	}
	return value.add({ days }).toInstant().toString();
}

export async function calendarVersion(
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

export function parseWrittenObject(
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

export async function findRemoteCalendar(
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

export async function fetchObject(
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
