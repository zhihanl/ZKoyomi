import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import {
	decodeItemId,
	decodeSeriesId,
	encodeItemId,
	encodeSeriesId
} from '#lib/calendar/identity.js';
import {
	assertCalendarItemInvariants,
	correctCalendarItem,
	parseCalendarItem,
	serializeCalendarItem
} from '#lib/calendar/item.js';
import type { CalendarItem } from '#lib/calendar/types.js';

function event(
	start: CalendarItem['start'],
	end: CalendarItem['end'],
	allDay = false
): CalendarItem {
	return {
		id: 'item-1',
		calendarId: 'calendar-1',
		kind: 'event',
		title: 'Review',
		allDay,
		start,
		end,
		readOnly: false,
		etag: '"v1"',
		recurrence: null,
		task: null
	};
}

describe('CalendarItem JSON serialization', () => {
	it('round-trips ZonedDateTime, PlainDate, and Instant values using Temporal strings', () => {
		const timed = event(
			Temporal.ZonedDateTime.from('2026-03-08T01:30-07:00[America/Edmonton]'),
			Temporal.ZonedDateTime.from('2026-03-08T03:30-06:00[America/Edmonton]')
		);
		const dateOnly = event(
			Temporal.PlainDate.from('2026-12-07'),
			Temporal.PlainDate.from('2026-12-08'),
			true
		);
		const task: CalendarItem = {
			...timed,
			kind: 'task',
			task: {
				status: 'COMPLETED',
				completedAt: Temporal.Instant.from('2026-03-08T10:00:00Z'),
				timing: 'start-due',
				start: timed.start,
				due: timed.end
			}
		};
		const described = {
			...timed,
			location: 'Boardroom',
			description: 'Agenda\nDecisions',
			availability: 'free' as const,
			visibility: 'private' as const
		};

		for (const original of [timed, dateOnly, task, described]) {
			const parsed = parseCalendarItem(serializeCalendarItem(original));
			expect(parsed).toEqual(original);
			expect(serializeCalendarItem(original)).toContain('"start":"');
		}
		expect(
			parseCalendarItem(JSON.stringify(timed)).description
		).toBeUndefined();
		expect(() =>
			parseCalendarItem(JSON.stringify({ ...timed, location: 42 }))
		).toThrow('location');
		expect(() =>
			parseCalendarItem(JSON.stringify({ ...timed, availability: 'unknown' }))
		).toThrow('availability');
	});

	it('round-trips undated tasks and rejects undated events', () => {
		const undated: CalendarItem = {
			...event(null, null),
			kind: 'task',
			task: {
				status: 'NEEDS-ACTION',
				completedAt: null,
				timing: 'undated',
				start: null,
				due: null
			}
		};
		const parsed = parseCalendarItem(serializeCalendarItem(undated));
		expect(parsed.start).toBeNull();
		expect(parsed.end).toBeNull();
		expect(parsed.task?.timing).toBe('undated');
		expect(() => assertCalendarItemInvariants(event(null, null))).toThrow();
		expect(() =>
			assertCalendarItemInvariants({ ...undated, allDay: true })
		).toThrow();
	});

	it('rejects malformed or invariant-breaking item data', () => {
		const invalid = event(
			Temporal.ZonedDateTime.from('2026-03-08T09:00-06:00[America/Edmonton]'),
			Temporal.ZonedDateTime.from('2026-03-08T09:00-06:00[America/Edmonton]')
		);
		expect(() => serializeCalendarItem(invalid)).toThrow(
			/end must be after start/
		);
		expect(() => parseCalendarItem('{')).toThrow(/JSON is invalid/);
	});
});

describe('CalendarItem invariants and provider correction', () => {
	it('corrects zero-length and inverted timed items using the default duration', () => {
		const start = Temporal.ZonedDateTime.from(
			'2026-03-08T09:00-06:00[America/Edmonton]'
		);
		const zeroLength = correctCalendarItem(event(start, start));
		const inverted = correctCalendarItem(
			event(start, start.subtract({ minutes: 15 }))
		);

		expect(inverted.end?.toString()).toBe(
			start.add({ minutes: 30 }).toString()
		);
		expect(zeroLength.end?.toString()).toBe(
			start.add({ minutes: 30 }).toString()
		);
		expect(zeroLength.allDay).toBe(false);
	});

	it('corrects date-only items to all-day with an exclusive one-day end', () => {
		const start = Temporal.PlainDate.from('2026-12-07');
		const corrected = correctCalendarItem(event(start, start, false));

		expect(corrected.allDay).toBe(true);
		expect(corrected.end?.toString()).toBe('2026-12-08');
		expect(() => assertCalendarItemInvariants(corrected)).not.toThrow();
	});

	it('rejects an all-day flag that disagrees with the Temporal values', () => {
		const start = Temporal.PlainDate.from('2026-12-07');
		const mismatched = event(start, start.add({ days: 1 }), false);

		expect(() => assertCalendarItemInvariants(mismatched)).toThrow(/allDay/);
	});

	it('rejects mixed temporal value types', () => {
		expect(() =>
			correctCalendarItem(
				event(
					Temporal.PlainDate.from('2026-12-07'),
					Temporal.ZonedDateTime.from('2026-12-08T00:00+00:00[UTC]')
				)
			)
		).toThrow(/same Temporal type/);
	});
});

describe('opaque item and series ids', () => {
	it.each([
		{
			calendarId: 'google-calendar',
			objectRef: 'event/雪',
			recurrenceId: null
		},
		{
			calendarId: 'google-calendar',
			objectRef: 'recurring-event',
			recurrenceId: '2026-12-07T09:00:00-07:00'
		},
		{
			calendarId: 'caldav-calendar',
			objectRef: { href: '/events/meeting.ics', uid: 'meeting@example.com' },
			recurrenceId: null
		},
		{
			calendarId: 'caldav-calendar',
			objectRef: { href: '/events/meeting.ics', uid: 'meeting@example.com' },
			recurrenceId: '2026-12-07T09:00:00'
		}
	])('round-trips item locator %#', (locator) => {
		expect(decodeItemId(encodeItemId(locator))).toEqual(locator);
	});

	it.each([
		{ calendarId: 'google-calendar', objectRef: 'event-1' },
		{
			calendarId: 'caldav-calendar',
			objectRef: { href: '/events/a.ics', uid: 'a' }
		}
	])('round-trips series locator %#', (locator) => {
		expect(decodeSeriesId(encodeSeriesId(locator))).toEqual(locator);
	});

	it('rejects invalid encoded ids', () => {
		expect(() => decodeItemId('not base64!')).toThrow(/base64url/);
	});
});
