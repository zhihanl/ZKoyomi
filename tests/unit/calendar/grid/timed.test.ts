import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import {
	assignTimedLanes,
	expandTimedLanes,
	hitTestGrid,
	layoutTimedItems,
	splitTimedItems,
	timedGeometry
} from '#lib/calendar/grid/timed.js';
import type { TimedSegment } from '#lib/calendar/grid/timed.js';
import type {
	CalendarItem,
	PlainDate,
	ZonedDateTime
} from '#lib/calendar/types.js';

const zone = 'America/Edmonton';

function event(
	id: string,
	start: string,
	end: string,
	timeZone = zone
): CalendarItem {
	return {
		id,
		calendarId: 'calendar-1',
		kind: 'event',
		title: id,
		allDay: false,
		start: Temporal.ZonedDateTime.from(`${start}[${timeZone}]`),
		end: Temporal.ZonedDateTime.from(`${end}[${timeZone}]`),
		readOnly: false,
		etag: null,
		recurrence: null,
		task: null
	};
}

function segment(
	itemId: string,
	startMinute: number,
	endMinute: number
): TimedSegment {
	return {
		itemId,
		day: Temporal.PlainDate.from('2026-12-07'),
		dayIndex: 0,
		startMinute,
		endMinute
	};
}

describe('timed item splitting', () => {
	const days = [
		Temporal.PlainDate.from('2026-12-07'),
		Temporal.PlainDate.from('2026-12-08'),
		Temporal.PlainDate.from('2026-12-09'),
		Temporal.PlainDate.from('2026-12-10')
	];

	it('splits an item crossing midnight at the local day boundary', () => {
		const item = event('overnight', '2026-12-07T23:00', '2026-12-08T01:00');
		const result = splitTimedItems([item], days, zone);

		expect(
			result.map(({ dayIndex, startMinute, endMinute }) => ({
				dayIndex,
				startMinute,
				endMinute
			}))
		).toEqual([
			{ dayIndex: 0, startMinute: 1380, endMinute: 1440 },
			{ dayIndex: 1, startMinute: 0, endMinute: 60 }
		]);
	});

	it('leaves multi-day items touching three or more dates to the all-day row', () => {
		const item = event('multi-day', '2026-12-07T09:30', '2026-12-10T10:15');
		expect(splitTimedItems([item], days, zone)).toEqual([]);
	});

	it('fills the whole second day of an item ending at midnight on the third', () => {
		const item = event('two-dates', '2026-12-07T09:30', '2026-12-09T00:00');
		const result = splitTimedItems([item], days, zone);

		expect(
			result.map(({ dayIndex, startMinute, endMinute }) => [
				dayIndex,
				startMinute,
				endMinute
			])
		).toEqual([
			[0, 570, 1440],
			[1, 0, 1440]
		]);
	});
});

describe('timed overlap clusters and lanes', () => {
	it('assigns a single lane to non-overlapping segments', () => {
		const lanes = assignTimedLanes([
			segment('first', 540, 600),
			segment('second', 600, 660)
		]);
		expect(lanes.map(({ lane, laneCount }) => [lane, laneCount])).toEqual([
			[0, 1],
			[0, 1]
		]);
	});

	it('places two overlapping segments side by side', () => {
		const lanes = assignTimedLanes([
			segment('first', 540, 600),
			segment('second', 570, 630)
		]);
		expect(lanes.map(({ lane, laneCount }) => [lane, laneCount])).toEqual([
			[0, 2],
			[1, 2]
		]);
	});

	it('keeps chained overlaps in one cluster while reusing a freed lane', () => {
		const lanes = assignTimedLanes([
			segment('first', 540, 600),
			segment('middle', 570, 630),
			segment('last', 600, 660)
		]);
		expect(lanes.map(({ lane, laneCount }) => [lane, laneCount])).toEqual([
			[0, 2],
			[1, 2],
			[0, 2]
		]);
	});

	it('gives identical-time segments distinct lanes', () => {
		const lanes = assignTimedLanes([
			segment('first', 540, 600),
			segment('second', 540, 600),
			segment('third', 540, 600)
		]);
		expect(lanes.map(({ lane, laneCount }) => [lane, laneCount])).toEqual([
			[0, 3],
			[1, 3],
			[2, 3]
		]);
	});

	it('expands across a free lane but stops at a lane occupied during the interval', () => {
		const assigned = assignTimedLanes([
			segment('long', 540, 720),
			segment('early-1', 540, 600),
			segment('early-2', 540, 600),
			segment('later', 600, 660)
		]);
		const expanded = expandTimedLanes(assigned);
		const long = expanded.find(({ itemId }) => itemId === 'long');
		const later = expanded.find(({ itemId }) => itemId === 'later');

		expect(long?.widthFraction).toBe(1 / 3);
		expect(later).toMatchObject({ leftFraction: 1 / 3, widthFraction: 2 / 3 });
	});
});

describe('timed geometry and hit testing', () => {
	it.each([0.5, 1, 2])('maps minutes to pixels at %s px/min', (pxPerMin) => {
		expect(timedGeometry(120, 180, 1, 2, pxPerMin)).toEqual({
			top: 120 * pxPerMin,
			height: 60 * pxPerMin,
			leftFraction: 0.5,
			widthFraction: 0.5
		});
	});

	it('maps grid coordinates to a day and minute and rejects outside points', () => {
		const rect = { left: 100, top: 50, width: 700, height: 1440 };
		expect(hitTestGrid(350, 110, rect, 7, 0.5)).toEqual({
			dayIndex: 2,
			minute: 120
		});
		expect(hitTestGrid(800, 110, rect, 7, 0.5)).toBeNull();
		expect(hitTestGrid(350, 800, rect, 7, 0.5)).toBeNull();
	});

	it('includes lane expansion and pixel geometry in complete timed layout results', () => {
		const day: PlainDate = Temporal.PlainDate.from('2026-12-07');
		const first: ZonedDateTime = Temporal.ZonedDateTime.from(
			'2026-12-07T09:00[America/Edmonton]'
		);
		const result = layoutTimedItems(
			[
				event('a', '2026-12-07T09:00', '2026-12-07T12:00'),
				event('b', '2026-12-07T09:00', '2026-12-07T10:00'),
				event('c', '2026-12-07T09:00', '2026-12-07T10:00'),
				event('d', '2026-12-07T10:00', '2026-12-07T11:00')
			],
			[day],
			zone,
			2
		);

		expect(result.find(({ itemId }) => itemId === 'd')).toMatchObject({
			top: 10 * 60 * 2,
			height: 60 * 2,
			leftFraction: 1 / 3,
			widthFraction: 2 / 3
		});
		expect(first.toPlainDate().toString()).toBe(day.toString());
	});
});
