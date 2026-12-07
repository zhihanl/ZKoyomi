import type { ZonedDateTime } from './types.js';

const NANOSECONDS_PER_MINUTE = 60_000_000_000n;

export interface ZonedDateRange {
	start: ZonedDateTime;
	end: ZonedDateTime;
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
