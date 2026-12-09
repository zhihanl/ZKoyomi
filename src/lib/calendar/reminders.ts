import { Temporal } from 'temporal-polyfill';
import type { CalendarDateTime, CalendarItem, Reminder } from './types.js';

export const reminderPresets = [
	{ minutes: 0, label: 'At time of entry' },
	{ minutes: 5, label: '5 minutes before' },
	{ minutes: 10, label: '10 minutes before' },
	{ minutes: 30, label: '30 minutes before' },
	{ minutes: 60, label: '1 hour before' },
	{ minutes: 1440, label: '1 day before' }
] as const;

export const reminderUnits = [
	{ value: 'minutes', label: 'minutes before', minutes: 1 },
	{ value: 'hours', label: 'hours before', minutes: 60 },
	{ value: 'days', label: 'days before', minutes: 1440 },
	{ value: 'months', label: 'months before', minutes: null }
] as const;
export type ReminderUnit = (typeof reminderUnits)[number]['value'];

export const MAX_REMINDER_MONTHS = 12;
/** Twelve calendar months span at most 366 days. */
export const MAX_REMINDER_MINUTES = 366 * 1440;
/** Google rejects reminders more than four weeks ahead. */
export const GOOGLE_MAX_REMINDER_MINUTES = 4 * 7 * 1440;
export const defaultAllDayReminderTime = '08:00';

/** A date-only anchor or one with a clock time, in any calendar or zone. */
export type ReminderAnchor =
	Temporal.PlainDate | Temporal.PlainDateTime | Temporal.ZonedDateTime;

export function reminderAnchor(
	item: Pick<CalendarItem, 'kind' | 'start' | 'task'>
): CalendarDateTime | null {
	if (item.kind === 'task')
		return item.task?.due ?? item.task?.start ?? item.start;
	return item.start;
}

function minutesBetween(
	anchor: ReminderAnchor,
	earlier: ReminderAnchor
): number {
	if (
		anchor instanceof Temporal.PlainDate &&
		earlier instanceof Temporal.PlainDate
	)
		return anchor.since(earlier, { largestUnit: 'day' }).days * 1440;
	if (
		anchor instanceof Temporal.PlainDateTime &&
		earlier instanceof Temporal.PlainDateTime
	)
		return Math.round(anchor.since(earlier, { largestUnit: 'minute' }).minutes);
	if (
		anchor instanceof Temporal.ZonedDateTime &&
		earlier instanceof Temporal.ZonedDateTime
	)
		return Math.round(anchor.since(earlier, { largestUnit: 'minute' }).minutes);
	throw new TypeError('Reminder anchors must share a type');
}

/** Converts an amount and unit to minutes; months count back by calendar from the anchor. */
export function reminderMinutes(
	amount: number,
	unit: ReminderUnit,
	anchor: ReminderAnchor
): number {
	if (!Number.isSafeInteger(amount) || amount <= 0)
		throw new RangeError('Reminder amount must be a positive whole number');
	if (unit === 'months') {
		const earlier = anchor.subtract({ months: amount });
		return minutesBetween(anchor, earlier);
	}
	const unitMinutes = reminderUnits.find(
		(entry) => entry.value === unit
	)?.minutes;
	if (!unitMinutes) throw new RangeError('Unknown reminder unit');
	return amount * unitMinutes;
}

/** Expresses minutes in the largest unit that reproduces them exactly. */
export function reminderParts(
	minutes: number,
	anchor: ReminderAnchor | null
): { amount: number; unit: ReminderUnit } {
	if (anchor && minutes >= 28 * 1440) {
		for (let months = 1; months <= MAX_REMINDER_MONTHS; months += 1) {
			let candidate: number;
			try {
				candidate = reminderMinutes(months, 'months', anchor);
			} catch {
				break;
			}
			if (candidate === minutes) return { amount: months, unit: 'months' };
			if (candidate > minutes) break;
		}
	}
	if (minutes > 0 && minutes % 1440 === 0)
		return { amount: minutes / 1440, unit: 'days' };
	if (minutes > 0 && minutes % 60 === 0)
		return { amount: minutes / 60, unit: 'hours' };
	return { amount: minutes, unit: 'minutes' };
}

/** Preset labels name the entry kind for the zero-offset choice. */
export function reminderPresetLabel(
	minutes: number,
	kind: 'event' | 'task' | 'entry' = 'entry'
): string | null {
	if (minutes === 0) return `At time of ${kind}`;
	return (
		reminderPresets.find((entry) => entry.minutes === minutes)?.label ?? null
	);
}

export function describeReminder(
	minutes: number,
	anchor: ReminderAnchor | null,
	kind: 'event' | 'task' | 'entry' = 'entry'
): string {
	const preset = reminderPresetLabel(minutes, kind);
	if (preset) return preset;
	const { amount, unit } = reminderParts(minutes, anchor);
	const noun = unit.slice(0, -1);
	return `${amount} ${amount === 1 ? noun : unit} before`;
}

export function editorReminderIndex(
	reminders: readonly Reminder[] | undefined
): number {
	return reminders?.findIndex((reminder) => reminder.method === 'popup') ?? -1;
}

/** The single popup reminder the editor manages, or null. */
export function editorReminderMinutes(
	reminders: readonly Reminder[] | undefined
): number | null {
	const index = editorReminderIndex(reminders);
	return index === -1 ? null : (reminders?.[index]?.minutes ?? null);
}

/** Replaces, inserts, or removes the managed popup reminder, keeping the rest. */
export function withEditorReminder(
	reminders: readonly Reminder[] | undefined,
	minutes: number | null
): Reminder[] {
	const current = reminders ? [...reminders] : [];
	const index = editorReminderIndex(current);
	if (minutes === null) {
		if (index !== -1) current.splice(index, 1);
		return current;
	}
	const reminder: Reminder = { method: 'popup', minutes };
	if (index === -1) current.unshift(reminder);
	else current[index] = reminder;
	return current;
}

export function additionalReminderCount(
	reminders: readonly Reminder[] | undefined
): number {
	if (!reminders?.length) return 0;
	return reminders.length - (editorReminderIndex(reminders) === -1 ? 0 : 1);
}

export function parseAllDayReminderTime(
	value: unknown
): Temporal.PlainTime | null {
	if (typeof value !== 'string' || !/^\d{2}:\d{2}$/.test(value)) return null;
	try {
		return Temporal.PlainTime.from(value, { overflow: 'reject' });
	} catch {
		return null;
	}
}

/**
 * All-day reminders always arrive at the device's all-day reminder time: on
 * the entry's date for sub-day offsets, otherwise that many whole days before.
 */
export function allDayReminderTrigger(
	date: Temporal.PlainDate,
	minutes: number,
	allDayReminderTime: string | Temporal.PlainTime,
	timeZone: string
): Temporal.ZonedDateTime {
	const time =
		typeof allDayReminderTime === 'string'
			? (parseAllDayReminderTime(allDayReminderTime) ??
				Temporal.PlainTime.from(defaultAllDayReminderTime))
			: allDayReminderTime;
	return date
		.subtract({ days: Math.floor(Math.max(0, minutes) / 1440) })
		.toZonedDateTime({ timeZone, plainTime: time });
}

export function reminderTrigger(
	item: Pick<CalendarItem, 'kind' | 'start' | 'task'>,
	minutes: number,
	device: { timeZone: string; allDayReminderTime: string }
): Temporal.Instant | null {
	const anchor = reminderAnchor(item);
	if (!anchor) return null;
	if (anchor instanceof Temporal.PlainDate)
		return allDayReminderTrigger(
			anchor,
			minutes,
			device.allDayReminderTime,
			device.timeZone
		).toInstant();
	return anchor.subtract({ minutes }).toInstant();
}

/** Formats an `HH:MM` all-day reminder time for display. */
export function formatAllDayReminderTime(
	value: string,
	timeFormat: '12-hour' | '24-hour'
): string {
	const time =
		parseAllDayReminderTime(value) ??
		Temporal.PlainTime.from(defaultAllDayReminderTime);
	if (timeFormat === '24-hour')
		return time.toString({ smallestUnit: 'minute' });
	const hour = time.hour % 12 === 0 ? 12 : time.hour % 12;
	return `${hour}:${String(time.minute).padStart(2, '0')} ${time.hour < 12 ? 'AM' : 'PM'}`;
}

export function reminderLimitError(
	minutes: number,
	limit: number | undefined
): string | null {
	if (!Number.isSafeInteger(minutes) || minutes <= 0)
		return 'Enter a whole number greater than zero.';
	const maximum = limit ?? MAX_REMINDER_MINUTES;
	if (minutes > maximum) {
		if (maximum === GOOGLE_MAX_REMINDER_MINUTES)
			return 'Google reminders cannot be more than 4 weeks before.';
		return 'Reminders cannot be more than 12 months before.';
	}
	return null;
}
