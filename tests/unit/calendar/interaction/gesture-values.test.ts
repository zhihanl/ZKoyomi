import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import { sidebarMoveValues } from '#lib/calendar/interaction/gesture-values.js';
import type { CalendarItem } from '#lib/calendar/types.js';

function item(start: string, end: string, allDay = false): CalendarItem {
	return {
		id: 'item',
		calendarId: 'calendar',
		kind: 'event',
		title: 'DST move',
		allDay,
		start: allDay
			? Temporal.PlainDate.from(start)
			: Temporal.ZonedDateTime.from(start),
		end: allDay
			? Temporal.PlainDate.from(end)
			: Temporal.ZonedDateTime.from(end),
		readOnly: false,
		etag: null,
		recurrence: null,
		task: null
	};
}

const gesture = {
	phase: 'active' as const,
	operation: 'move' as const,
	pointerId: 1,
	target: { kind: 'item' as const, itemId: 'item', editable: true },
	start: { x: 0, y: 0 },
	current: { x: 0, y: 0 }
};

function host(entry: CalendarItem) {
	return {
		displayZone: 'America/New_York',
		itemById: () => entry
	} as unknown as Parameters<typeof sidebarMoveValues>[0];
}

describe('sidebar date moves', () => {
	it('keeps the local start and elapsed duration across a daylight-saving change', () => {
		const values = sidebarMoveValues(
			host(
				item(
					'2026-12-07T10:00:00-05:00[America/New_York]',
					'2026-12-07T11:00:00-05:00[America/New_York]'
				)
			),
			gesture,
			Temporal.PlainDate.from('2027-03-15')
		);
		expect(values).toMatchObject({
			allDay: false,
			start: '2027-03-15T10:00:00-04:00[America/New_York]',
			end: '2027-03-15T11:00:00-04:00[America/New_York]'
		});
	});

	it('moves all-day entries by whole days and refuses read-only or resize gestures', () => {
		const values = sidebarMoveValues(
			host(item('2026-12-07', '2026-12-09', true)),
			gesture,
			Temporal.PlainDate.from('2026-12-20')
		);
		expect(values).toMatchObject({
			allDay: true,
			start: '2026-12-20',
			end: '2026-12-22'
		});
		const readOnly = {
			...item('2026-12-07', '2026-12-08', true),
			readOnly: true
		};
		expect(
			sidebarMoveValues(
				host(readOnly),
				gesture,
				Temporal.PlainDate.from('2026-12-20')
			)
		).toBe(null);
		expect(
			sidebarMoveValues(
				host(item('2026-12-07', '2026-12-08', true)),
				{ ...gesture, operation: 'resize' },
				Temporal.PlainDate.from('2026-12-20')
			)
		).toBe(null);
	});
});
