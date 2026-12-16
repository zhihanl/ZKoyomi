import { Temporal } from 'temporal-polyfill';
import { HttpError } from '../../errors.js';

import { type GoogleCalendarApi, type GoogleEvent } from './shared.js';

export async function googleExceptions(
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

export async function deleteGoogleExceptions(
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

export async function findOccurrenceId(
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
