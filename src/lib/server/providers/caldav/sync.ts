import ICAL from 'ical.js';
import { DAVNamespace, getDAVAttribute, type DAVCalendarObject } from 'tsdav';
import { HttpError } from '../../errors.js';
import type { ServerSource } from '../../sources.js';

import {
	calendarRefs,
	currentGeneration,
	discoveryFailureReason,
	log,
	findRemoteCalendar
} from './shared.js';
import { listCaldavCalendars } from './discovery.js';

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
