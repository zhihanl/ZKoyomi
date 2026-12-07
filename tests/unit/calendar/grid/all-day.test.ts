import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import { layoutAllDayItems } from '#lib/calendar/grid/all-day.js';
import type { CalendarItem } from '#lib/calendar/types.js';

function allDayItem(id: string, start: string, end: string): CalendarItem {
	return {
		id,
		calendarId: 'calendar-1',
		kind: 'event',
		title: id,
		allDay: true,
		start: Temporal.PlainDate.from(start),
		end: Temporal.PlainDate.from(end),
		readOnly: false,
		etag: null,
		recurrence: null,
		task: null
	};
}

const visibleStart = Temporal.PlainDate.from('2026-12-07');
const visibleEnd = Temporal.PlainDate.from('2026-12-14');

describe('all-day clipping and continuation', () => {
	it('clips items on either side of the visible range and marks continuation', () => {
		const result = layoutAllDayItems(
			[
				allDayItem('left', '2026-12-04', '2026-12-09'),
				allDayItem('right', '2026-12-12', '2026-12-17')
			],
			visibleStart,
			visibleEnd
		);

		expect(result.items).toMatchObject([
			{
				itemId: 'left',
				start: visibleStart,
				end: Temporal.PlainDate.from('2026-12-09'),
				startDayIndex: 0,
				endDayIndex: 2,
				continuesLeft: true,
				continuesRight: false
			},
			{
				itemId: 'right',
				start: Temporal.PlainDate.from('2026-12-12'),
				end: visibleEnd,
				startDayIndex: 5,
				endDayIndex: 7,
				continuesLeft: false,
				continuesRight: true
			}
		]);
	});

	it('clips at both ends and excludes items outside or touching the range', () => {
		const result = layoutAllDayItems(
			[
				allDayItem('across', '2026-12-01', '2026-12-20'),
				allDayItem('before', '2026-12-01', '2026-12-07'),
				allDayItem('after', '2026-12-14', '2026-12-15')
			],
			visibleStart,
			visibleEnd
		);
		expect(result.items).toHaveLength(1);
		expect(result.items[0]).toMatchObject({
			itemId: 'across',
			startDayIndex: 0,
			endDayIndex: 7,
			continuesLeft: true,
			continuesRight: true
		});
	});
});

describe('all-day greedy row assignment', () => {
	it('sorts same-start bars by decreasing span and reuses rows only when free', () => {
		const result = layoutAllDayItems(
			[
				allDayItem('short', '2026-12-07', '2026-12-08'),
				allDayItem('long', '2026-12-07', '2026-12-10'),
				allDayItem('next', '2026-12-10', '2026-12-11')
			],
			visibleStart,
			visibleEnd
		);

		expect(result.items.map(({ itemId, row }) => [itemId, row])).toEqual([
			['long', 0],
			['short', 1],
			['next', 0]
		]);
	});

	it('never places bars sharing a day in the same row', () => {
		const result = layoutAllDayItems(
			[
				allDayItem('a', '2026-12-07', '2026-12-10'),
				allDayItem('b', '2026-12-08', '2026-12-12'),
				allDayItem('c', '2026-12-09', '2026-12-10'),
				allDayItem('d', '2026-12-12', '2026-12-13')
			],
			visibleStart,
			visibleEnd
		);

		for (let day = 0; day < 7; day += 1) {
			const rows = result.items
				.filter((item) => item.startDayIndex <= day && item.endDayIndex > day)
				.map(({ row }) => row);
			expect(new Set(rows).size).toBe(rows.length);
		}
	});
});

describe('all-day row cap and overflow counts', () => {
	it.each([
		{ count: 2, expectedVisible: 2, expectedOverflow: 0 },
		{ count: 3, expectedVisible: 3, expectedOverflow: 0 },
		{ count: 4, expectedVisible: 2, expectedOverflow: 2 }
	])(
		'handles $count bars on one day with a cap of 3',
		({ count, expectedVisible, expectedOverflow }) => {
			const items = Array.from({ length: count }, (_, index) =>
				allDayItem(`item-${index}`, '2026-12-07', '2026-12-08')
			);
			const result = layoutAllDayItems(items, visibleStart, visibleEnd, 3);

			expect(result.items.filter(({ hidden }) => !hidden)).toHaveLength(
				expectedVisible
			);
			expect(result.overflowCounts).toEqual([
				expectedOverflow,
				0,
				0,
				0,
				0,
				0,
				0
			]);
			expect(result.visibleRowCount).toBe(Math.min(count, 3));
		}
	);

	it('counts hidden bars separately on each day for multi-day events', () => {
		const result = layoutAllDayItems(
			[
				allDayItem('spanning', '2026-12-07', '2026-12-10'),
				allDayItem('one-a', '2026-12-07', '2026-12-08'),
				allDayItem('one-b', '2026-12-07', '2026-12-08'),
				allDayItem('two-a', '2026-12-08', '2026-12-09'),
				allDayItem('two-b', '2026-12-08', '2026-12-09'),
				allDayItem('three-a', '2026-12-09', '2026-12-10'),
				allDayItem('three-b', '2026-12-09', '2026-12-10')
			],
			visibleStart,
			visibleEnd,
			2
		);
		expect(result.overflowCounts.slice(0, 3)).toEqual([2, 2, 2]);
	});
});
