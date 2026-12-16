import { googleCredentialError } from '../../google-auth.js';
import { sourceRepository } from '../../source-repository.js';

import { HttpError, providerHttpError } from '../../errors.js';
import { describeError, elapsed } from '../../log.js';
import { getSourceGeneration, type ServerSource } from '../../sources.js';

import {
	type GoogleEvent,
	calendarRefs,
	accessRoles,
	forgetSyncStates,
	currentGeneration,
	openSession,
	log,
	replacedTime,
	errorStatus
} from './shared.js';
import { listGoogleCalendars } from './discovery.js';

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
