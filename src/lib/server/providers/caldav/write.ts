import { randomUUID } from 'node:crypto';
import ICAL from 'ical.js';
import type {
	Calendar,
	CalendarItem,
	ItemDelete
} from '../../../calendar/types.js';
import { decodeItemId } from '../../../calendar/identity.js';
import { detachesOccurrence } from '../../../calendar/recurrence.js';
import { HttpError, providerHttpError } from '../../errors.js';
import {
	createCalendarObject,
	detachCalendarOccurrence,
	deleteCalendarSeries,
	patchCalendarObject
} from '../../ical/write.js';
import type { ServerSource } from '../../sources.js';
import type { ServerItemPatch } from '../../validation.js';

import {
	assertEventFieldWritable,
	stableId,
	paddedInstant,
	parseWrittenObject,
	findRemoteCalendar,
	fetchObject,
	invalidateCaldav
} from './shared.js';

export async function patchCaldavItem(
	source: ServerSource,
	id: string,
	patch: ServerItemPatch,
	targetCalendar?: Calendar
): Promise<CalendarItem> {
	const locator = decodeItemId(id);
	if (typeof locator.objectRef === 'string')
		throw new HttpError(400, 'Invalid CalDAV item locator');
	const objectRef = locator.objectRef;
	const { handle, calendar, normalized } = await findRemoteCalendar(
		source,
		locator.calendarId
	);
	if (normalized.readOnly) throw new HttpError(403, 'Calendar is read-only');
	const object = await fetchObject(handle, calendar, locator.objectRef.href);
	if (patch.etag && object.etag && patch.etag !== object.etag)
		throw new HttpError(409, 'Item changed on provider', true);
	if (patch.confirmRecurrenceChange && object.etag && !patch.etag)
		throw new HttpError(
			409,
			'Reload the item before confirming a recurrence change',
			true
		);
	const root = new ICAL.Component(ICAL.parse(String(object.data)));
	const component = root.getAllSubcomponents().find((entry) => {
		const uid = entry.getFirstPropertyValue('uid');
		return uid === objectRef.uid && !entry.hasProperty('recurrence-id');
	});
	if (!component) throw new HttpError(404, 'Calendar item not found');
	if (
		targetCalendar &&
		((component.name === 'vevent' && !targetCalendar.supports.events) ||
			(component.name === 'vtodo' && !targetCalendar.supports.tasks))
	)
		throw new HttpError(400, 'Target calendar does not support this item type');
	if (patch.availability !== undefined)
		assertEventFieldWritable(
			normalized,
			component.name === 'vevent' ? 'event' : 'task',
			'availability'
		);
	if (patch.timeZone !== undefined)
		throw new HttpError(
			400,
			'Time zone changes are not writable on CalDAV calendars'
		);
	if (patch.participants !== undefined)
		throw new HttpError(
			400,
			'Participants are not writable on CalDAV calendars'
		);
	if (patch.visibility !== undefined)
		assertEventFieldWritable(
			normalized,
			component.name === 'vevent' ? 'event' : 'task',
			'visibility'
		);
	if (patch.start === null || patch.end === null) {
		if (component.name !== 'vtodo')
			throw new HttpError(400, 'Only tasks can remove their dates');
		if (
			(component.hasProperty('rrule') || component.hasProperty('rdate')) &&
			!(locator.recurrenceId && detachesOccurrence(patch)) &&
			patch.recurrenceRule !== null &&
			patch.recurrence !== null
		)
			throw new HttpError(400, 'Recurring tasks cannot remove their dates');
	}
	if (locator.recurrenceId && detachesOccurrence(patch)) {
		if (object.etag && !patch.etag)
			throw new HttpError(
				409,
				'Reload the occurrence before detaching it',
				true
			);
		const destination =
			targetCalendar && targetCalendar.id !== normalized.id
				? await findRemoteCalendar(source, targetCalendar.id)
				: { calendar, normalized };
		const uid = randomUUID();
		const filename = `${uid}.ics`;
		const href = new URL(filename, destination.calendar.url).toString();
		const detached = detachCalendarOccurrence(
			String(object.data),
			objectRef.uid,
			patch,
			locator.recurrenceId,
			uid
		);
		const [item] = parseWrittenObject(
			detached.standalone,
			destination.normalized,
			source,
			href,
			null,
			'0001-01-01T00:00:00Z',
			'9999-12-31T23:59:59Z'
		);
		if (!item)
			throw new HttpError(502, 'Unable to read the detached occurrence');
		let created: Response;
		try {
			created = await handle.client.createCalendarObject({
				calendar: destination.calendar,
				iCalString: detached.standalone,
				filename
			});
		} catch {
			invalidateCaldav();
			throw new HttpError(
				502,
				'Creating the independent copy could not be confirmed. The original occurrence was not excluded. Refresh before retrying.'
			);
		}
		if (created.status >= 500) {
			invalidateCaldav();
			throw new HttpError(
				502,
				'Creating the independent copy could not be confirmed. The original occurrence was not excluded. Refresh before retrying.'
			);
		}
		if (!created.ok) throw providerHttpError(created.status);
		invalidateCaldav();
		let response: Response;
		try {
			response = await handle.client.updateObject({
				url: object.url,
				data: detached.series,
				etag: patch.etag ?? object.etag,
				headers: object.etag ? { 'If-Match': object.etag } : undefined
			});
		} catch {
			throw new HttpError(
				502,
				'An independent copy was created, but excluding the original occurrence could not be confirmed. Refresh before retrying.'
			);
		}
		if (!response.ok) {
			if (response.status >= 500)
				throw new HttpError(
					502,
					'An independent copy was created, but excluding the original occurrence could not be confirmed. Refresh before retrying.'
				);
			try {
				const cleanup = await handle.client.deleteObject({
					url: href,
					etag: created.headers.get('etag') ?? undefined
				});
				if (!cleanup.ok) throw providerHttpError(cleanup.status);
			} catch {
				throw new HttpError(
					502,
					'The occurrence could not be excluded, and its independent copy could not be removed. Refresh before retrying.'
				);
			}
			throw providerHttpError(response.status);
		}
		return { ...item, etag: created.headers.get('etag') };
	}
	const updatedData = patchCalendarObject(
		String(object.data),
		objectRef.uid,
		patch,
		locator.recurrenceId
	);
	if (targetCalendar && targetCalendar.id !== normalized.id) {
		const destination = handle.calendars.find(
			(entry) => stableId(source.id, entry.url) === targetCalendar.id
		);
		if (!destination) throw new HttpError(404, 'Target calendar not found');
		const filename = new URL(object.url).pathname
			.split('/')
			.filter(Boolean)
			.at(-1);
		if (!filename)
			throw new HttpError(502, 'CalDAV object URL has no filename');
		const created = await handle.client.createCalendarObject({
			calendar: destination,
			iCalString: updatedData,
			filename
		});
		if (!created.ok) throw providerHttpError(created.status);
		const deleted = await handle.client.deleteObject({
			url: object.url,
			etag: patch.etag ?? object.etag
		});
		if (!deleted.ok) {
			try {
				await handle.client.deleteObject({
					url: new URL(filename, destination.url).toString()
				});
			} catch {
				// Leave cleanup to the provider when the destination cannot be removed.
			}
			throw providerHttpError(deleted.status);
		}
		const destinationHref = new URL(filename, destination.url).toString();
		const items = parseWrittenObject(
			updatedData,
			targetCalendar,
			source,
			destinationHref,
			created.headers.get('etag'),
			new Date(Date.now() - 366 * 86400000).toISOString(),
			new Date(Date.now() + 366 * 86400000).toISOString()
		);
		return (
			items.find(
				(item) => item.recurrence?.recurrenceId === locator.recurrenceId
			) ?? items[0]
		);
	}
	const response = await handle.client.updateObject({
		url: object.url,
		data: updatedData,
		etag: patch.etag ?? undefined,
		headers: patch.etag ? { 'If-Match': patch.etag } : undefined
	});
	if (!response.ok) throw providerHttpError(response.status);
	const items = parseWrittenObject(
		updatedData,
		normalized,
		source,
		object.url,
		response.headers.get('etag') ?? object.etag ?? null,
		new Date(Date.now() - 366 * 86400000).toISOString(),
		new Date(Date.now() + 366 * 86400000).toISOString()
	);
	return items.find((item) => item.id === id) ?? items[0];
}

export async function deleteCaldavItem(
	source: ServerSource,
	id: string,
	etag?: string | null,
	options: ItemDelete = {}
): Promise<void> {
	const locator = decodeItemId(id);
	if (typeof locator.objectRef === 'string')
		throw new HttpError(400, 'Invalid CalDAV item locator');
	const objectRef = locator.objectRef;
	const { handle, calendar, normalized } = await findRemoteCalendar(
		source,
		locator.calendarId
	);
	if (normalized.readOnly) throw new HttpError(403, 'Calendar is read-only');
	const object = await fetchObject(handle, calendar, objectRef.href);
	if (etag && object.etag && etag !== object.etag)
		throw new HttpError(409, 'Item changed on provider', true);
	if (options.scope || locator.recurrenceId) {
		const updatedData = deleteCalendarSeries(
			String(object.data),
			objectRef.uid,
			options.scope ?? 'occurrence',
			locator.recurrenceId
		);
		const retained = new ICAL.Component(ICAL.parse(updatedData))
			.getAllSubcomponents()
			.some((entry) => entry.name === 'vevent' || entry.name === 'vtodo');
		if (!retained) {
			const response = await handle.client.deleteObject({
				url: object.url,
				etag: etag ?? object.etag,
				headers: etag ? { 'If-Match': etag } : undefined
			});
			if (!response.ok) throw providerHttpError(response.status);
			return;
		}
		const response = await handle.client.updateObject({
			url: object.url,
			data: updatedData,
			etag: etag ?? object.etag,
			headers: etag ? { 'If-Match': etag } : undefined
		});
		if (!response.ok) throw providerHttpError(response.status);
		return;
	}
	const response = await handle.client.deleteObject({
		url: object.url,
		etag: etag ?? object.etag,
		headers: etag ? { 'If-Match': etag } : undefined
	});
	if (!response.ok) throw providerHttpError(response.status);
}

export async function createCaldavItem(
	source: ServerSource,
	calendarId: string,
	draft: Partial<CalendarItem> & { title: string; kind: 'event' | 'task' }
): Promise<CalendarItem> {
	const { handle, calendar, normalized } = await findRemoteCalendar(
		source,
		calendarId
	);
	if (normalized.readOnly) throw new HttpError(403, 'Calendar is read-only');
	if (draft.kind === 'event' && !normalized.supports.events)
		throw new HttpError(400, 'Calendar does not support events');
	if (draft.kind === 'task' && !normalized.supports.tasks)
		throw new HttpError(400, 'Calendar does not support tasks');
	if (draft.availability !== undefined)
		assertEventFieldWritable(normalized, draft.kind, 'availability');
	if (draft.visibility !== undefined)
		assertEventFieldWritable(normalized, draft.kind, 'visibility');
	if (
		(!draft.start || !draft.end) &&
		(draft.kind !== 'task' || draft.start || draft.end)
	)
		throw new HttpError(400, 'Draft start and end are required');
	const uid = randomUUID();
	const data = createCalendarObject(draft, uid);
	const filename = `${uid}.ics`;
	const response = await handle.client.createCalendarObject({
		calendar,
		iCalString: data,
		filename
	});
	if (!response.ok) throw providerHttpError(response.status);
	const href = new URL(filename, calendar.url).toString();
	const items = parseWrittenObject(
		data,
		normalized,
		source,
		href,
		response.headers.get('etag'),
		paddedInstant(draft.start ?? null, -1),
		paddedInstant(draft.end ?? null, 1)
	);
	if (!items[0])
		throw new HttpError(502, 'Provider returned an unreadable calendar item');
	return items[0];
}
