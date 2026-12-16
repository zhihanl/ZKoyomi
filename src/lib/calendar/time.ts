import type { CalendarViewMode, ZonedDateTime } from './types.js';
import type { TimeFormat } from './preferences.js';

const NANOSECONDS_PER_MINUTE = 60_000_000_000n;

export interface ZonedDateRange {
	start: ZonedDateTime;
	end: ZonedDateTime;
}

export function daysInCalendarView(mode: CalendarViewMode): number {
	switch (mode) {
		case 'week':
			return 7;
		case 'three-day':
			return 3;
		case 'day':
			return 1;
	}
}

/** Days previous/next move the focused date: a week slides by weeks, the rest by one day. */
export function navigationStepDays(mode: CalendarViewMode): number {
	return mode === 'week' ? 7 : 1;
}

export function calendarViewRange(
	value: ZonedDateTime,
	mode: CalendarViewMode,
	firstDayOfWeek: number
): ZonedDateRange {
	if (mode === 'week') return weekRange(value, firstDayOfWeek);
	const start = value.startOfDay();
	return { start, end: start.add({ days: daysInCalendarView(mode) }) };
}

export function formatTimedRange(
	start: ZonedDateTime,
	end: ZonedDateTime,
	timeZone: string,
	timeFormat: TimeFormat = '12-hour'
): string {
	if (!timeZone) throw new RangeError('Display time zone must not be empty');
	const displayedStart = start.withTimeZone(timeZone);
	const displayedEnd = end.withTimeZone(timeZone);
	const formatTime = (value: ZonedDateTime) =>
		formatClockTime(value, timeZone, timeFormat);
	const startDate = displayedStart.toPlainDate();
	const endDate = displayedEnd.toPlainDate();
	if (startDate.equals(endDate)) {
		return `${formatTime(displayedStart)} - ${formatTime(displayedEnd)}`;
	}
	const dateFormatter = new Intl.DateTimeFormat('en', {
		timeZone,
		weekday: 'short',
		month: 'short',
		day: 'numeric'
	});
	const formatDate = (value: ZonedDateTime) =>
		dateFormatter.format(value.epochMilliseconds);
	return `${formatDate(displayedStart)} ${formatTime(displayedStart)} - ${formatDate(displayedEnd)} ${formatTime(displayedEnd)}`;
}

export function formatClockTime(
	value: ZonedDateTime,
	timeZone: string,
	timeFormat: TimeFormat,
	style: 'compact' | 'axis' | 'task' = 'compact'
): string {
	if (!timeZone) throw new RangeError('Display time zone must not be empty');
	const date = value.epochMilliseconds;
	if (timeFormat === '24-hour') {
		return new Intl.DateTimeFormat('en-GB', {
			timeZone,
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23'
		}).format(date);
	}
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hour: 'numeric',
		minute: style === 'axis' ? undefined : '2-digit',
		hourCycle: 'h12'
	}).formatToParts(date);
	const hour = parts.find((part) => part.type === 'hour')?.value;
	const minute = parts.find((part) => part.type === 'minute')?.value;
	const dayPeriod = parts.find((part) => part.type === 'dayPeriod')?.value;
	if (!hour || !dayPeriod) throw new Error('Could not format clock time');
	if (style === 'axis') return `${hour} ${dayPeriod.toUpperCase()}`;
	if (!minute) throw new Error('Could not format clock minutes');
	if (style === 'task') return `${hour}:${minute} ${dayPeriod.toUpperCase()}`;
	return `${hour}:${minute}${dayPeriod.toLowerCase()}`;
}

export function toDisplayZone(
	value: ZonedDateTime,
	timeZone: string
): ZonedDateTime {
	if (!timeZone) throw new RangeError('Display time zone must not be empty');
	return value.withTimeZone(timeZone);
}

export function minutesFromLocalMidnight(value: ZonedDateTime): number {
	const nanoseconds =
		BigInt(value.hour) * 3_600_000_000_000n +
		BigInt(value.minute) * NANOSECONDS_PER_MINUTE +
		BigInt(value.second) * 1_000_000_000n +
		BigInt(value.millisecond) * 1_000_000n +
		BigInt(value.microsecond) * 1_000n +
		BigInt(value.nanosecond);
	return Number(nanoseconds) / Number(NANOSECONDS_PER_MINUTE);
}

export function weekRange(
	value: ZonedDateTime,
	firstDayOfWeek: number
): ZonedDateRange {
	if (
		!Number.isInteger(firstDayOfWeek) ||
		firstDayOfWeek < 1 ||
		firstDayOfWeek > 7
	) {
		throw new RangeError(
			'First day of week must be an integer from 1 (Monday) to 7 (Sunday)'
		);
	}
	const daysSinceWeekStart = (value.dayOfWeek - firstDayOfWeek + 7) % 7;
	const start = value.subtract({ days: daysSinceWeekStart }).startOfDay();
	return { start, end: start.add({ days: 7 }) };
}

export function snapToStep(minutes: number, stepMinutes: number): number {
	if (!Number.isFinite(minutes)) throw new RangeError('Minutes must be finite');
	if (!Number.isFinite(stepMinutes) || stepMinutes <= 0) {
		throw new RangeError('Snap step must be a positive finite number');
	}
	return Math.round(minutes / stepMinutes) * stepMinutes;
}

export function snapZonedDateTime(
	value: ZonedDateTime,
	stepMinutes: number
): ZonedDateTime {
	const snappedMinutes = snapToStep(
		minutesFromLocalMidnight(value),
		stepMinutes
	);
	const startOfDay = value.startOfDay();
	return startOfDay.add({ minutes: snappedMinutes });
}
