import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import {
	calendarViewRange,
	daysInCalendarView,
	formatClockTime,
	formatTimedRange,
	minutesFromLocalMidnight,
	navigationStepDays,
	snapToStep,
	snapZonedDateTime,
	toDisplayZone,
	weekRange
} from '#lib/calendar/time.js';

describe('calendar time helpers', () => {
	it('converts an instant to the display zone without changing the instant', () => {
		const value = Temporal.ZonedDateTime.from(
			'2026-03-08T09:00-06:00[America/Edmonton]'
		);
		const displayed = toDisplayZone(value, 'America/Los_Angeles');

		expect(displayed.timeZoneId).toBe('America/Los_Angeles');
		expect(displayed.toInstant().toString()).toBe(value.toInstant().toString());
	});

	it('returns wall-clock minutes from local midnight including sub-minute precision', () => {
		const value = Temporal.ZonedDateTime.from(
			'2026-03-08T13:15:30.5-06:00[America/Edmonton]'
		);
		expect(minutesFromLocalMidnight(value)).toBe(795.5083333333333);
	});

	it('finds an exclusive week range using the configured first weekday', () => {
		const value = Temporal.ZonedDateTime.from(
			'2026-12-09T14:00[America/Edmonton]'
		);
		const range = weekRange(value, 1);

		expect(range.start.toPlainDate().toString()).toBe('2026-12-07');
		expect(range.end.toPlainDate().toString()).toBe('2026-12-14');
	});

	it('keeps three-day ranges on local calendar dates across DST', () => {
		const value = Temporal.ZonedDateTime.from(
			'2025-03-08T12:00[America/Edmonton]'
		);
		const range = calendarViewRange(value, 'three-day', 1);
		const elapsedHours = Number(
			(range.end.toInstant().epochNanoseconds -
				range.start.toInstant().epochNanoseconds) /
				3_600_000_000_000n
		);

		expect(daysInCalendarView('week')).toBe(7);
		expect(daysInCalendarView('three-day')).toBe(3);
		expect(daysInCalendarView('day')).toBe(1);
		expect(navigationStepDays('week')).toBe(7);
		expect(navigationStepDays('three-day')).toBe(1);
		expect(navigationStepDays('day')).toBe(1);
		expect(range.start.toPlainDate().toString()).toBe('2025-03-08');
		expect(range.end.toPlainDate().toString()).toBe('2025-03-11');
		expect(range.start.hour).toBe(0);
		expect(range.end.hour).toBe(0);
		expect(elapsedHours).toBe(71);
	});

	it('keeps three-day ranges consecutive across month and year boundaries', () => {
		const value = Temporal.ZonedDateTime.from('2026-12-31T12:00[UTC]');
		const range = calendarViewRange(value, 'three-day', 1);

		expect(range.start.toPlainDate().toString()).toBe('2026-12-31');
		expect(range.end.toPlainDate().toString()).toBe('2027-01-03');
	});

	it('formats display-zone ranges with meridiem and overnight date context', () => {
		const sameDayStart = Temporal.ZonedDateTime.from('2026-03-08T09:00[UTC]');
		const sameDayEnd = Temporal.ZonedDateTime.from('2026-03-08T13:20[UTC]');
		const overnightStart = Temporal.ZonedDateTime.from('2026-12-08T06:00[UTC]');
		const overnightEnd = Temporal.ZonedDateTime.from('2026-12-08T10:00[UTC]');

		expect(formatTimedRange(sameDayStart, sameDayEnd, 'UTC')).toBe(
			'9:00am - 1:20pm'
		);
		expect(
			formatTimedRange(
				Temporal.ZonedDateTime.from('2026-03-08T00:00[UTC]'),
				Temporal.ZonedDateTime.from('2026-03-08T12:00[UTC]'),
				'UTC'
			)
		).toBe('12:00am - 12:00pm');
		expect(
			formatTimedRange(overnightStart, overnightEnd, 'America/Los_Angeles')
		).toBe('Mon, Dec 7 10:00pm - Tue, Dec 8 2:00am');
	});

	it('formats both endpoints using their applicable daylight-saving offsets', () => {
		const start = Temporal.ZonedDateTime.from('2026-03-08T06:30[UTC]');
		const end = Temporal.ZonedDateTime.from('2026-03-08T07:30[UTC]');

		expect(formatTimedRange(start, end, 'America/New_York')).toBe(
			'1:30am - 3:30am'
		);
	});

	it('formats clock labels in 12-hour and 24-hour formats', () => {
		const midnight = Temporal.ZonedDateTime.from('2026-03-08T00:00[UTC]');
		const noon = Temporal.ZonedDateTime.from('2026-03-08T12:00[UTC]');
		const afternoon = Temporal.ZonedDateTime.from('2026-03-08T13:20[UTC]');

		expect(formatClockTime(midnight, 'UTC', '12-hour')).toBe('12:00am');
		expect(formatClockTime(noon, 'UTC', '12-hour')).toBe('12:00pm');
		expect(formatClockTime(afternoon, 'UTC', '12-hour', 'axis')).toBe('1 PM');
		expect(formatClockTime(afternoon, 'UTC', '12-hour', 'task')).toBe(
			'1:20 PM'
		);
		expect(formatClockTime(midnight, 'UTC', '24-hour')).toBe('00:00');
		expect(formatClockTime(midnight, 'UTC', '24-hour', 'axis')).toBe('00:00');
		expect(formatClockTime(noon, 'UTC', '24-hour')).toBe('12:00');
		expect(formatClockTime(afternoon, 'UTC', '24-hour', 'axis')).toBe('13:20');
	});

	it('formats cross-midnight ranges in 24-hour time with date context', () => {
		const start = Temporal.ZonedDateTime.from('2026-12-08T06:00[UTC]');
		const end = Temporal.ZonedDateTime.from('2026-12-08T10:00[UTC]');

		expect(formatTimedRange(start, end, 'America/Los_Angeles', '24-hour')).toBe(
			'Mon, Dec 7 22:00 - Tue, Dec 8 02:00'
		);
	});

	it.each([
		{ input: '2025-03-09T12:00[America/Edmonton]', elapsedHours: 167 },
		{ input: '2025-11-02T12:00[America/Edmonton]', elapsedHours: 169 }
	])(
		'keeps the local week boundary through DST changes for $input',
		({ input, elapsedHours }) => {
			const value = Temporal.ZonedDateTime.from(input);
			const { start, end } = weekRange(value, 7);
			const actualElapsedHours = Number(
				(end.toInstant().epochNanoseconds -
					start.toInstant().epochNanoseconds) /
					3_600_000_000_000n
			);

			expect(start.hour).toBe(0);
			expect(end.hour).toBe(0);
			expect(actualElapsedHours).toBe(elapsedHours);
		}
	);

	it('snaps minute offsets and zoned values to the nearest step', () => {
		const value = Temporal.ZonedDateTime.from(
			'2026-12-07T10:07[America/Edmonton]'
		);

		expect(snapToStep(607, 15)).toBe(600);
		expect(snapZonedDateTime(value, 15).toPlainTime().toString()).toBe(
			'10:00:00'
		);
	});

	it('validates snap steps and weekday values', () => {
		expect(() => snapToStep(10, 0)).toThrow(/Snap step/);
		expect(() => weekRange(Temporal.Now.zonedDateTimeISO(), 0)).toThrow(
			/First day/
		);
	});
});
