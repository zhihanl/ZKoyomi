import { Temporal } from 'temporal-polyfill';
import { allDaySpan } from './grid/index.js';
import { minutesFromLocalMidnight } from './time.js';
import type { PlainDate, ZonedDateTime } from './types.js';

/** The editor's current schedule as the shell previews it. */
export interface DraftPreview {
	calendarId: string;
	allDay: boolean;
	start: string;
	end: string;
}

/** Identity of a preview's placement, used to tell whether a draft moved. */
export function scheduleKey(preview: DraftPreview | null): string | null {
	if (!preview) return null;
	return [preview.calendarId, preview.allDay, preview.start, preview.end].join(
		'|'
	);
}

/** Dates the editor draft occupies in the all-day row, if any. */
export function draftSpan(
	preview: DraftPreview | null,
	timeZone: string,
	displayZone: string
): { start: PlainDate; end: PlainDate } | null {
	if (!preview) return null;
	try {
		if (preview.allDay) {
			return {
				start: Temporal.PlainDate.from(preview.start),
				end: Temporal.PlainDate.from(preview.end)
			};
		}
		return allDaySpan(
			{
				allDay: false,
				start: Temporal.PlainDateTime.from(preview.start)
					.toZonedDateTime(timeZone)
					.withTimeZone(displayZone),
				end: Temporal.PlainDateTime.from(preview.end)
					.toZonedDateTime(timeZone)
					.withTimeZone(displayZone)
			},
			displayZone
		);
	} catch {
		return null;
	}
}

/** Column span of the draft ghost in the all-day row, or null when it is not there. */
export function draftAllDayGeometry(
	span: { start: PlainDate; end: PlainDate } | null,
	visibleStart: PlainDate,
	dayCount: number
): { startDayIndex: number; endDayIndex: number } | null {
	if (!span) return null;
	const startDayIndex = Math.max(0, span.start.since(visibleStart).days);
	const endDayIndex = Math.min(dayCount, span.end.since(visibleStart).days);
	if (startDayIndex >= endDayIndex) return null;
	return { startDayIndex, endDayIndex };
}

/** Minute offset and height of the draft ghost in one day column, or null. */
export function draftTimedGeometry(
	preview: DraftPreview,
	date: PlainDate,
	timeZone: string,
	displayZone: string,
	snapMinutes: number,
	zonedStartOfDay: (date: PlainDate) => ZonedDateTime
): { top: number; height: number } | null {
	try {
		const start = Temporal.PlainDateTime.from(preview.start)
			.toZonedDateTime(timeZone)
			.withTimeZone(displayZone);
		const end = Temporal.PlainDateTime.from(preview.end)
			.toZonedDateTime(timeZone)
			.withTimeZone(displayZone);
		const dayStart = zonedStartOfDay(date);
		const dayEnd = zonedStartOfDay(date.add({ days: 1 }));
		if (
			Temporal.ZonedDateTime.compare(start, end) >= 0 ||
			Temporal.ZonedDateTime.compare(start, dayEnd) >= 0 ||
			Temporal.ZonedDateTime.compare(end, dayStart) <= 0
		) {
			return null;
		}
		const top =
			Temporal.PlainDate.compare(start.toPlainDate(), date) < 0
				? 0
				: minutesFromLocalMidnight(start);
		const bottom =
			Temporal.PlainDate.compare(end.toPlainDate(), date) > 0
				? 1440
				: minutesFromLocalMidnight(end);
		return { top, height: Math.max(snapMinutes, bottom - top) };
	} catch {
		return null;
	}
}

/** The validation message for a start/end pair, or null when they are usable. */
export function scheduleError(
	start: string,
	end: string,
	allDay: boolean
): string | null {
	try {
		if (allDay) {
			if (
				Temporal.PlainDate.compare(
					Temporal.PlainDate.from(start),
					Temporal.PlainDate.from(end)
				) > 0
			)
				return 'End date must be on or after start date.';
		} else if (
			Temporal.PlainDateTime.compare(
				Temporal.PlainDateTime.from(start),
				Temporal.PlainDateTime.from(end)
			) >= 0
		) {
			return 'End time must be after start time.';
		}
		return null;
	} catch {
		return 'Enter a valid start and end date/time.';
	}
}
