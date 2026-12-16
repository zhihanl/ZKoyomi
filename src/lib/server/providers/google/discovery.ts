import type { calendar_v3 } from 'googleapis';
import { googleCredentialError } from '../../google-auth.js';
import type { Calendar as NormalizedCalendar } from '../../../calendar/types.js';
import { HttpError } from '../../errors.js';
import { describeError, elapsed } from '../../log.js';
import { type ServerSource } from '../../sources.js';

import {
	calendarRefs,
	accessRoles,
	currentGeneration,
	openSession,
	stableId,
	color,
	googleCapabilities,
	log
} from './shared.js';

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
