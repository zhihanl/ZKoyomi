import { randomUUID } from 'node:crypto';
import ICAL from 'ical.js';
import { googleCredentialError } from '../../google-auth.js';
import { Temporal } from 'temporal-polyfill';
import { decodeItemId } from '../../../calendar/identity.js';
import { detachesOccurrence } from '../../../calendar/recurrence.js';
import type {
	Calendar as NormalizedCalendar,
	CalendarItem,
	ItemDelete
} from '../../../calendar/types.js';
import { HttpError, providerHttpError } from '../../errors.js';
import { type ServerSource } from '../../sources.js';
import type { ServerItemPatch } from '../../validation.js';
import {
	commonRule,
	replaceRecurrence,
	truncateRecurrence
} from '../../ical/recurrence.js';

import {
	type GoogleEvent,
	calendarRefs,
	forgetSyncStates,
	currentGeneration,
	openSession,
	assertGoogleReminderLimit
} from './shared.js';
import {
	isReadOnly,
	mapEvent,
	googleDateTime,
	checkGoogleVersion,
	googleWireTime,
	googleCalendarObject,
	googleRecurrenceLines,
	googleSeriesTimes
} from './mapping.js';
import {
	googleExceptions,
	deleteGoogleExceptions,
	findOccurrenceId
} from './series.js';
import { listGoogleCalendars } from './discovery.js';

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
