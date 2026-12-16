import ICAL from 'ical.js';
import type { calendar_v3 } from 'googleapis';
import { Temporal } from 'temporal-polyfill';
import { encodeItemId, encodeSeriesId } from '../../../calendar/identity.js';
import { correctCalendarItem } from '../../../calendar/item.js';
import type {
	Calendar as NormalizedCalendar,
	CalendarItem,
	EventAvailability,
	EventVisibility
} from '../../../calendar/types.js';
import { HttpError } from '../../errors.js';
import type { ServerItemPatch } from '../../validation.js';
import { patchCalendarObject } from '../../ical/write.js';

import { type GoogleEvent } from './shared.js';

export function temporalDate(
	value: string | null | undefined,
	allDay: boolean,
	timeZone?: string | null
): CalendarItem['start'] | null {
	if (!value) return null;
	if (allDay) return Temporal.PlainDate.from(value.slice(0, 10));
	if (value.includes('[')) return Temporal.ZonedDateTime.from(value);
	return Temporal.Instant.from(value).toZonedDateTimeISO(timeZone || 'UTC');
}

export function isReadOnly(
	event: GoogleEvent,
	calendarReadOnly: boolean
): boolean {
	return (
		calendarReadOnly ||
		(event.organizer?.self !== true && event.guestsCanModify !== true)
	);
}

export function eventAvailability(
	value: string | null | undefined
): EventAvailability {
	if (value === undefined || value === null || value === 'opaque')
		return 'busy';
	if (value === 'transparent') return 'free';
	throw new TypeError('Google event transparency is unsupported');
}

export function eventVisibility(
	value: string | null | undefined
): EventVisibility {
	if (value === undefined || value === null || value === 'default')
		return 'default';
	if (value === 'public' || value === 'private' || value === 'confidential') {
		return value;
	}
	throw new TypeError('Google event visibility is unsupported');
}

export function googleRecurrenceRule(
	value: string[] | null | undefined
): CalendarItem['recurrenceRule'] {
	if (!value?.length) return null;
	const rule = value.find((entry) => entry.startsWith('RRULE:'))?.slice(6);
	if (!rule) return { frequency: 'none', custom: value.join('\n') };
	const parts = new Map(
		rule.split(';').map((part) => {
			const [key, val] = part.split('=');
			return [key, val] as const;
		})
	);
	const frequency = parts.get('FREQ')?.toLowerCase();
	if (!['daily', 'weekly', 'monthly', 'yearly'].includes(frequency ?? '')) {
		return { frequency: 'none', custom: value.join('\n') };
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
		rule.includes('UNTIL') ||
		value.length > 1
			? { custom: value.join('\n') }
			: {})
	};
}

export function mapEvent(
	event: GoogleEvent,
	calendar: NormalizedCalendar,
	calendarReadOnly: boolean,
	master?: GoogleEvent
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
		seriesEtag:
			master?.etag ?? (event.recurrence?.length ? event.etag : undefined),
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
		recurrenceRule: googleRecurrenceRule(
			master?.recurrence ?? event.recurrence
		),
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
					: 'needsAction',
			...(attendee.self ? { self: true } : {})
		}))
	});
}

export function googleDateTime(value: string): {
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

export function checkGoogleVersion(
	event: GoogleEvent,
	expected?: string | null
): void {
	if (expected && event.etag && expected !== event.etag)
		throw new HttpError(409, 'Item changed on provider', true);
}

export function googleWireTime(
	value: calendar_v3.Schema$EventDateTime
): string {
	if (value.date) return value.date;
	if (!value.dateTime) throw new HttpError(502, 'Google event has no date');
	return Temporal.Instant.from(value.dateTime)
		.toZonedDateTimeISO(value.timeZone ?? 'UTC')
		.toString();
}

export function googleCalendarObject(event: GoogleEvent): ICAL.Component {
	const root = new ICAL.Component('vcalendar');
	const entry = new ICAL.Component('vevent');
	root.addSubcomponent(entry);
	entry.addPropertyWithValue('uid', event.recurringEventId ?? event.id ?? '');
	entry.addPropertyWithValue('x-google-id', event.id ?? '');
	for (const [name, date] of [
		['dtstart', event.start],
		['dtend', event.end],
		['recurrence-id', event.originalStartTime]
	] as const) {
		if (!date) continue;
		const property = new ICAL.Property(name);
		if (date.date) property.setValue(ICAL.Time.fromDateString(date.date));
		else {
			const wire = googleWireTime(date);
			const time = Temporal.ZonedDateTime.from(wire);
			property.setParameter('tzid', time.timeZoneId);
			property.setValue(
				ICAL.Time.fromDateTimeString(
					time.toPlainDateTime().toString({ smallestUnit: 'second' }),
					property
				)
			);
		}
		entry.addProperty(property);
	}
	for (const line of event.recurrence ?? [])
		entry.addProperty(ICAL.Property.fromString(line));
	return root;
}

export function googleRecurrenceLines(master: ICAL.Component): string[] {
	return ['rrule', 'rdate', 'exdate'].flatMap((name) =>
		master.getAllProperties(name).map((property) => property.toICALString())
	);
}

export function googleSeriesTimes(
	master: GoogleEvent,
	selected: GoogleEvent,
	patch: ServerItemPatch
): GoogleEvent {
	if (!selected.recurringEventId) {
		const start = patch.start ? googleDateTime(patch.start) : master.start;
		let end = patch.end ? googleDateTime(patch.end) : master.end;
		if (patch.start && !patch.end && master.start && master.end) {
			if (master.start.date && master.end.date && start?.date)
				end = {
					date: Temporal.PlainDate.from(start.date)
						.add({
							days: Temporal.PlainDate.from(master.end.date).since(
								Temporal.PlainDate.from(master.start.date)
							).days
						})
						.toString()
				};
			else if (master.start.dateTime && master.end.dateTime && start?.dateTime)
				end = {
					dateTime: new Date(
						Temporal.Instant.from(start.dateTime).epochMilliseconds +
							Temporal.Instant.from(master.end.dateTime).epochMilliseconds -
							Temporal.Instant.from(master.start.dateTime).epochMilliseconds
					).toISOString()
				};
		}
		return { start, end };
	}
	const root = googleCalendarObject(master);
	const selectedEntry = selected.recurringEventId
		? googleCalendarObject(selected).getFirstSubcomponent('vevent')
		: null;
	if (selectedEntry) root.addSubcomponent(selectedEntry);
	const original = selectedEntry?.getFirstPropertyValue('recurrence-id');
	const data = patchCalendarObject(
		root.toString(),
		master.id ?? '',
		{
			scope: 'series',
			start: patch.start,
			end: patch.end
		},
		original instanceof ICAL.Time ? original.toString() : null
	);
	const entry = new ICAL.Component(ICAL.parse(data)).getFirstSubcomponent(
		'vevent'
	)!;
	const result: GoogleEvent = {};
	if (master.recurrence?.some((line) => /^(RDATE|EXDATE)|UNTIL=/.test(line)))
		result.recurrence = googleRecurrenceLines(entry);
	for (const [name, field] of [
		['dtstart', 'start'],
		['dtend', 'end']
	] as const) {
		const property = entry.getFirstProperty(name);
		const value = property?.getFirstValue();
		if (!(value instanceof ICAL.Time))
			throw new HttpError(502, 'Google event has invalid dates');
		const zone = property?.getParameter('tzid');
		result[field] = value.isDate
			? { date: value.toString() }
			: googleDateTime(
					Temporal.PlainDateTime.from(value.toString().replace(/Z$/, ''))
						.toZonedDateTime(typeof zone === 'string' ? zone : 'UTC')
						.toString()
				);
	}
	return result;
}
