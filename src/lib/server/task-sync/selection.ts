import { createHash } from 'node:crypto';
import { calendarId as validCalendarId } from '../../calendar/presentation.js';
import type { Calendar } from '../../calendar/types.js';
import { HttpError } from '../errors.js';
import { listCaldavCalendars } from '../providers/caldav/index.js';
import {
	googleSyncCalendarIdentity,
	listGoogleCalendars
} from '../providers/google/index.js';
import {
	getSourceGeneration,
	getSources,
	type ServerSource
} from '../sources.js';

function sourceFor(
	sources: ServerSource[],
	provider: ServerSource['provider'],
	calendarId: string
): ServerSource {
	if (!validCalendarId(calendarId))
		throw new HttpError(400, 'Sync calendar ID is invalid');
	const [calendarProvider, sourceId] = calendarId.split(':');
	const source = sources.find(
		(candidate) =>
			calendarProvider === provider &&
			candidate.provider === provider &&
			candidate.id === sourceId
	);
	if (!source) throw new HttpError(404, 'Sync calendar source not found');
	if (source.disabledCalendarIds?.includes(calendarId))
		throw new HttpError(400, 'Sync calendar is disabled');
	return source;
}

function selectedCalendar(calendars: Calendar[], calendarId: string): Calendar {
	const calendar = calendars.find((entry) => entry.id === calendarId);
	if (!calendar) throw new HttpError(404, 'Sync calendar not found');
	return calendar;
}

function caldavIdentity(source: ServerSource, calendarId: string): string {
	const encoded = calendarId.slice(`caldav:${source.id}:`.length);
	const bytes = Buffer.from(encoded, 'base64url');
	if (!encoded || bytes.toString('base64url') !== encoded)
		throw new HttpError(400, 'CalDAV calendar identity is invalid');
	let url: URL;
	try {
		url = new URL(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
	} catch {
		throw new HttpError(400, 'CalDAV calendar identity is invalid');
	}
	if (
		(url.protocol !== 'https:' && url.protocol !== 'http:') ||
		url.username ||
		url.password ||
		url.search ||
		url.hash
	)
		throw new HttpError(400, 'CalDAV calendar identity is invalid');
	url.pathname = `${url.pathname
		.replace(/%[0-9a-f]{2}/gi, (escaped) => {
			const character = String.fromCharCode(parseInt(escaped.slice(1), 16));
			return /^[A-Za-z0-9._~-]$/.test(character)
				? character
				: escaped.toUpperCase();
		})
		.replace(/\/+$/, '')}/`;
	return url.toString();
}

function identity(provider: string, value: string): string {
	return createHash('sha256').update(`${provider}\0${value}`).digest('hex');
}

export async function resolveSyncSelection(
	taskCalendarId: string,
	googleCalendarId: string
): Promise<{ taskCalendarIdentity: string; googleCalendarIdentity: string }> {
	const generation = getSourceGeneration();
	const sources = await getSources();
	const taskSource = sourceFor(sources, 'caldav', taskCalendarId);
	const googleSource = sourceFor(sources, 'google', googleCalendarId);
	const [tasks, events] = await Promise.all([
		listCaldavCalendars(taskSource),
		listGoogleCalendars(googleSource)
	]);
	if (generation !== getSourceGeneration())
		throw new HttpError(
			409,
			'Connections changed while validating sync calendars. Reload and retry.',
			true
		);
	const taskCalendar = selectedCalendar(tasks, taskCalendarId);
	const googleCalendar = selectedCalendar(events, googleCalendarId);
	if (googleCalendar.readOnly)
		throw new HttpError(403, 'Google calendar is read-only');
	if (!taskCalendar.supports.tasks)
		throw new HttpError(400, 'CalDAV calendar does not support tasks');
	if (!googleCalendar.supports.events)
		throw new HttpError(400, 'Google calendar does not support events');
	return {
		taskCalendarIdentity: identity(
			'caldav',
			caldavIdentity(taskSource, taskCalendarId)
		),
		googleCalendarIdentity: identity(
			'google',
			googleSyncCalendarIdentity(googleSource, googleCalendarId)
		)
	};
}
