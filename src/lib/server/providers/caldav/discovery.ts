import { DAVClient } from 'tsdav';
import type { Calendar } from '../../../calendar/types.js';
import { HttpError } from '../../errors.js';
import { elapsed } from '../../log.js';
import type { ServerSource } from '../../sources.js';

import {
	calendarRefs,
	caldavCapabilities,
	currentGeneration,
	stableId,
	supportedComponents,
	discoveryFailureReason,
	log,
	loadHandle,
	readOnlyFromPrivileges
} from './shared.js';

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
