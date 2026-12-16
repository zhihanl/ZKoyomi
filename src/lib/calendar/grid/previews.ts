import { Temporal } from 'temporal-polyfill';
import { allDaySpan } from './partition.js';
import { zonedStartOfDay } from './labels.js';
import type { PointerPreview } from '../interaction/grid-gestures.svelte.js';
import type { TimeFormat } from '../preferences.js';
import {
	formatClockTime,
	formatTimedRange,
	minutesFromLocalMidnight,
	snapToStep,
	toDisplayZone
} from '../time.js';
import type { CalendarItem, PlainDate, ZonedDateTime } from '../types.js';

/** Dates a pointer preview occupies in the all-day row, if any. */
export function pointerPreviewSpan(
	preview: PointerPreview | null,
	displayZone: string
): { start: PlainDate; end: PlainDate } | null {
	if (!preview) return null;
	if (preview.allDay) {
		return {
			start: Temporal.PlainDate.from(preview.start),
			end: Temporal.PlainDate.from(preview.end)
		};
	}
	return allDaySpan(
		{
			allDay: false,
			start: Temporal.ZonedDateTime.from(preview.start),
			end: Temporal.ZonedDateTime.from(preview.end)
		},
		displayZone
	);
}

/** Minute offset and height of a timed pointer preview in `date`'s column. */
export function timedPreviewForDay(
	preview: PointerPreview | null,
	date: PlainDate,
	displayZone: string,
	snapMinutes: number
): { top: number; height: number } | null {
	if (!preview || preview.allDay || pointerPreviewSpan(preview, displayZone))
		return null;
	const start = Temporal.ZonedDateTime.from(preview.start).withTimeZone(
		displayZone
	);
	if (start.toPlainDate().toString() !== date.toString()) return null;
	const end = Temporal.ZonedDateTime.from(preview.end).withTimeZone(
		displayZone
	);
	const top = minutesFromLocalMidnight(start);
	const endMinute =
		Temporal.PlainDate.compare(end.toPlainDate(), date) > 0
			? 1440
			: minutesFromLocalMidnight(end);
	return { top, height: Math.max(snapMinutes, endMinute - top) };
}

/** Clock-time text for a timed pointer preview, formatted like a real block. */
export function pointerPreviewTimes(
	preview: PointerPreview | null,
	displayZone: string,
	timeFormat: TimeFormat
): { start: string; end: string; range: string } | null {
	if (!preview || preview.allDay) return null;
	const start = Temporal.ZonedDateTime.from(preview.start);
	const end = Temporal.ZonedDateTime.from(preview.end);
	return {
		start: formatClockTime(start, displayZone, timeFormat),
		end: formatClockTime(end, displayZone, timeFormat),
		range: formatTimedRange(start, end, displayZone, timeFormat)
	};
}

/** Column span of a pointer preview in the all-day row, or null when it is not there. */
export function allDayPreviewGeometry(
	preview: PointerPreview | null,
	displayZone: string,
	visibleStart: PlainDate,
	dayCount: number
): { startDayIndex: number; endDayIndex: number } | null {
	const span = pointerPreviewSpan(preview, displayZone);
	if (!span) return null;
	const startDayIndex = Math.max(0, span.start.since(visibleStart).days);
	const endDayIndex = Math.min(dayCount, span.end.since(visibleStart).days);
	if (startDayIndex >= endDayIndex) return null;
	return { startDayIndex, endDayIndex };
}

export function isTimedItemOnDate(
	item: CalendarItem,
	date: PlainDate,
	displayZone: string
): boolean {
	const start = toDisplayZone(item.start as ZonedDateTime, displayZone);
	const end = toDisplayZone(item.end as ZonedDateTime, displayZone);
	const dateStart = zonedStartOfDay(date, displayZone).toInstant()
		.epochNanoseconds;
	const dateEnd = zonedStartOfDay(
		date.add({ days: 1 }),
		displayZone
	).toInstant().epochNanoseconds;
	return (
		start.toInstant().epochNanoseconds < dateEnd &&
		end.toInstant().epochNanoseconds > dateStart
	);
}

/**
 * The first minute on `date` where a default-length entry fits between the
 * day's timed items, starting at 08:00 or the current time on today.
 */
export function nextFreeSlot(
	items: readonly CalendarItem[],
	date: PlainDate,
	options: {
		displayZone: string;
		today: string;
		currentMinute: number;
		snapMinutes: number;
	}
): number {
	const { displayZone, today, currentMinute, snapMinutes } = options;
	const candidates = items
		.filter(
			(item) =>
				!item.allDay &&
				allDaySpan(item, displayZone) === null &&
				isTimedItemOnDate(item, date, displayZone)
		)
		.map((item) => {
			const start = toDisplayZone(item.start as ZonedDateTime, displayZone);
			const end = toDisplayZone(item.end as ZonedDateTime, displayZone);
			return {
				start:
					Temporal.PlainDate.compare(start.toPlainDate(), date) < 0
						? 0
						: minutesFromLocalMidnight(start),
				end:
					Temporal.PlainDate.compare(end.toPlainDate(), date) > 0
						? 1440
						: minutesFromLocalMidnight(end)
			};
		})
		.sort((left, right) => left.start - right.start);
	let minute = snapToStep(
		date.toString() === today ? Math.max(currentMinute, 8 * 60) : 8 * 60,
		snapMinutes
	);
	for (const item of candidates) {
		if (minute + Math.max(30, snapMinutes) <= item.start) break;
		if (minute < item.end && minute + Math.max(30, snapMinutes) > item.start) {
			minute = snapToStep(item.end, snapMinutes);
		}
	}
	return Math.min(1440 - Math.max(30, snapMinutes), minute);
}
