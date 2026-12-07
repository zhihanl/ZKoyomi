import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import {
	minutesFromLocalMidnight,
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
