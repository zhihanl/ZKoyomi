import { describe, expect, it } from 'vitest';
import {
	endForStart,
	scheduleDuration
} from '#lib/calendar/editor-state.svelte.js';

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
		expect(scheduleDuration('2026-12-07', '2026-12-10', true)).toEqual({
			days: 3
		});
		expect(endForStart('2027-01-01', { days: 3 }, true, 15)).toBe('2027-01-04');
		expect(endForStart('2027-01-01', null, true, 15)).toBe('2027-01-02');
	});

	it('treats inverted, empty, or partially typed values as no duration', () => {
		expect(
			scheduleDuration('2026-12-07T10:00', '2026-12-07T09:00', false)
		).toBe(null);
		expect(scheduleDuration('', '2026-12-07T09:00', false)).toBe(null);
		expect(scheduleDuration('2026-12-07', '2026-12-07', true)).toBe(null);
		expect(endForStart('2026-12-0', { minutes: 30 }, false, 15)).toBe(null);
	});
});
