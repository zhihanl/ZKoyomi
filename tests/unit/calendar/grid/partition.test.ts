import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import { layoutAllDayItems } from '#lib/calendar/grid/all-day.js';
import { allDaySpan } from '#lib/calendar/grid/partition.js';
import { splitTimedItems } from '#lib/calendar/grid/timed.js';
import type { CalendarItem } from '#lib/calendar/types.js';

const zone = 'America/Vancouver';

function timedItem(
	id: string,
	start: string,
	end: string,
	overrides: Partial<CalendarItem> = {}
): CalendarItem {
	return {
		id,
		calendarId: 'calendar-1',
		kind: 'event',
		title: id,
		allDay: false,
		start: Temporal.ZonedDateTime.from(`${start}[${zone}]`),
		end: Temporal.ZonedDateTime.from(`${end}[${zone}]`),
		readOnly: false,
		etag: null,
		recurrence: null,
		task: null,
		...overrides
	};
}

function allDayItem(id: string, start: string, end: string): CalendarItem {
	return {
		...timedItem(id, '2026-12-07T00:00', '2026-12-08T00:00'),
		allDay: true,
		start: Temporal.PlainDate.from(start),
		end: Temporal.PlainDate.from(end)
	};
}

const dates = (first: string, count: number) =>
	Array.from({ length: count }, (_, index) =>
		Temporal.PlainDate.from(first).add({ days: index })
	);

describe('all-day row partition', () => {
	it('keeps all-day items on their own dates', () => {
		expect(
			allDaySpan(allDayItem('a', '2026-12-07', '2026-12-10'), zone)
		).toEqual({
			start: Temporal.PlainDate.from('2026-12-07'),
			end: Temporal.PlainDate.from('2026-12-10')
		});
	});

	it('leaves overnight items touching two dates in the timed columns', () => {
		expect(
			allDaySpan(timedItem('a', '2026-12-07T22:00', '2026-12-08T02:00'), zone)
		).toBeNull();
	});

	it('does not count an end exactly at midnight as touching that date', () => {
		expect(
			allDaySpan(timedItem('a', '2026-12-07T22:00', '2026-12-09T00:00'), zone)
		).toBeNull();
		expect(
			allDaySpan(timedItem('a', '2026-12-07T22:00', '2026-12-09T00:01'), zone)
		).toEqual({
			start: Temporal.PlainDate.from('2026-12-07'),
			end: Temporal.PlainDate.from('2026-12-10')
		});
	});

	it('moves items touching three dates to the all-day row', () => {
		expect(
			allDaySpan(timedItem('a', '2026-12-07T15:00', '2026-12-09T11:00'), zone)
		).toEqual({
			start: Temporal.PlainDate.from('2026-12-07'),
			end: Temporal.PlainDate.from('2026-12-10')
		});
	});

	it('evaluates dates in the display zone', () => {
		const item = timedItem('a', '2026-12-07T15:00', '2026-12-09T02:00');
		expect(allDaySpan(item, zone)).toEqual({
			start: Temporal.PlainDate.from('2026-12-07'),
			end: Temporal.PlainDate.from('2026-12-10')
		});
		// 08 Dec 08:00 to 09 Dec 19:00 in Tokyo touches only two dates.
		expect(allDaySpan(item, 'Asia/Tokyo')).toBeNull();
	});

	it('treats multi-day tasks like events and rejects empty zones', () => {
		const task = timedItem('t', '2026-12-07T09:00', '2026-12-09T17:00', {
			kind: 'task',
			task: { status: 'NEEDS-ACTION' } as CalendarItem['task']
		});
		expect(allDaySpan(task, zone)).not.toBeNull();
		expect(() => allDaySpan(task, '')).toThrow(RangeError);
	});

	it('routes layout through the partition', () => {
		const multi = timedItem('multi', '2026-12-07T15:00', '2026-12-09T11:00');
		const overnight = timedItem(
			'night',
			'2026-12-08T22:00',
			'2026-12-09T02:00'
		);
		const visibleStart = Temporal.PlainDate.from('2026-12-07');
		const visibleEnd = Temporal.PlainDate.from('2026-12-14');

		const bars = layoutAllDayItems(
			[multi, overnight],
			visibleStart,
			visibleEnd,
			3,
			zone
		);
		expect(bars.items.map((bar) => bar.itemId)).toEqual(['multi']);
		expect(bars.items[0]).toMatchObject({ startDayIndex: 0, endDayIndex: 3 });
		expect(
			layoutAllDayItems([multi], visibleStart, visibleEnd).items
		).toHaveLength(0);

		const segments = splitTimedItems(
			[multi, overnight],
			dates('2026-12-07', 7),
			zone
		);
		expect(segments.map((segment) => segment.itemId)).toEqual([
			'night',
			'night'
		]);
	});
});
