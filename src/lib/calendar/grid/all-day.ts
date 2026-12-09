import { Temporal } from 'temporal-polyfill';
import { allDaySpan } from './partition.js';
import type { CalendarItem, PlainDate } from '../types.js';

export interface AllDayLayoutItem {
	itemId: CalendarItem['id'];
	start: PlainDate;
	end: PlainDate;
	startDayIndex: number;
	endDayIndex: number;
	span: number;
	row: number;
	continuesLeft: boolean;
	continuesRight: boolean;
	hidden: boolean;
}

export interface AllDayLayout {
	items: AllDayLayoutItem[];
	rowCount: number;
	visibleRowCount: number;
	overflowCounts: number[];
}

interface ClippedItem {
	itemId: CalendarItem['id'];
	start: PlainDate;
	end: PlainDate;
	startDayIndex: number;
	endDayIndex: number;
	span: number;
	continuesLeft: boolean;
	continuesRight: boolean;
}

function isPlainDate(value: CalendarItem['start']): value is PlainDate {
	return value instanceof Temporal.PlainDate;
}

function dayIndex(date: PlainDate, visibleStart: PlainDate): number {
	return visibleStart.until(date, { largestUnit: 'day' }).days;
}

/**
 * Without a display time zone only all-day items are laid out; with one, timed
 * items spanning enough dates join the row through `allDaySpan`.
 */
export function layoutAllDayItems(
	items: readonly CalendarItem[],
	visibleStart: PlainDate,
	visibleEnd: PlainDate,
	rowCap = 3,
	displayTimeZone?: string
): AllDayLayout {
	if (Temporal.PlainDate.compare(visibleStart, visibleEnd) >= 0) {
		throw new RangeError('Visible all-day range must have a positive length');
	}
	if (!Number.isInteger(rowCap) || rowCap < 1) {
		throw new RangeError('All-day row cap must be a positive integer');
	}

	const dayCount = dayIndex(visibleEnd, visibleStart);
	const clipped: ClippedItem[] = [];
	for (const item of items) {
		const span = displayTimeZone
			? allDaySpan(item, displayTimeZone)
			: item.allDay && isPlainDate(item.start) && isPlainDate(item.end)
				? { start: item.start, end: item.end }
				: null;
		if (!span) continue;
		if (
			Temporal.PlainDate.compare(span.start, span.end) >= 0 ||
			Temporal.PlainDate.compare(span.start, visibleEnd) >= 0 ||
			Temporal.PlainDate.compare(span.end, visibleStart) <= 0
		) {
			continue;
		}
		const start =
			Temporal.PlainDate.compare(span.start, visibleStart) < 0
				? visibleStart
				: span.start;
		const end =
			Temporal.PlainDate.compare(span.end, visibleEnd) > 0
				? visibleEnd
				: span.end;
		const startDayIndex = dayIndex(start, visibleStart);
		const endDayIndex = dayIndex(end, visibleStart);
		clipped.push({
			itemId: item.id,
			start,
			end,
			startDayIndex,
			endDayIndex,
			span: endDayIndex - startDayIndex,
			continuesLeft: Temporal.PlainDate.compare(span.start, visibleStart) < 0,
			continuesRight: Temporal.PlainDate.compare(span.end, visibleEnd) > 0
		});
	}

	clipped.sort((a, b) => a.startDayIndex - b.startDayIndex || b.span - a.span);

	const occupiedRows: boolean[][] = [];
	const itemsWithRows: Array<ClippedItem & { row: number }> = [];
	for (const item of clipped) {
		let row = occupiedRows.findIndex((occupiedDays) =>
			occupiedDays
				.slice(item.startDayIndex, item.endDayIndex)
				.every((occupied) => !occupied)
		);
		if (row === -1) row = occupiedRows.length;
		if (!occupiedRows[row])
			occupiedRows[row] = Array.from({ length: dayCount }, () => false);
		for (let day = item.startDayIndex; day < item.endDayIndex; day += 1) {
			occupiedRows[row][day] = true;
		}
		itemsWithRows.push({ ...item, row });
	}

	const dailyCounts = Array.from({ length: dayCount }, () => 0);
	for (const item of itemsWithRows) {
		for (let day = item.startDayIndex; day < item.endDayIndex; day += 1) {
			dailyCounts[day] += 1;
		}
	}

	const overflowCounts = Array.from({ length: dayCount }, () => 0);
	const layoutItems = itemsWithRows.map((item) => {
		const hidden = Array.from(
			{ length: item.span },
			(_, offset) => item.startDayIndex + offset
		).some((day) => dailyCounts[day] > rowCap && item.row >= rowCap - 1);
		if (hidden) {
			for (let day = item.startDayIndex; day < item.endDayIndex; day += 1) {
				overflowCounts[day] += 1;
			}
		}
		return { ...item, hidden };
	});

	const rowCount = occupiedRows.length;
	return {
		items: layoutItems,
		rowCount,
		visibleRowCount: Math.min(rowCount, rowCap),
		overflowCounts
	};
}
