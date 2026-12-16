import { Temporal } from 'temporal-polyfill';
import { isRecurring } from '../recurrence.js';
import { formatClockTime, formatTimedRange } from '../time.js';
import type { TimeFormat } from '../preferences.js';
import type {
	CalendarItem,
	CalendarViewMode,
	PlainDate,
	ZonedDateTime
} from '../types.js';

/** Local midnight of `date` in `timeZone`. */
export function zonedStartOfDay(
	date: PlainDate,
	timeZone: string
): ZonedDateTime {
	return Temporal.ZonedDateTime.from({
		timeZone,
		year: date.year,
		month: date.month,
		day: date.day,
		hour: 0
	});
}

/** The toolbar heading for a visible range: one full date in Day view, a span otherwise. */
export function formatRangeTitle(
	start: ZonedDateTime,
	end: ZonedDateTime,
	mode: CalendarViewMode,
	timeZone: string
): string {
	const lastDate = end.subtract({ days: 1 }).toPlainDate();
	if (mode === 'day') {
		return new Intl.DateTimeFormat(undefined, {
			timeZone,
			weekday: 'long',
			month: 'long',
			day: 'numeric',
			year: 'numeric'
		}).format(start.epochMilliseconds);
	}
	const formatter = new Intl.DateTimeFormat(undefined, {
		timeZone,
		month: 'long',
		day: 'numeric',
		year: 'numeric'
	});
	return `${formatter.format(start.epochMilliseconds)} – ${formatter.format(zonedStartOfDay(lastDate, timeZone).epochMilliseconds)}`;
}

export function formatDayLabel(date: PlainDate, timeZone: string): string {
	const value = date.toZonedDateTime({ timeZone, plainTime: '12:00' });
	return new Intl.DateTimeFormat(undefined, {
		weekday: 'short',
		timeZone
	}).format(value.epochMilliseconds);
}

export function formatDayNumber(date: PlainDate, timeZone: string): string {
	const value = date.toZonedDateTime({ timeZone, plainTime: '12:00' });
	return new Intl.DateTimeFormat(undefined, {
		day: 'numeric',
		timeZone
	}).format(value.epochMilliseconds);
}

/** Start/end clock times shown at the edges of a multi-day bar in the all-day row. */
export function multiDayBarLabel(
	item: CalendarItem,
	timeZone: string,
	timeFormat: TimeFormat
): { start: string | null; end: string | null; range: string | null } {
	if (
		item.allDay ||
		!(item.start instanceof Temporal.ZonedDateTime) ||
		!(item.end instanceof Temporal.ZonedDateTime)
	) {
		return { start: null, end: null, range: null };
	}
	return {
		start: formatClockTime(item.start, timeZone, timeFormat),
		end: formatClockTime(item.end, timeZone, timeFormat),
		range: formatTimedRange(item.start, item.end, timeZone, timeFormat)
	};
}

/** Title, start time, range, and accessible label for a timed block. */
export function timedItemLabel(
	item: CalendarItem,
	timeZone: string,
	timeFormat: TimeFormat
): { title: string; start: string; range: string; label: string } {
	if (
		!(item.start instanceof Temporal.ZonedDateTime) ||
		!(item.end instanceof Temporal.ZonedDateTime)
	) {
		throw new TypeError(`Timed item "${item.id}" has date-only values`);
	}
	const title = item.title || '(No title)';
	const range = formatTimedRange(item.start, item.end, timeZone, timeFormat);
	return {
		title,
		start: formatClockTime(item.start, timeZone, timeFormat),
		range,
		label: `${title}, ${range}${isRecurring(item) ? ', Repeats' : ''}`
	};
}
