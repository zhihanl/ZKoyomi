import { Temporal } from 'temporal-polyfill';
import type { CalendarItem, PlainDate } from '../types.js';

export interface AllDaySpan {
	/** First date the item occupies in the all-day row. */
	start: PlainDate;
	/** Exclusive end date. */
	end: PlainDate;
}

/** Timed items touching at least this many display-zone dates join the all-day row. */
export const MULTI_DAY_DATE_THRESHOLD = 3;

/**
 * The dates an item occupies in the all-day row, or `null` when it belongs in
 * the timed columns. All-day items keep their own dates; timed items qualify
 * once their display-zone span touches three or more dates, where an end
 * falling exactly on local midnight does not count as touching that date.
 */
export function allDaySpan(
	item: Pick<CalendarItem, 'allDay' | 'start' | 'end'>,
	displayTimeZone: string
): AllDaySpan | null {
	if (!displayTimeZone)
		throw new RangeError('Display time zone must not be empty');
	if (item.allDay) {
		if (
			!(item.start instanceof Temporal.PlainDate) ||
			!(item.end instanceof Temporal.PlainDate)
		) {
			return null;
		}
		return { start: item.start, end: item.end };
	}
	if (
		!(item.start instanceof Temporal.ZonedDateTime) ||
		!(item.end instanceof Temporal.ZonedDateTime)
	) {
		return null;
	}
	const start = item.start.withTimeZone(displayTimeZone);
	const end = item.end.withTimeZone(displayTimeZone);
	if (Temporal.ZonedDateTime.compare(start, end) >= 0) return null;
	const startDate = start.toPlainDate();
	const endDate = end.toPlainDate();
	const lastDate = end.equals(end.startOfDay())
		? endDate.subtract({ days: 1 })
		: endDate;
	const touchedDates =
		startDate.until(lastDate, { largestUnit: 'day' }).days + 1;
	if (touchedDates < MULTI_DAY_DATE_THRESHOLD) return null;
	return { start: startDate, end: lastDate.add({ days: 1 }) };
}
