import type { calendar_v3 } from 'googleapis';
import { googleCredentialError } from '../../google-auth.js';
import { Temporal } from 'temporal-polyfill';
import { decodeItemId } from '../../../calendar/identity.js';
import type {
	Calendar as NormalizedCalendar,
	CalendarItem,
	ItemSource
} from '../../../calendar/types.js';
import { HttpError, providerHttpError } from '../../errors.js';
import { describeError, elapsed } from '../../log.js';
import { type ServerSource } from '../../sources.js';

import {
	type GoogleEvent,
	calendarRefs,
	syncStates,
	syncStateKey,
	rememberSyncState,
	currentGeneration,
	openSession,
	log,
	errorStatus
} from './shared.js';
import { mapEvent } from './mapping.js';
import { findOccurrenceId } from './series.js';
import { listGoogleCalendars } from './discovery.js';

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

export const SEARCH_PAGE_SIZE = 250;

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
