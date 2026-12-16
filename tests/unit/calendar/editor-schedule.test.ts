import { describe, expect, it } from 'vitest';
import {
	allDayFieldFromEnd,
	endForStart,
	scheduleDuration,
	scheduleStrings,
	type EditorSnapshot
} from '#lib/calendar/editor-save.js';
import { scheduleError } from '#lib/calendar/editor-draft.js';

describe('editor schedule maths', () => {
	it('keeps the duration when the start changes and falls back sensibly', () => {
		const duration = scheduleDuration(
			'2026-12-07T09:00',
			'2026-12-07T10:30',
			false
		);
		expect(duration).toEqual({ minutes: 90 });
		expect(endForStart('2026-12-08T14:00', duration, false, 15)).toBe(
			'2026-12-08T15:30'
		);
		expect(endForStart('2026-12-08T14:00', null, false, 15)).toBe(
			'2026-12-08T14:30'
		);
		expect(endForStart('2026-12-08T14:00', null, false, 60)).toBe(
			'2026-12-08T15:00'
		);
		expect(scheduleDuration('2026-12-07', '2026-12-09', true)).toEqual({
			days: 3
		});
		expect(endForStart('2027-01-01', { days: 3 }, true, 15)).toBe('2027-01-03');
		expect(endForStart('2027-01-01', null, true, 15)).toBe('2027-01-01');
	});

	it('treats all-day Ends as the last covered day', () => {
		expect(scheduleDuration('2026-12-14', '2026-12-14', true)).toEqual({
			days: 1
		});
		expect(scheduleDuration('2026-12-14', '2026-12-15', true)).toEqual({
			days: 2
		});
		expect(endForStart('2026-12-20', { days: 1 }, true, 15)).toBe('2026-12-20');
		const snapshot = {
			allDay: true,
			undated: false,
			start: '2026-12-14',
			end: '2026-12-14',
			timeZone: 'UTC'
		} as EditorSnapshot;
		expect(scheduleStrings(snapshot)).toEqual({
			start: '2026-12-14',
			end: '2026-12-15'
		});
		expect(allDayFieldFromEnd('2026-12-16')).toBe('2026-12-15');
		expect(scheduleError('2026-12-14', '2026-12-14', true)).toBe(null);
		expect(scheduleError('2026-12-14', '2026-12-13', true)).toBe(
			'End date must be on or after start date.'
		);
	});

	it('treats inverted, empty, or partially typed values as no duration', () => {
		expect(
			scheduleDuration('2026-12-07T10:00', '2026-12-07T09:00', false)
		).toBe(null);
		expect(scheduleDuration('', '2026-12-07T09:00', false)).toBe(null);
		expect(scheduleDuration('2026-12-07', '2026-12-06', true)).toBe(null);
		expect(endForStart('2026-12-0', { minutes: 30 }, false, 15)).toBe(null);
	});
});
