import { randomUUID } from 'node:crypto';
import { google, type calendar_v3 } from 'googleapis';
import { googleSession, googleCredentialError } from '../google-auth.js';
import { sourceFingerprint } from '../source-repository.js';
import { Temporal } from 'temporal-polyfill';
import {
	decodeItemId,
	encodeItemId,
	encodeSeriesId
} from '../../calendar/identity.js';
import { correctCalendarItem } from '../../calendar/item.js';
import type {
	Calendar as NormalizedCalendar,
	CalendarCapabilities,
	CalendarItem,
	EventAvailability,
	EventVisibility
} from '../../calendar/types.js';
import { HttpError, providerHttpError } from '../errors.js';
import { getSourceGeneration, type ServerSource } from '../sources.js';
import type { ServerItemPatch } from '../validation.js';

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
const syncStates = new Map<string, GoogleSyncState>();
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

const googleCapabilities: CalendarCapabilities = {
	location: 'read-write',
	description: 'read-write',
	timeZone: 'read-write',
	recurrence: 'read-write',
	reminders: 'read-write',
	availability: 'read-write',
	visibility: 'read-write',
	participants: 'read-write',
	participantNotifications: 'controllable'
};

export async function listGoogleCalendars(
	source: ServerSource
): Promise<NormalizedCalendar[]> {
	const startedAt = currentGeneration();
	const session = await openSession(source);
	try {
		const response = await session.api.calendarList.list();
		return (response.data.items ?? []).map((entry) => {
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

function googleRecurrenceRule(
	value: string[] | null | undefined
): CalendarItem['recurrenceRule'] {
	if (!value?.length) return null;
	const rule = value.find((entry) => entry.startsWith('RRULE:'))?.slice(6);
	if (!rule) return { frequency: 'none', custom: value.join(',') };
	const parts = new Map(
		rule.split(';').map((part) => {
			const [key, val] = part.split('=');
			return [key, val] as const;
		})
	);
	const frequency = parts.get('FREQ')?.toLowerCase();
	if (!['daily', 'weekly', 'monthly', 'yearly'].includes(frequency ?? '')) {
		return { frequency: 'none', custom: rule };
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
		rule.includes('UNTIL')
			? { custom: rule }
			: {})
	};
}

function mapEvent(
	event: GoogleEvent,
	calendar: NormalizedCalendar,
	calendarReadOnly: boolean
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
		recurrenceRule: googleRecurrenceRule(event.recurrence),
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
					: 'needsAction'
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
	try {
		const cached = syncStates.get(calendar.id);
		let state = cached
			? { token: cached.token, events: new Map(cached.events) }
			: undefined;
		if (state) {
			try {
				const response = await api.events.list({
					calendarId: current.googleId,
					singleEvents: true,
					showDeleted: true,
					syncToken: state.token,
					maxResults: 2500
				});
				for (const event of response.data.items ?? []) {
					if (!event.id) continue;
					if (event.status === 'cancelled') state.events.delete(event.id);
					else state.events.set(event.id, event);
				}
				if (response.data.nextSyncToken)
					state.token = response.data.nextSyncToken;
			} catch (error) {
				if (![400, 410].includes((error as { code?: number }).code ?? 0)) {
					throw error;
				}
				if (startedAt === currentGeneration()) syncStates.delete(calendar.id);
				state = undefined;
			}
		}
		if (!state) {
			const response = await api.events.list({
				calendarId: current.googleId,
				singleEvents: true,
				showDeleted: true,
				timeMin: from,
				timeMax: to,
				maxResults: 2500
			});
			state = {
				token: response.data.nextSyncToken ?? '',
				events: new Map(
					(response.data.items ?? [])
						.filter(
							(event) => Boolean(event.id) && event.status !== 'cancelled'
						)
						.map((event) => [event.id!, event])
				)
			};
			if (state.token && startedAt === currentGeneration())
				syncStates.set(calendar.id, state);
			else state = undefined;
			if (!state) {
				return (response.data.items ?? [])
					.map((event) => mapEvent(event, calendar, current.readOnly))
					.filter((item): item is CalendarItem => item !== null);
			}
		}
		if (startedAt === currentGeneration()) syncStates.set(calendar.id, state);
		return [...state.events.values()]
			.map((event) => mapEvent(event, calendar, current.readOnly))
			.filter((item): item is CalendarItem => item !== null)
			.filter((item) => itemOverlapsRange(item, from, to));
	} catch (error) {
		if (error instanceof HttpError) throw error;
		const credentialError = googleCredentialError(error);
		if (credentialError) throw credentialError;
		const status = (error as { code?: number }).code;
		if (status) throw providerHttpError(status);
		throw new HttpError(502, 'Unable to fetch Google events');
	} finally {
		await session.flush();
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
		if (isReadOnly(current, reference.readOnly)) {
			throw new HttpError(403, 'Calendar item is read-only');
		}
		let destination = reference;
		let ifMatch = patch.etag;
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
				patch.etag ? { headers: { 'If-Match': patch.etag } } : {}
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
		if (patch.scope === 'series' && patch.start) {
			const oldStart = current.start?.dateTime ?? current.start?.date;
			const oldEnd = current.end?.dateTime ?? current.end?.date;
			if (!oldStart || !oldEnd)
				throw new HttpError(400, 'Google event has no start or end');
			const isDate = Boolean(current.start?.date);
			const newIsDate = /^\d{4}-\d{2}-\d{2}$/.test(patch.start);
			if (isDate !== newIsDate && !patch.end) {
				throw new HttpError(
					400,
					'Changing all-day state requires both start and end'
				);
			}
			const newStart = googleDateTime(patch.start);
			const delta =
				isDate && newIsDate
					? Temporal.PlainDate.from(patch.start).since(
							Temporal.PlainDate.from(oldStart)
						).days
					: !isDate && !newIsDate
						? Temporal.Instant.from(patch.start).epochMilliseconds -
							Temporal.Instant.from(oldStart).epochMilliseconds
						: 0;
			const newEnd = patch.end
				? googleDateTime(patch.end)
				: newIsDate
					? {
							date: Temporal.PlainDate.from(oldEnd)
								.add({ days: delta })
								.toString()
						}
					: {
							dateTime: new Date(
								new Date(oldEnd).getTime() + delta
							).toISOString()
						};
			requestBody = { start: newStart, end: newEnd };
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
			const rule =
				patch.recurrenceRule !== undefined
					? patch.recurrenceRule
					: patch.recurrence;
			requestBody.recurrence =
				rule === null || rule?.frequency === 'none'
					? []
					: rule?.custom
						? [
								rule.custom.startsWith('RRULE:')
									? rule.custom
									: `RRULE:${rule.custom}`
							]
						: [
								`RRULE:FREQ=${rule!.frequency.toUpperCase()}${rule!.interval && rule!.interval !== 1 ? `;INTERVAL=${rule!.interval}` : ''}`
							];
		}
		if (patch.reminders !== undefined) {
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
		if (patch.start && patch.scope !== 'series') {
			requestBody.start = googleDateTime(patch.start);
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
		const response = await api.events.patch(
			{
				calendarId: destination.googleId,
				eventId,
				requestBody,
				sendUpdates: patch.notifyParticipants ? 'all' : 'none'
			},
			ifMatch ? { headers: { 'If-Match': ifMatch } } : {}
		);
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
	etag?: string | null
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
		const eventId = await findOccurrenceId(
			api,
			reference.googleId,
			locator.objectRef,
			locator.recurrenceId
		);
		await api.events.delete(
			{ calendarId: reference.googleId, eventId },
			etag ? { headers: { 'If-Match': etag } } : {}
		);
	} catch (error) {
		const status = (error as { code?: number }).code;
		const credentialError = googleCredentialError(error);
		if (credentialError) throw credentialError;
		if (status) throw providerHttpError(status);
		throw new HttpError(502, 'Unable to delete Google event');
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
											draft.recurrenceRule.custom
												? draft.recurrenceRule.custom.startsWith('RRULE:')
													? draft.recurrenceRule.custom
													: `RRULE:${draft.recurrenceRule.custom}`
												: `RRULE:FREQ=${draft.recurrenceRule.frequency.toUpperCase()}${draft.recurrenceRule.interval && draft.recurrenceRule.interval !== 1 ? `;INTERVAL=${draft.recurrenceRule.interval}` : ''}`
										]
						}
					: {}),
				...(draft.reminders !== undefined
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
