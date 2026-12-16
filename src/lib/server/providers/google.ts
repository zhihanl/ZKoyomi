import { randomUUID } from 'node:crypto';
import ICAL from 'ical.js';
import { google, type calendar_v3 } from 'googleapis';
import { googleSession, googleCredentialError } from '../google-auth.js';
import { sourceFingerprint, sourceRepository } from '../source-repository.js';
import { Temporal } from 'temporal-polyfill';
import {
	decodeItemId,
	encodeItemId,
	encodeSeriesId
} from '../../calendar/identity.js';
import { correctCalendarItem } from '../../calendar/item.js';
import { detachesOccurrence } from '../../calendar/recurrence.js';
import { GOOGLE_MAX_REMINDER_MINUTES } from '../../calendar/reminders.js';
import type {
	Calendar as NormalizedCalendar,
	CalendarCapabilities,
	CalendarItem,
	EventAvailability,
	EventVisibility,
	ItemDelete,
	ItemSource
} from '../../calendar/types.js';
import { HttpError, providerHttpError } from '../errors.js';
import { createLogger, describeError, elapsed } from '../log.js';
import { getSourceGeneration, type ServerSource } from '../sources.js';
import type { ServerItemPatch } from '../validation.js';
import {
	commonRule,
	replaceRecurrence,
	truncateRecurrence
} from '../ical/recurrence.js';
import { patchCalendarObject } from '../ical/write.js';

type GoogleCalendarApi = ReturnType<typeof google.calendar>;
type GoogleEvent = calendar_v3.Schema$Event;

const calendarRefs = new Map<
	string,
	{
		sourceId: string;
		googleId: string;
		calendar: NormalizedCalendar;
		readOnly: boolean;
	}
>();
const accessRoles = new Map<string, string>();
interface GoogleSyncState {
	token: string;
	events: Map<string, GoogleEvent>;
}
/**
 * Incremental sync state keyed by calendar and the time window the token was
 * issued for: Google scopes a sync token to its original query, so a token
 * from one window never reports events that only fall in another.
 */
const syncStates = new Map<string, GoogleSyncState>();
/** Distinct windows remembered per calendar before the oldest is dropped. */
const MAX_SYNC_WINDOWS_PER_CALENDAR = 8;

function syncStateKey(calendarId: string, from: string, to: string): string {
	return `${calendarId}\u0000${from}\u0000${to}`;
}

function forgetSyncStates(calendarId: string): void {
	const prefix = `${calendarId}\u0000`;
	for (const key of syncStates.keys()) {
		if (key.startsWith(prefix)) syncStates.delete(key);
	}
}

function rememberSyncState(key: string, state: GoogleSyncState): void {
	syncStates.delete(key);
	syncStates.set(key, state);
	const prefix = key.slice(0, key.indexOf('\u0000') + 1);
	const windows = [...syncStates.keys()].filter((entry) =>
		entry.startsWith(prefix)
	);
	for (const stale of windows.slice(
		0,
		Math.max(0, windows.length - MAX_SYNC_WINDOWS_PER_CALENDAR)
	)) {
		syncStates.delete(stale);
	}
}
let clientFactory: ((source: ServerSource) => GoogleCalendarApi) | undefined;
const sessions = new Map<
	string,
	{ fingerprint: string; session: ReturnType<typeof googleSession> }
>();
let generation = getSourceGeneration();
let epoch = 0;

export function invalidateGoogle(): void {
	calendarRefs.clear();
	accessRoles.clear();
	syncStates.clear();
	sessions.clear();
	generation = getSourceGeneration();
	epoch += 1;
}
function currentGeneration(): number {
	if (generation !== getSourceGeneration()) invalidateGoogle();
	return epoch;
}
async function openSession(source: ServerSource) {
	currentGeneration();
	if (clientFactory)
		return { api: clientFactory(source), flush: async () => {} };
	const fingerprint = sourceFingerprint(source);
	let cached = sessions.get(source.id);
	if (!cached || cached.fingerprint !== fingerprint) {
		const session = googleSession(source);
		cached = { fingerprint, session };
		sessions.set(source.id, cached);
		session.catch(() => {
			if (sessions.get(source.id)?.session === session)
				sessions.delete(source.id);
		});
	}
	return cached.session;
}

function stableId(sourceId: string, googleId: string): string {
	return `google:${sourceId}:${Buffer.from(googleId).toString('base64url')}`;
}

function color(value: string | null | undefined): string {
	return value && /^#[\da-f]{6}$/i.test(value) ? value : '#4285f4';
}

function assertGoogleReminderLimit(
	reminders: readonly { minutes: number }[] | null
): true {
	if (
		reminders?.some(
			(reminder) => reminder.minutes > GOOGLE_MAX_REMINDER_MINUTES
		)
	)
		throw new HttpError(
			400,
			'Google reminders cannot be more than 4 weeks before'
		);
	return true;
}

const googleCapabilities: CalendarCapabilities = {
	location: 'read-write',
	description: 'read-write',
	timeZone: 'read-write',
	recurrence: 'read-write',
	reminders: 'read-write',
	reminderLimitMinutes: GOOGLE_MAX_REMINDER_MINUTES,
	availability: 'read-write',
	visibility: 'read-write',
	participants: 'read-write',
	participantNotifications: 'controllable'
};

const log = createLogger('Google');

export async function listGoogleCalendars(
	source: ServerSource
): Promise<NormalizedCalendar[]> {
	const startedAt = currentGeneration();
	const startedMs = Date.now();
	log.debug('Listing calendars', { source: source.id });
	const session = await openSession(source);
	try {
		const entries: calendar_v3.Schema$CalendarListEntry[] = [];
		const tokens = new Set<string>();
		let pageToken: string | undefined;
		do {
			const response = await session.api.calendarList.list({ pageToken });
			entries.push(...(response.data.items ?? []));
			pageToken = response.data.nextPageToken ?? undefined;
			if (pageToken && tokens.has(pageToken))
				throw new HttpError(502, 'Google calendar listing repeated a page');
			if (pageToken) tokens.add(pageToken);
		} while (pageToken);
		log.debug('Listed calendars', {
			source: source.id,
			calendars: entries.length,
			duration: elapsed(startedMs)
		});
		return entries.map((entry) => {
			const googleId = entry.id ?? '';
			const id = stableId(source.id, googleId);
			const readOnly = ['reader', 'freeBusyReader'].includes(
				entry.accessRole ?? ''
			);
			const calendar: NormalizedCalendar = {
				id,
				sourceId: source.id,
				name: entry.summary ?? googleId,
				color: color(entry.backgroundColor),
				readOnly,
				supports: { events: true, tasks: false },
				capabilities: googleCapabilities,
				visible: entry.selected ?? true
			};
			if (startedAt === currentGeneration())
				calendarRefs.set(id, {
					sourceId: source.id,
					googleId,
					calendar,
					readOnly
				});
			if (startedAt === currentGeneration())
				accessRoles.set(id, entry.accessRole ?? 'reader');
			return calendar;
		});
	} catch (error) {
		log.error('Listing calendars failed', {
			source: source.id,
			duration: elapsed(startedMs),
			...describeError(error)
		});
		if (error instanceof HttpError) throw error;
		const credentialError = googleCredentialError(error);
		if (credentialError) throw credentialError;
		throw new HttpError(
			502,
			`Unable to list Google calendars for ${source.name}`
		);
	} finally {
		await session.flush();
	}
}

function temporalDate(
	value: string | null | undefined,
	allDay: boolean,
	timeZone?: string | null
): CalendarItem['start'] | null {
	if (!value) return null;
	if (allDay) return Temporal.PlainDate.from(value.slice(0, 10));
	if (value.includes('[')) return Temporal.ZonedDateTime.from(value);
	return Temporal.Instant.from(value).toZonedDateTimeISO(timeZone || 'UTC');
}

function isReadOnly(event: GoogleEvent, calendarReadOnly: boolean): boolean {
	return (
		calendarReadOnly ||
		(event.organizer?.self !== true && event.guestsCanModify !== true)
	);
}

function eventAvailability(
	value: string | null | undefined
): EventAvailability {
	if (value === undefined || value === null || value === 'opaque')
		return 'busy';
	if (value === 'transparent') return 'free';
	throw new TypeError('Google event transparency is unsupported');
}

function eventVisibility(value: string | null | undefined): EventVisibility {
	if (value === undefined || value === null || value === 'default')
		return 'default';
	if (value === 'public' || value === 'private' || value === 'confidential') {
		return value;
	}
	throw new TypeError('Google event visibility is unsupported');
}

export function googleSyncCalendarIdentity(
	source: ServerSource,
	calendarId: string
): string {
	currentGeneration();
	const reference = calendarRefs.get(calendarId);
	if (!reference || reference.sourceId !== source.id)
		throw new HttpError(404, 'Google calendar not found');
	const role = accessRoles.get(calendarId);
	if (reference.readOnly || (role !== 'owner' && role !== 'writer'))
		throw new HttpError(403, 'Google calendar is not writable');
	if (!reference.googleId || reference.googleId === 'primary')
		throw new HttpError(400, 'Google calendar identity could not be verified');
	return reference.googleId;
}

export const GOOGLE_SYNC_MARKERS = {
	calendar: 'zkoyomiTaskCalendar',
	uid: 'zkoyomiTaskUid',
	occurrence: 'zkoyomiOccurrence'
} as const;

/** Lists every event, including deleted ones, marked for a task calendar. */
export async function listGoogleSyncEvents(
	source: ServerSource,
	calendarId: string,
	taskCalendarIdentity: string
): Promise<GoogleEvent[]> {
	const startedAt = currentGeneration();
	if (!calendarRefs.has(calendarId)) await listGoogleCalendars(source);
	const googleId = googleSyncCalendarIdentity(source, calendarId);
	const session = await openSession(source);
	const startedMs = Date.now();
	try {
		const events: GoogleEvent[] = [];
		const ids = new Set<string>();
		const pageTokens = new Set<string>();
		let pageToken: string | undefined;
		do {
			const response = await session.api.events.list({
				calendarId: googleId,
				singleEvents: false,
				showDeleted: true,
				maxResults: 2500,
				privateExtendedProperty: [
					`${GOOGLE_SYNC_MARKERS.calendar}=${taskCalendarIdentity}`
				],
				pageToken
			});
			for (const event of response.data.items ?? []) {
				if (!event.id || ids.has(event.id))
					throw new HttpError(502, 'Google sync listing has invalid item IDs');
				ids.add(event.id);
				events.push(event);
			}
			pageToken = response.data.nextPageToken ?? undefined;
			if (pageToken && pageTokens.has(pageToken))
				throw new HttpError(502, 'Google sync listing repeated a page');
			if (!pageToken && !response.data.nextSyncToken)
				throw new HttpError(502, 'Google sync listing is incomplete');
			if (pageToken) pageTokens.add(pageToken);
		} while (pageToken);
		if (startedAt !== currentGeneration())
			throw new HttpError(
				409,
				'Connections changed while loading Google sync data. Retry.',
				true
			);
		log.debug('Listed mirrored task events', {
			source: source.id,
			calendar: calendarId,
			events: events.length,
			pages: pageTokens.size + 1,
			duration: elapsed(startedMs)
		});
		return events;
	} catch (error) {
		log.error('Listing mirrored task events failed', {
			source: source.id,
			calendar: calendarId,
			duration: elapsed(startedMs),
			...describeError(error)
		});
		if (error instanceof HttpError) throw error;
		const credentialError = googleCredentialError(error);
		if (credentialError) throw credentialError;
		throw new HttpError(502, 'Unable to load Google sync data');
	} finally {
		await session.flush();
	}
}

export type GoogleSyncEventFields = Required<
	Pick<
		GoogleEvent,
		'summary' | 'description' | 'location' | 'start' | 'end' | 'reminders'
	>
>;

export type GoogleSyncWrite =
	| {
			action: 'create' | 'update';
			id: string;
			markers: { calendar: string; uid: string; occurrence: string };
			fields: GoogleSyncEventFields;
	  }
	| { action: 'delete'; id: string };

function replacedTime(
	value: calendar_v3.Schema$EventDateTime
): calendar_v3.Schema$EventDateTime {
	return {
		date: value.date ?? null,
		dateTime: value.dateTime ?? null,
		timeZone: value.timeZone ?? null
	};
}

function errorStatus(error: unknown): number | undefined {
	const status = (error as { code?: unknown }).code;
	return typeof status === 'number' ? status : undefined;
}

/** Writes one mirrored event, overwriting only the fields the sync manages. */
export async function writeGoogleSyncEvent(
	source: ServerSource,
	calendarId: string,
	write: GoogleSyncWrite
): Promise<void> {
	const startedAt = currentGeneration();
	const sourceGeneration = getSourceGeneration();
	if (!calendarRefs.has(calendarId)) await listGoogleCalendars(source);
	const googleId = googleSyncCalendarIdentity(source, calendarId);
	if (!/^[a-v0-9]{5,1024}$/.test(write.id))
		throw new HttpError(400, 'Google sync event ID is invalid');
	const session = await openSession(source);
	const guarded = <T>(operation: () => Promise<T>): Promise<T> => {
		if (startedAt !== currentGeneration())
			throw new HttpError(
				409,
				'Connections changed during Google sync. Retry.',
				true
			);
		return sourceRepository.withUnchangedGeneration(
			sourceGeneration,
			operation
		);
	};
	try {
		if (write.action === 'delete') {
			try {
				await guarded(() =>
					session.api.events.delete({
						calendarId: googleId,
						eventId: write.id,
						sendUpdates: 'none'
					})
				);
			} catch (error) {
				const status = errorStatus(error);
				if (status !== 404 && status !== 410) throw error;
			}
		} else {
			const body: GoogleEvent = {
				...write.fields,
				start: replacedTime(write.fields.start),
				end: replacedTime(write.fields.end),
				status: 'confirmed',
				extendedProperties: {
					private: {
						[GOOGLE_SYNC_MARKERS.calendar]: write.markers.calendar,
						[GOOGLE_SYNC_MARKERS.uid]: write.markers.uid,
						[GOOGLE_SYNC_MARKERS.occurrence]: write.markers.occurrence
					}
				}
			};
			const update = () =>
				guarded(() =>
					session.api.events.patch({
						calendarId: googleId,
						eventId: write.id,
						requestBody: body,
						sendUpdates: 'none'
					})
				);
			const insert = () =>
				guarded(() =>
					session.api.events.insert({
						calendarId: googleId,
						sendUpdates: 'none',
						requestBody: { ...body, id: write.id }
					})
				);
			// A listing can miss an existing ID, and a deleted ID can be purged.
			try {
				await (write.action === 'create' ? insert() : update());
			} catch (error) {
				const status = errorStatus(error);
				if (write.action === 'create' && status === 409) await update();
				else if (
					write.action === 'update' &&
					(status === 404 || status === 410)
				)
					await insert();
				else throw error;
			}
		}
		forgetSyncStates(calendarId);
		log.debug('Wrote mirrored task event', {
			source: source.id,
			calendar: calendarId,
			action: write.action,
			event: write.id
		});
	} catch (error) {
		log.error('Writing mirrored task event failed', {
			source: source.id,
			calendar: calendarId,
			action: write.action,
			event: write.id,
			...describeError(error)
		});
		if (error instanceof HttpError) throw error;
		const credentialError = googleCredentialError(error);
		if (credentialError) throw credentialError;
		const status = errorStatus(error);
		if (status) throw providerHttpError(status);
		throw new HttpError(502, 'Unable to write Google sync event');
	} finally {
		await session.flush();
	}
}

function googleRecurrenceRule(
	value: string[] | null | undefined
): CalendarItem['recurrenceRule'] {
	if (!value?.length) return null;
	const rule = value.find((entry) => entry.startsWith('RRULE:'))?.slice(6);
	if (!rule) return { frequency: 'none', custom: value.join('\n') };
	const parts = new Map(
		rule.split(';').map((part) => {
			const [key, val] = part.split('=');
			return [key, val] as const;
		})
	);
	const frequency = parts.get('FREQ')?.toLowerCase();
	if (!['daily', 'weekly', 'monthly', 'yearly'].includes(frequency ?? '')) {
		return { frequency: 'none', custom: value.join('\n') };
	}
	const interval = Number(parts.get('INTERVAL') ?? '1');
	return {
		frequency: frequency as 'daily' | 'weekly' | 'monthly' | 'yearly',
		...(Number.isInteger(interval) && interval > 0 ? { interval } : {}),
		...(!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].some((name) =>
			rule.startsWith(`FREQ=${name}`)
		) ||
		rule.includes('BY') ||
		rule.includes('COUNT') ||
		rule.includes('UNTIL') ||
		value.length > 1
			? { custom: value.join('\n') }
			: {})
	};
}

function mapEvent(
	event: GoogleEvent,
	calendar: NormalizedCalendar,
	calendarReadOnly: boolean,
	master?: GoogleEvent
): CalendarItem | null {
	if (!event.id || event.status === 'cancelled') return null;
	const allDay = Boolean(event.start?.date);
	const start = temporalDate(
		event.start?.dateTime ?? event.start?.date,
		allDay,
		event.start?.timeZone
	);
	const end = temporalDate(
		event.end?.dateTime ?? event.end?.date,
		Boolean(event.end?.date),
		event.end?.timeZone
	);
	if (!start || !end || start.constructor !== end.constructor) return null;
	const objectRef = event.recurringEventId ?? event.id;
	const recurrenceId =
		event.recurringEventId && event.originalStartTime
			? (event.originalStartTime.dateTime ??
				event.originalStartTime.date ??
				null)
			: null;
	const seriesId = encodeSeriesId({ calendarId: calendar.id, objectRef });
	const startValue = start as CalendarItem['start'];
	const endValue = end as CalendarItem['end'];
	const recurring = Boolean(event.recurringEventId || event.recurrence?.length);
	const recurrenceIsException = Boolean(
		event.recurringEventId &&
		(event.start?.dateTime !== event.originalStartTime?.dateTime ||
			event.start?.date !== event.originalStartTime?.date)
	);
	return correctCalendarItem({
		id: encodeItemId({
			calendarId: calendar.id,
			objectRef,
			recurrenceId
		}),
		calendarId: calendar.id,
		kind: 'event',
		title: event.summary ?? '',
		allDay,
		start: startValue,
		end: endValue,
		readOnly: isReadOnly(event, calendarReadOnly),
		etag: event.etag ?? null,
		seriesEtag:
			master?.etag ?? (event.recurrence?.length ? event.etag : undefined),
		recurrence: recurring
			? {
					seriesId,
					recurrenceId:
						recurrenceId ??
						String(event.start?.dateTime ?? event.start?.date ?? ''),
					isException: recurrenceIsException
				}
			: null,
		task: null,
		location: event.location || null,
		description: event.description || null,
		availability: eventAvailability(event.transparency),
		visibility: eventVisibility(event.visibility),
		timeZone:
			event.start?.timeZone ??
			event.end?.timeZone ??
			(start instanceof Temporal.ZonedDateTime ? start.timeZoneId : null),
		recurrenceRule: googleRecurrenceRule(
			master?.recurrence ?? event.recurrence
		),
		reminders:
			event.reminders?.useDefault === false
				? (event.reminders.overrides ?? []).map((override) => ({
						method:
							override.method === 'email'
								? ('email' as const)
								: ('popup' as const),
						minutes: override.minutes ?? 0
					}))
				: [],
		participants: (event.attendees ?? []).map((attendee) => ({
			email: attendee.email ?? '',
			...(attendee.displayName ? { name: attendee.displayName } : {}),
			optional: attendee.optional ?? false,
			responseStatus:
				attendee.responseStatus === 'needsAction' ||
				attendee.responseStatus === 'declined' ||
				attendee.responseStatus === 'tentative' ||
				attendee.responseStatus === 'accepted'
					? attendee.responseStatus
					: 'needsAction',
			...(attendee.self ? { self: true } : {})
		}))
	});
}

export async function fetchGoogleItems(
	source: ServerSource,
	calendar: NormalizedCalendar,
	from: string,
	to: string
): Promise<CalendarItem[]> {
	const startedAt = currentGeneration();
	const reference = calendarRefs.get(calendar.id);
	if (!reference) await listGoogleCalendars(source);
	const current = calendarRefs.get(calendar.id);
	if (!current) throw new HttpError(404, 'Google calendar not found');
	const session = await openSession(source);
	const api = session.api;
	const startedMs = Date.now();
	const details = { source: source.id, calendar: calendar.id, from, to };
	let pages = 0;
	let orphanedMasters = 0;
	const masters = new Map<string, Promise<GoogleEvent | undefined>>();
	async function mapWithMaster(
		event: GoogleEvent
	): Promise<CalendarItem | null> {
		let master: GoogleEvent | undefined;
		if (event.recurringEventId && event.status !== 'cancelled') {
			let pending = masters.get(event.recurringEventId);
			if (!pending) {
				pending = api.events
					.get({
						calendarId: current!.googleId,
						eventId: event.recurringEventId
					})
					.then(
						(response) => response.data,
						(error: unknown) => {
							// Google can still expand instances whose master was removed
							// (e.g. historical "this and following" splits); map those
							// standalone rather than failing the whole range.
							const status = errorStatus(error);
							if (status === 404 || status === 410) {
								orphanedMasters += 1;
								log.debug(
									'Recurring master is gone; mapping instance standalone',
									{
										...details,
										master: event.recurringEventId,
										status
									}
								);
								return undefined;
							}
							throw error;
						}
					);
				masters.set(event.recurringEventId, pending);
			}
			master = await pending;
		}
		return mapEvent(event, calendar, current!.readOnly, master);
	}
	try {
		const stateKey = syncStateKey(calendar.id, from, to);
		const cached = syncStates.get(stateKey);
		let state = cached
			? { token: cached.token, events: new Map(cached.events) }
			: undefined;
		let mode: 'incremental' | 'full' = state ? 'incremental' : 'full';
		if (state) {
			try {
				const { items, nextSyncToken } = await listEventPages({
					calendarId: current.googleId,
					singleEvents: true,
					showDeleted: true,
					syncToken: state.token,
					maxResults: 2500
				});
				for (const event of items) {
					if (!event.id) continue;
					if (event.status === 'cancelled') state.events.delete(event.id);
					else state.events.set(event.id, event);
				}
				if (nextSyncToken) state.token = nextSyncToken;
				log.debug('Incremental sync applied', {
					...details,
					changes: items.length,
					known: state.events.size
				});
			} catch (error) {
				if (![400, 410].includes((error as { code?: number }).code ?? 0)) {
					throw error;
				}
				log.info('Sync token rejected; falling back to a full fetch', {
					...details,
					status: (error as { code?: number }).code
				});
				if (startedAt === currentGeneration()) syncStates.delete(stateKey);
				state = undefined;
				mode = 'full';
			}
		}
		if (!state) {
			log.debug('Fetching range', { ...details, mode });
			const { items, nextSyncToken } = await listEventPages({
				calendarId: current.googleId,
				singleEvents: true,
				showDeleted: true,
				timeMin: from,
				timeMax: to,
				maxResults: 2500
			});
			state = {
				token: nextSyncToken ?? '',
				events: new Map(
					items
						.filter(
							(event) => Boolean(event.id) && event.status !== 'cancelled'
						)
						.map((event) => [event.id!, event])
				)
			};
			if (state.token && startedAt === currentGeneration())
				rememberSyncState(stateKey, state);
			else state = undefined;
			if (!state) {
				const mapped = (await Promise.all(items.map(mapWithMaster))).filter(
					(item): item is CalendarItem => item !== null
				);
				finish(mode, items.length, mapped.length, false);
				return mapped;
			}
		}
		if (startedAt === currentGeneration()) rememberSyncState(stateKey, state);
		const mapped = (
			await Promise.all([...state.events.values()].map(mapWithMaster))
		)
			.filter((item): item is CalendarItem => item !== null)
			.filter((item) => itemOverlapsRange(item, from, to));
		finish(mode, state.events.size, mapped.length, true);
		return mapped;
	} catch (error) {
		log.error('Fetching events failed', {
			...details,
			pages,
			duration: elapsed(startedMs),
			...describeError(error)
		});
		if (error instanceof HttpError) throw error;
		const credentialError = googleCredentialError(error);
		if (credentialError) throw credentialError;
		const status = (error as { code?: number }).code;
		if (status) throw providerHttpError(status);
		throw new HttpError(502, 'Unable to fetch Google events');
	} finally {
		await session.flush();
	}

	function finish(
		mode: 'incremental' | 'full',
		events: number,
		items: number,
		syncTokenStored: boolean
	): void {
		log.debug('Fetched events', {
			...details,
			mode,
			pages,
			events,
			items,
			masters: masters.size,
			orphanedMasters: orphanedMasters || undefined,
			syncTokenStored,
			duration: elapsed(startedMs)
		});
	}

	/** Follows `nextPageToken`; Google only returns `nextSyncToken` on the last page. */
	async function listEventPages(
		params: Omit<calendar_v3.Params$Resource$Events$List, 'pageToken'>
	): Promise<{ items: GoogleEvent[]; nextSyncToken: string | null }> {
		const items: GoogleEvent[] = [];
		const pageTokens = new Set<string>();
		let pageToken: string | undefined;
		let nextSyncToken: string | null;
		do {
			const response = await api.events.list({ ...params, pageToken });
			pages += 1;
			items.push(...(response.data.items ?? []));
			nextSyncToken = response.data.nextSyncToken ?? null;
			pageToken = response.data.nextPageToken ?? undefined;
			if (pageToken && pageTokens.has(pageToken))
				throw new HttpError(502, 'Google event listing repeated a page');
			if (pageToken) pageTokens.add(pageToken);
		} while (pageToken);
		return { items, nextSyncToken };
	}

	function itemOverlapsRange(
		item: CalendarItem,
		from: string,
		to: string
	): boolean {
		if (item.start === null || item.end === null) return false;
		const fromInstant = Temporal.Instant.from(from);
		const toInstant = Temporal.Instant.from(to);
		const start =
			item.start instanceof Temporal.PlainDate
				? item.start.toZonedDateTime('UTC').toInstant()
				: item.start.toInstant();
		const end =
			item.end instanceof Temporal.PlainDate
				? item.end.toZonedDateTime('UTC').toInstant()
				: item.end.toInstant();
		return (
			Temporal.Instant.compare(start, toInstant) < 0 &&
			Temporal.Instant.compare(end, fromInstant) > 0
		);
	}
}

const SEARCH_PAGE_SIZE = 250;

/**
 * Finds events whose title contains `query`. Each recurring series is returned
 * once, as its first instance ending after `now` or its last instance when the
 * series has ended. Google's `q` also matches other fields; callers re-filter.
 */
export async function searchGoogleItems(
	source: ServerSource,
	calendar: NormalizedCalendar,
	query: string,
	now: string
): Promise<CalendarItem[]> {
	if (!calendarRefs.has(calendar.id)) await listGoogleCalendars(source);
	const current = calendarRefs.get(calendar.id);
	if (!current) throw new HttpError(404, 'Google calendar not found');
	const session = await openSession(source);
	const api = session.api;
	const googleId = current.googleId;
	async function listPages(
		params: Omit<calendar_v3.Params$Resource$Events$List, 'pageToken'>
	): Promise<GoogleEvent[]> {
		const events: GoogleEvent[] = [];
		let pageToken: string | undefined;
		do {
			const response = await api.events.list({ ...params, pageToken });
			events.push(...(response.data.items ?? []));
			pageToken = response.data.nextPageToken ?? undefined;
		} while (pageToken);
		return events;
	}
	async function seriesInstance(
		master: GoogleEvent
	): Promise<GoogleEvent | null> {
		const upcoming = await api.events.instances({
			calendarId: googleId,
			eventId: master.id!,
			timeMin: now,
			maxResults: 1
		});
		const next = (upcoming.data.items ?? []).find(
			(instance) => instance.status !== 'cancelled'
		);
		if (next) return next;
		let last: GoogleEvent | null = null;
		let pageToken: string | undefined;
		do {
			const response = await api.events.instances({
				calendarId: googleId,
				eventId: master.id!,
				timeMax: now,
				maxResults: SEARCH_PAGE_SIZE,
				pageToken
			});
			for (const instance of response.data.items ?? []) {
				if (instance.status !== 'cancelled') last = instance;
			}
			pageToken = response.data.nextPageToken ?? undefined;
		} while (pageToken);
		return last;
	}
	try {
		const matches = await listPages({
			calendarId: googleId,
			q: query,
			singleEvents: false,
			maxResults: SEARCH_PAGE_SIZE
		});
		const items = await Promise.all(
			matches.map(async (event) => {
				if (!event.id || event.status === 'cancelled') return null;
				if (!event.recurrence?.length)
					return mapEvent(event, calendar, current.readOnly);
				const instance = await seriesInstance(event);
				return instance
					? mapEvent(instance, calendar, current.readOnly, event)
					: null;
			})
		);
		return items.filter((item): item is CalendarItem => item !== null);
	} catch (error) {
		if (error instanceof HttpError) throw error;
		const credentialError = googleCredentialError(error);
		if (credentialError) throw credentialError;
		const status = (error as { code?: number }).code;
		if (status) throw providerHttpError(status);
		throw new HttpError(502, 'Unable to search Google events');
	} finally {
		await session.flush();
	}
}

function googleDateTime(value: string): {
	date?: string;
	dateTime?: string;
	timeZone?: string;
} {
	if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { date: value };
	const dateTime = Temporal.Instant.from(value);
	const timeZone = /\[([^\]]+)\]$/.exec(value)?.[1] ?? 'UTC';
	return {
		dateTime: dateTime.toString(),
		timeZone
	};
}

function checkGoogleVersion(
	event: GoogleEvent,
	expected?: string | null
): void {
	if (expected && event.etag && expected !== event.etag)
		throw new HttpError(409, 'Item changed on provider', true);
}

function googleWireTime(value: calendar_v3.Schema$EventDateTime): string {
	if (value.date) return value.date;
	if (!value.dateTime) throw new HttpError(502, 'Google event has no date');
	return Temporal.Instant.from(value.dateTime)
		.toZonedDateTimeISO(value.timeZone ?? 'UTC')
		.toString();
}

function googleCalendarObject(event: GoogleEvent): ICAL.Component {
	const root = new ICAL.Component('vcalendar');
	const entry = new ICAL.Component('vevent');
	root.addSubcomponent(entry);
	entry.addPropertyWithValue('uid', event.recurringEventId ?? event.id ?? '');
	entry.addPropertyWithValue('x-google-id', event.id ?? '');
	for (const [name, date] of [
		['dtstart', event.start],
		['dtend', event.end],
		['recurrence-id', event.originalStartTime]
	] as const) {
		if (!date) continue;
		const property = new ICAL.Property(name);
		if (date.date) property.setValue(ICAL.Time.fromDateString(date.date));
		else {
			const wire = googleWireTime(date);
			const time = Temporal.ZonedDateTime.from(wire);
			property.setParameter('tzid', time.timeZoneId);
			property.setValue(
				ICAL.Time.fromDateTimeString(
					time.toPlainDateTime().toString({ smallestUnit: 'second' }),
					property
				)
			);
		}
		entry.addProperty(property);
	}
	for (const line of event.recurrence ?? [])
		entry.addProperty(ICAL.Property.fromString(line));
	return root;
}

function googleRecurrenceLines(master: ICAL.Component): string[] {
	return ['rrule', 'rdate', 'exdate'].flatMap((name) =>
		master.getAllProperties(name).map((property) => property.toICALString())
	);
}

function googleSeriesTimes(
	master: GoogleEvent,
	selected: GoogleEvent,
	patch: ServerItemPatch
): GoogleEvent {
	if (!selected.recurringEventId) {
		const start = patch.start ? googleDateTime(patch.start) : master.start;
		let end = patch.end ? googleDateTime(patch.end) : master.end;
		if (patch.start && !patch.end && master.start && master.end) {
			if (master.start.date && master.end.date && start?.date)
				end = {
					date: Temporal.PlainDate.from(start.date)
						.add({
							days: Temporal.PlainDate.from(master.end.date).since(
								Temporal.PlainDate.from(master.start.date)
							).days
						})
						.toString()
				};
			else if (master.start.dateTime && master.end.dateTime && start?.dateTime)
				end = {
					dateTime: new Date(
						Temporal.Instant.from(start.dateTime).epochMilliseconds +
							Temporal.Instant.from(master.end.dateTime).epochMilliseconds -
							Temporal.Instant.from(master.start.dateTime).epochMilliseconds
					).toISOString()
				};
		}
		return { start, end };
	}
	const root = googleCalendarObject(master);
	const selectedEntry = selected.recurringEventId
		? googleCalendarObject(selected).getFirstSubcomponent('vevent')
		: null;
	if (selectedEntry) root.addSubcomponent(selectedEntry);
	const original = selectedEntry?.getFirstPropertyValue('recurrence-id');
	const data = patchCalendarObject(
		root.toString(),
		master.id ?? '',
		{
			scope: 'series',
			start: patch.start,
			end: patch.end
		},
		original instanceof ICAL.Time ? original.toString() : null
	);
	const entry = new ICAL.Component(ICAL.parse(data)).getFirstSubcomponent(
		'vevent'
	)!;
	const result: GoogleEvent = {};
	if (master.recurrence?.some((line) => /^(RDATE|EXDATE)|UNTIL=/.test(line)))
		result.recurrence = googleRecurrenceLines(entry);
	for (const [name, field] of [
		['dtstart', 'start'],
		['dtend', 'end']
	] as const) {
		const property = entry.getFirstProperty(name);
		const value = property?.getFirstValue();
		if (!(value instanceof ICAL.Time))
			throw new HttpError(502, 'Google event has invalid dates');
		const zone = property?.getParameter('tzid');
		result[field] = value.isDate
			? { date: value.toString() }
			: googleDateTime(
					Temporal.PlainDateTime.from(value.toString().replace(/Z$/, ''))
						.toZonedDateTime(typeof zone === 'string' ? zone : 'UTC')
						.toString()
				);
	}
	return result;
}

async function googleExceptions(
	api: GoogleCalendarApi,
	calendarId: string,
	seriesId: string
): Promise<GoogleEvent[]> {
	const result: GoogleEvent[] = [];
	let pageToken: string | undefined;
	do {
		const response = await api.events.list({
			calendarId,
			singleEvents: false,
			showDeleted: false,
			maxResults: 2500,
			pageToken
		});
		result.push(
			...(response.data.items ?? []).filter(
				(event) =>
					event.recurringEventId === seriesId && event.status !== 'cancelled'
			)
		);
		pageToken = response.data.nextPageToken ?? undefined;
	} while (pageToken);
	return result;
}

async function deleteGoogleExceptions(
	api: GoogleCalendarApi,
	calendarId: string,
	exceptions: GoogleEvent[]
): Promise<void> {
	for (const event of exceptions) {
		if (!event.id)
			throw new HttpError(502, 'Google exception has no identifier');
		try {
			await api.events.delete(
				{ calendarId, eventId: event.id, sendUpdates: 'none' },
				event.etag ? { headers: { 'If-Match': event.etag } } : {}
			);
		} catch (error) {
			throw new HttpError(
				502,
				`The series was changed, but an occurrence could not be removed. Refresh and retry. ${error instanceof Error ? error.message : 'Google request failed'}`
			);
		}
	}
}

async function findOccurrenceId(
	api: GoogleCalendarApi,
	calendarId: string,
	seriesId: string,
	recurrenceId: string | null
): Promise<string> {
	if (!recurrenceId) return seriesId;
	const target = Temporal.Instant.from(
		recurrenceId.includes('T') ? recurrenceId : `${recurrenceId}T00:00:00Z`
	);
	const response = await api.events.instances({
		calendarId,
		eventId: seriesId,
		timeMin: target.subtract({ hours: 24 }).toString(),
		timeMax: target.add({ hours: 24 }).toString(),
		showDeleted: false
	});
	const match = (response.data.items ?? []).find((entry) => {
		const original =
			entry.originalStartTime?.dateTime ?? entry.originalStartTime?.date;
		return original === recurrenceId;
	});
	if (!match?.id) throw new HttpError(404, 'Google event occurrence not found');
	return match.id;
}

export async function patchGoogleItem(
	source: ServerSource,
	id: string,
	patch: ServerItemPatch,
	targetCalendar?: NormalizedCalendar
): Promise<CalendarItem> {
	currentGeneration();
	if (patch.start === null || patch.end === null)
		throw new HttpError(400, 'Google events cannot remove their dates');
	const locator = decodeItemId(id);
	if (typeof locator.objectRef !== 'string')
		throw new HttpError(400, 'Invalid Google item locator');
	if (!calendarRefs.has(locator.calendarId)) await listGoogleCalendars(source);
	const reference = calendarRefs.get(locator.calendarId);
	if (!reference) throw new HttpError(404, 'Google calendar not found');
	if (reference.readOnly) throw new HttpError(403, 'Calendar is read-only');
	const session = await openSession(source);
	const api = session.api;
	try {
		let eventId =
			patch.scope === 'occurrence'
				? await findOccurrenceId(
						api,
						reference.googleId,
						locator.objectRef,
						locator.recurrenceId
					)
				: locator.objectRef;
		const current = (
			await api.events.get({ calendarId: reference.googleId, eventId })
		).data;
		let selected = current;
		if (patch.scope === 'series' && locator.recurrenceId) {
			const selectedId = await findOccurrenceId(
				api,
				reference.googleId,
				locator.objectRef,
				locator.recurrenceId
			);
			selected = (
				await api.events.get({
					calendarId: reference.googleId,
					eventId: selectedId
				})
			).data;
			checkGoogleVersion(selected, patch.etag);
			if (current.etag && !patch.seriesEtag)
				throw new HttpError(409, 'Reload the series before editing it', true);
			checkGoogleVersion(current, patch.seriesEtag);
		} else checkGoogleVersion(current, patch.etag);
		const detach = Boolean(locator.recurrenceId && detachesOccurrence(patch));
		if (detach) {
			if (current.etag && !patch.etag)
				throw new HttpError(
					409,
					'Reload the occurrence before detaching it',
					true
				);
			const master = (
				await api.events.get({
					calendarId: reference.googleId,
					eventId: locator.objectRef
				})
			).data;
			if (master.etag && !patch.seriesEtag)
				throw new HttpError(
					409,
					'Reload the series before detaching an occurrence',
					true
				);
			checkGoogleVersion(master, patch.seriesEtag);
		}
		if (
			patch.confirmRecurrenceChange &&
			current.etag &&
			!(locator.recurrenceId ? patch.seriesEtag : patch.etag)
		)
			throw new HttpError(
				409,
				'Reload the series before confirming a recurrence change',
				true
			);
		if (patch.responseStatus !== undefined) {
			// An attendee may answer an invitation they cannot otherwise edit: the
			// attendee list is sent back with only the signed-in entry changed, and
			// Google notifies the organizer as its own interface does.
			const attendees = current.attendees ?? [];
			if (!attendees.some((attendee) => attendee.self))
				throw new HttpError(400, 'You are not invited to this event');
			const ifMatch =
				patch.scope === 'series' && locator.recurrenceId
					? patch.seriesEtag
					: patch.etag;
			const responded = (
				await api.events.patch(
					{
						calendarId: reference.googleId,
						eventId,
						sendUpdates: 'all',
						requestBody: {
							attendees: attendees.map((attendee) =>
								attendee.self
									? { ...attendee, responseStatus: patch.responseStatus }
									: attendee
							)
						}
					},
					ifMatch ? { headers: { 'If-Match': ifMatch } } : {}
				)
			).data;
			forgetSyncStates(reference.calendar.id);
			const mapped = mapEvent(
				responded,
				reference.calendar,
				reference.readOnly
			);
			if (!mapped) throw new HttpError(502, 'Google returned an invalid event');
			return mapped;
		}
		if (isReadOnly(current, reference.readOnly)) {
			throw new HttpError(403, 'Calendar item is read-only');
		}
		let destination = reference;
		let ifMatch =
			patch.scope === 'series' && locator.recurrenceId
				? patch.seriesEtag
				: patch.etag;
		if (targetCalendar && targetCalendar.id !== reference.calendar.id) {
			const target = calendarRefs.get(targetCalendar.id);
			if (!target || target.sourceId !== source.id) {
				throw new HttpError(400, 'Target calendar is not part of this source');
			}
			if (patch.scope === 'occurrence' && locator.recurrenceId) {
				throw new HttpError(
					400,
					'Moving a single Google occurrence is not supported'
				);
			}
			const moved = await api.events.move(
				{
					calendarId: reference.googleId,
					eventId,
					destination: target.googleId,
					sendUpdates: 'none'
				},
				ifMatch ? { headers: { 'If-Match': ifMatch } } : {}
			);
			destination = target;
			eventId = moved.data.id ?? eventId;
			ifMatch = moved.data.etag ?? ifMatch;
		}
		if (patch.status !== undefined) {
			throw new HttpError(
				400,
				'Google Calendar events do not support task status'
			);
		}
		let requestBody: GoogleEvent = {};
		let pendingExceptionDeletes: GoogleEvent[] = [];
		if (patch.scope === 'series' && (patch.start || patch.end)) {
			const oldStart = current.start?.dateTime ?? current.start?.date;
			const oldEnd = current.end?.dateTime ?? current.end?.date;
			if (!oldStart || !oldEnd)
				throw new HttpError(400, 'Google event has no start or end');
			const isDate = Boolean(current.start?.date);
			const effectiveStart = patch.start ?? googleWireTime(current.start!);
			const newIsDate = /^\d{4}-\d{2}-\d{2}$/.test(effectiveStart);
			if (isDate !== newIsDate && !patch.end) {
				throw new HttpError(
					400,
					'Changing all-day state requires both start and end'
				);
			}
			requestBody = googleSeriesTimes(current, selected, patch);
		}
		if (patch.title !== undefined) requestBody.summary = patch.title;
		if (patch.location !== undefined)
			requestBody.location = patch.location ?? '';
		if (patch.description !== undefined)
			requestBody.description = patch.description ?? '';
		if (patch.availability !== undefined)
			requestBody.transparency =
				patch.availability === 'free' ? 'transparent' : 'opaque';
		if (patch.visibility !== undefined)
			requestBody.visibility = patch.visibility;
		if (patch.timeZone !== undefined && patch.timeZone !== null) {
			if (!patch.start && current.start?.dateTime) {
				requestBody.start = {
					dateTime: Temporal.Instant.from(current.start.dateTime).toString({
						smallestUnit: 'second'
					}),
					timeZone: patch.timeZone
				};
				if (current.end?.dateTime) {
					requestBody.end = {
						dateTime: Temporal.Instant.from(current.end.dateTime).toString({
							smallestUnit: 'second'
						}),
						timeZone: patch.timeZone
					};
				}
			}
		}
		if (patch.recurrence !== undefined || patch.recurrenceRule !== undefined) {
			if (patch.scope !== 'series')
				throw new HttpError(
					400,
					'Recurrence rules can only change for the series'
				);
			const rule =
				patch.recurrenceRule !== undefined
					? patch.recurrenceRule
					: patch.recurrence;
			const root = googleCalendarObject(current);
			const master = root.getFirstSubcomponent('vevent')!;
			const exceptions = current.recurrence?.length
				? await googleExceptions(api, reference.googleId, locator.objectRef)
				: [];
			for (const exception of exceptions)
				root.addSubcomponent(
					googleCalendarObject(exception).getFirstSubcomponent('vevent')!
				);
			if (
				replaceRecurrence(
					root,
					master,
					rule ?? null,
					patch.confirmRecurrenceChange
				)
			) {
				requestBody.recurrence = googleRecurrenceLines(master);
				// Removed overrides are reconciled after the conditional master write.
				pendingExceptionDeletes = exceptions.filter(
					(event) =>
						!root
							.getAllSubcomponents('vevent')
							.some(
								(entry) =>
									entry.getFirstPropertyValue('x-google-id') === event.id
							)
				);
				if ((!rule || rule.frequency === 'none') && locator.recurrenceId) {
					requestBody.start = selected.start;
					requestBody.end = selected.end;
				}
			}
		}
		if (patch.reminders !== undefined) {
			assertGoogleReminderLimit(patch.reminders);
			requestBody.reminders =
				patch.reminders === null
					? { useDefault: true }
					: {
							useDefault: false,
							overrides: patch.reminders.map((reminder) => ({
								method: reminder.method,
								minutes: reminder.minutes
							}))
						};
		}
		if (patch.participants !== undefined) {
			if (!patch.notifyParticipants) {
				throw new HttpError(
					400,
					'Participant changes require explicit notification confirmation'
				);
			}
			requestBody.attendees = (patch.participants ?? []).map((participant) => ({
				email: participant.email,
				displayName: participant.name,
				optional: participant.optional
			}));
		}
		if (patch.scope !== 'series') {
			if (patch.start) requestBody.start = googleDateTime(patch.start);
			if (patch.end) requestBody.end = googleDateTime(patch.end);
		}
		if (
			Object.keys(requestBody).length === 0 &&
			(!targetCalendar || targetCalendar.id === reference.calendar.id)
		) {
			const mapped = mapEvent(current, reference.calendar, reference.readOnly);
			if (!mapped) throw new HttpError(502, 'Google returned an invalid event');
			return mapped;
		}
		if (Object.keys(requestBody).length === 0 && targetCalendar) {
			const moved = (
				await api.events.get({ calendarId: destination.googleId, eventId })
			).data;
			const mapped = mapEvent(
				moved,
				destination.calendar,
				destination.readOnly
			);
			if (!mapped) throw new HttpError(502, 'Google returned an invalid event');
			return mapped;
		}
		if (detach) {
			const copyId = randomUUID().replaceAll('-', '');
			let copy: { data: GoogleEvent };
			try {
				copy = await api.events.insert({
					calendarId: destination.googleId,
					conferenceDataVersion: 1,
					supportsAttachments: true,
					sendUpdates: patch.notifyParticipants ? 'all' : 'none',
					requestBody: {
						id: copyId,
						summary: current.summary,
						description: current.description,
						location: current.location,
						start: current.start,
						end: current.end,
						colorId: current.colorId,
						transparency: current.transparency,
						visibility: current.visibility,
						reminders: current.reminders,
						attendees: current.attendees,
						attachments: current.attachments,
						conferenceData: current.conferenceData,
						extendedProperties: current.extendedProperties,
						guestsCanInviteOthers: current.guestsCanInviteOthers,
						guestsCanModify: current.guestsCanModify,
						guestsCanSeeOtherGuests: current.guestsCanSeeOtherGuests,
						...requestBody
					}
				});
			} catch (error) {
				forgetSyncStates(destination.calendar.id);
				const status = (error as { code?: number }).code;
				if (status && status < 500) throw error;
				throw new HttpError(
					502,
					'Creating the independent copy could not be confirmed. The original occurrence was not excluded. Refresh before retrying.'
				);
			}
			forgetSyncStates(destination.calendar.id);
			const mapped = mapEvent(
				copy.data,
				destination.calendar,
				destination.readOnly
			);
			if (!mapped)
				throw new HttpError(
					502,
					'An independent copy was created, but Google returned an invalid event. Refresh before retrying.'
				);
			try {
				await api.events.delete(
					{
						calendarId: reference.googleId,
						eventId,
						sendUpdates: patch.notifyParticipants ? 'all' : 'none'
					},
					ifMatch ? { headers: { 'If-Match': ifMatch } } : {}
				);
			} catch (error) {
				const status = (error as { code?: number }).code;
				if (!status || status >= 500)
					throw new HttpError(
						502,
						'An independent copy was created, but excluding the original occurrence could not be confirmed. Refresh before retrying.'
					);
				try {
					await api.events.delete(
						{
							calendarId: destination.googleId,
							eventId: copyId,
							sendUpdates: 'none'
						},
						copy.data.etag ? { headers: { 'If-Match': copy.data.etag } } : {}
					);
				} catch {
					throw new HttpError(
						502,
						'The occurrence could not be excluded, and its independent copy could not be removed. Refresh before retrying.'
					);
				}
				throw providerHttpError(status);
			}
			return mapped;
		}
		const response = await api.events.patch(
			{
				calendarId: destination.googleId,
				eventId,
				requestBody,
				sendUpdates: patch.notifyParticipants ? 'all' : 'none'
			},
			ifMatch ? { headers: { 'If-Match': ifMatch } } : {}
		);
		forgetSyncStates(destination.calendar.id);
		await deleteGoogleExceptions(
			api,
			destination.googleId,
			pendingExceptionDeletes
		);
		forgetSyncStates(destination.calendar.id);
		const mapped = mapEvent(
			response.data,
			destination.calendar,
			destination.readOnly
		);
		if (!mapped) throw new HttpError(502, 'Google returned an invalid event');
		return mapped;
	} catch (error) {
		const status = (error as { code?: number }).code;
		if (error instanceof HttpError) throw error;
		const credentialError = googleCredentialError(error);
		if (credentialError) throw credentialError;
		if (status) throw providerHttpError(status);
		throw new HttpError(502, 'Unable to update Google event');
	} finally {
		await session.flush();
	}
}

export async function deleteGoogleItem(
	source: ServerSource,
	id: string,
	etag?: string | null,
	options: ItemDelete = {}
): Promise<void> {
	currentGeneration();
	const locator = decodeItemId(id);
	if (typeof locator.objectRef !== 'string')
		throw new HttpError(400, 'Invalid Google item locator');
	if (!calendarRefs.has(locator.calendarId)) await listGoogleCalendars(source);
	const reference = calendarRefs.get(locator.calendarId);
	if (!reference) throw new HttpError(404, 'Google calendar not found');
	if (reference.readOnly) throw new HttpError(403, 'Calendar is read-only');
	const session = await openSession(source);
	const api = session.api;
	try {
		const selectedId = await findOccurrenceId(
			api,
			reference.googleId,
			locator.objectRef,
			locator.recurrenceId
		);
		const scope =
			options.scope ?? (locator.recurrenceId ? 'occurrence' : 'series');
		const eventId = scope === 'occurrence' ? selectedId : locator.objectRef;
		let ifMatch = etag;
		if (scope !== 'occurrence' && locator.recurrenceId) {
			const selected = (
				await api.events.get({
					calendarId: reference.googleId,
					eventId: selectedId
				})
			).data;
			checkGoogleVersion(selected, etag);
			ifMatch = options.seriesEtag;
		}
		if (options.scope) {
			const current = (
				await api.events.get({ calendarId: reference.googleId, eventId })
			).data;
			if (isReadOnly(current, reference.readOnly))
				throw new HttpError(403, 'Calendar item is read-only');
			if (
				scope !== 'occurrence' &&
				locator.recurrenceId &&
				current.etag &&
				!ifMatch
			)
				throw new HttpError(409, 'Reload the series before deleting it', true);
			checkGoogleVersion(current, ifMatch);
			if (scope === 'future') {
				if (!locator.recurrenceId)
					throw new HttpError(400, 'Future deletion requires an occurrence');
				const root = googleCalendarObject(current);
				const master = root.getFirstSubcomponent('vevent')!;
				const exceptions = await googleExceptions(
					api,
					reference.googleId,
					locator.objectRef
				);
				for (const exception of exceptions)
					root.addSubcomponent(
						googleCalendarObject(exception).getFirstSubcomponent('vevent')!
					);
				const start = master.getFirstProperty('dtstart')!;
				const cutoff = /^\d{4}-\d{2}-\d{2}$/.test(locator.recurrenceId)
					? ICAL.Time.fromDateString(locator.recurrenceId)
					: ICAL.Time.fromDateTimeString(
							Temporal.Instant.from(locator.recurrenceId)
								.toZonedDateTimeISO(
									typeof start.getParameter('tzid') === 'string'
										? String(start.getParameter('tzid'))
										: 'UTC'
								)
								.toPlainDateTime()
								.toString({ smallestUnit: 'second' }),
							start
						);
				truncateRecurrence(root, master, cutoff);
				if (master.getFirstPropertyValue('status') !== 'CANCELLED') {
					await api.events.patch(
						{
							calendarId: reference.googleId,
							eventId,
							requestBody: { recurrence: googleRecurrenceLines(master) },
							sendUpdates: 'none'
						},
						ifMatch ? { headers: { 'If-Match': ifMatch } } : {}
					);
					forgetSyncStates(reference.calendar.id);
					const removed = exceptions.filter(
						(event) =>
							!root
								.getAllSubcomponents('vevent')
								.some(
									(entry) =>
										entry.getFirstPropertyValue('x-google-id') === event.id
								)
					);
					await deleteGoogleExceptions(api, reference.googleId, removed);
					forgetSyncStates(reference.calendar.id);
					return;
				}
			}
		}
		await api.events.delete(
			{ calendarId: reference.googleId, eventId, sendUpdates: 'none' },
			ifMatch ? { headers: { 'If-Match': ifMatch } } : {}
		);
		forgetSyncStates(reference.calendar.id);
	} catch (error) {
		if (error instanceof HttpError) throw error;
		const status = (error as { code?: number }).code;
		const credentialError = googleCredentialError(error);
		if (credentialError) throw credentialError;
		if (status) throw providerHttpError(status);
		throw new HttpError(502, 'Unable to delete Google event');
	} finally {
		await session.flush();
	}
}

export async function fetchGoogleItemSource(
	source: ServerSource,
	id: string
): Promise<ItemSource> {
	currentGeneration();
	const locator = decodeItemId(id);
	if (typeof locator.objectRef !== 'string')
		throw new HttpError(400, 'Invalid Google item locator');
	if (!calendarRefs.has(locator.calendarId)) await listGoogleCalendars(source);
	const reference = calendarRefs.get(locator.calendarId);
	if (!reference) throw new HttpError(404, 'Google calendar not found');
	const session = await openSession(source);
	try {
		const eventId = locator.recurrenceId
			? await findOccurrenceId(
					session.api,
					reference.googleId,
					locator.objectRef,
					locator.recurrenceId
				)
			: locator.objectRef;
		const event = (
			await session.api.events.get({
				calendarId: reference.googleId,
				eventId
			})
		).data;
		return {
			provider: 'google',
			contentType: 'application/json',
			etag: event.etag ?? null,
			data: JSON.stringify(event, null, 2)
		};
	} catch (error) {
		if (error instanceof HttpError) throw error;
		const status = (error as { code?: number }).code;
		const credentialError = googleCredentialError(error);
		if (credentialError) throw credentialError;
		if (status === 404 || status === 410)
			throw new HttpError(404, 'Calendar item not found');
		if (status) throw providerHttpError(status);
		throw new HttpError(502, 'Unable to read Google event');
	} finally {
		await session.flush();
	}
}

export async function createGoogleItem(
	source: ServerSource,
	calendarId: string,
	draft: Partial<CalendarItem> & { title: string; kind: 'event' | 'task' }
): Promise<CalendarItem> {
	currentGeneration();
	if (draft.recurrenceRule?.custom)
		throw new HttpError(
			400,
			'Custom recurrence can be preserved, but not newly authored'
		);
	if (draft.kind !== 'event')
		throw new HttpError(400, 'Google Calendar does not support tasks');
	if (!calendarRefs.has(calendarId)) await listGoogleCalendars(source);
	const reference = calendarRefs.get(calendarId);
	if (!reference) throw new HttpError(404, 'Google calendar not found');
	if (reference.readOnly) throw new HttpError(403, 'Calendar is read-only');
	if (!draft.start || !draft.end)
		throw new HttpError(400, 'Draft start and end are required');
	const session = await openSession(source);
	try {
		const response = await session.api.events.insert({
			calendarId: reference.googleId,
			requestBody: {
				id: randomUUID().replaceAll('-', ''),
				summary: draft.title,
				start: googleDateTime(draft.start.toString()),
				end: googleDateTime(draft.end.toString()),
				...(draft.location !== undefined
					? { location: draft.location ?? '' }
					: {}),
				...(draft.description !== undefined
					? { description: draft.description ?? '' }
					: {}),
				...(draft.availability !== undefined
					? {
							transparency:
								draft.availability === 'free' ? 'transparent' : 'opaque'
						}
					: {}),
				...(draft.visibility !== undefined
					? { visibility: draft.visibility }
					: {}),
				...(draft.timeZone !== undefined && draft.timeZone
					? {
							start: {
								...googleDateTime(draft.start.toString()),
								timeZone: draft.timeZone
							},
							end: {
								...googleDateTime(draft.end.toString()),
								timeZone: draft.timeZone
							}
						}
					: {}),
				...(draft.recurrenceRule !== undefined
					? {
							recurrence:
								draft.recurrenceRule === null ||
								draft.recurrenceRule.frequency === 'none'
									? []
									: [
											`RRULE:${commonRule(draft.recurrenceRule, draft.start, draft.timeZone ?? undefined).toString()}`
										]
						}
					: {}),
				...(draft.reminders !== undefined &&
				assertGoogleReminderLimit(draft.reminders)
					? {
							reminders: {
								useDefault: draft.reminders.length === 0,
								overrides: draft.reminders.map((reminder) => ({
									method: reminder.method,
									minutes: reminder.minutes
								}))
							}
						}
					: {}),
				...(draft.participants !== undefined
					? {
							attendees: draft.participants.map((participant) => ({
								email: participant.email,
								displayName: participant.name,
								optional: participant.optional
							}))
						}
					: {})
			}
		});
		const item = mapEvent(
			response.data,
			reference.calendar,
			reference.readOnly
		);
		if (!item) throw new HttpError(502, 'Google returned an invalid event');
		return item;
	} catch (error) {
		if (error instanceof HttpError) throw error;
		const credentialError = googleCredentialError(error);
		if (credentialError) throw credentialError;
		const status = (error as { code?: number }).code;
		if (status) throw providerHttpError(status);
		throw new HttpError(502, 'Unable to create Google event');
	} finally {
		await session.flush();
	}
}

export function setGoogleClientFactoryForTests(
	factory: (source: ServerSource) => GoogleCalendarApi
): void {
	clientFactory = factory;
}

export function resetGoogleForTests(): void {
	invalidateGoogle();
	clientFactory = undefined;
}
