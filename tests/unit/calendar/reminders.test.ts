import { describe, expect, it } from 'vitest';
import { Temporal } from 'temporal-polyfill';
import {
	GOOGLE_MAX_REMINDER_MINUTES,
	MAX_REMINDER_MINUTES,
	allDayReminderTrigger,
	describeReminder,
	formatAllDayReminderTime,
	parseAllDayReminderTime,
	reminderAnchor,
	reminderLimitError,
	reminderMinutes,
	reminderParts,
	reminderTrigger,
	withEditorReminder
} from '#lib/calendar/reminders.js';
import type { CalendarItem } from '#lib/calendar/types.js';

const zoned = (value: string) =>
	Temporal.ZonedDateTime.from(`${value}[America/Denver]`);

function task(
	start: CalendarItem['start'],
	due: CalendarItem['start']
): Pick<CalendarItem, 'kind' | 'start' | 'task'> {
	return {
		kind: 'task',
		start: start ?? due,
		task: {
			status: 'NEEDS-ACTION',
			completedAt: null,
			timing: 'start-due',
			start,
			due
		}
	};
}

describe('reminder helpers', () => {
	it('anchors events and tasks to their start and due-only tasks to their due time', () => {
		const start = zoned('2026-03-31T09:00');
		const due = zoned('2026-03-31T17:00');
		expect(reminderAnchor({ kind: 'event', start, task: null })).toBe(start);
		expect(reminderAnchor(task(start, due))).toBe(start);
		expect(reminderAnchor(task(start, null))).toBe(start);
		expect(reminderAnchor(task(null, due))).toBe(due);
		expect(reminderAnchor(task(null, null))).toBeNull();
	});

	it('converts amounts and units, counting months back by calendar', () => {
		const anchor = Temporal.PlainDateTime.from('2026-03-31T09:00');
		expect(reminderMinutes(3, 'days', anchor)).toBe(4320);
		expect(reminderMinutes(2, 'hours', anchor)).toBe(120);
		// March 31 minus one month clamps to February 28 (31 days).
		expect(reminderMinutes(1, 'months', anchor)).toBe(31 * 1440);
		expect(
			reminderMinutes(1, 'months', Temporal.PlainDate.from('2026-05-01'))
		).toBe(30 * 1440);
		expect(() => reminderMinutes(0, 'days', anchor)).toThrow(/positive/);
		expect(() => reminderMinutes(1.5, 'days', anchor)).toThrow(/positive/);
	});

	it('summarizes offsets in the largest exact unit', () => {
		const anchor = Temporal.PlainDateTime.from('2026-03-31T09:00');
		expect(describeReminder(60, anchor)).toBe('1 hour before');
		expect(describeReminder(90, anchor)).toBe('90 minutes before');
		expect(describeReminder(4320, anchor)).toBe('3 days before');
		expect(describeReminder(31 * 1440, anchor)).toBe('1 month before');
		expect(reminderParts(31 * 1440, anchor)).toEqual({
			amount: 1,
			unit: 'months'
		});
		// After moving to July 15 (June has 30 days) the offset is no longer a month.
		expect(
			describeReminder(
				31 * 1440,
				Temporal.PlainDateTime.from('2026-07-15T09:00')
			)
		).toBe('31 days before');
		expect(reminderParts(90, anchor)).toEqual({ amount: 90, unit: 'minutes' });
		expect(describeReminder(0, anchor)).toBe('At time of entry');
		expect(describeReminder(0, anchor, 'event')).toBe('At time of event');
		expect(describeReminder(0, anchor, 'task')).toBe('At time of task');
	});

	it('manages a single popup reminder while preserving the others', () => {
		const email = { method: 'email' as const, minutes: 1440 };
		expect(withEditorReminder([email], 30)).toEqual([
			{ method: 'popup', minutes: 30 },
			email
		]);
		expect(
			withEditorReminder([email, { method: 'popup', minutes: 10 }], 60)
		).toEqual([email, { method: 'popup', minutes: 60 }]);
		expect(
			withEditorReminder([email, { method: 'popup', minutes: 10 }], null)
		).toEqual([email]);
	});

	it('sends all-day reminders at the device time on the right day', () => {
		const date = Temporal.PlainDate.from('2026-12-11');
		const sameDay = allDayReminderTrigger(date, 10, '08:00', 'America/Denver');
		expect(sameDay.toString()).toBe(
			'2026-12-11T08:00:00-07:00[America/Denver]'
		);
		expect(
			allDayReminderTrigger(date, 60, '07:30', 'America/Denver').toString()
		).toBe('2026-12-11T07:30:00-07:00[America/Denver]');
		expect(
			allDayReminderTrigger(date, 1440, '08:00', 'Asia/Tokyo').toString()
		).toBe('2026-12-10T08:00:00+09:00[Asia/Tokyo]');
		expect(
			allDayReminderTrigger(
				date,
				3 * 1440,
				'08:00',
				'America/Denver'
			).toString()
		).toBe('2026-12-08T08:00:00-07:00[America/Denver]');
		expect(
			allDayReminderTrigger(date, 36 * 60, '08:00', 'America/Denver').toString()
		).toBe('2026-12-10T08:00:00-07:00[America/Denver]');
	});

	it('computes triggers for timed and all-day entries', () => {
		const device = { timeZone: 'America/Denver', allDayReminderTime: '08:00' };
		const event = {
			kind: 'event' as const,
			start: zoned('2026-12-11T14:00'),
			task: null
		};
		expect(reminderTrigger(event, 30, device)?.toString()).toBe(
			'2026-12-11T20:30:00Z'
		);
		const timedTask = task(
			zoned('2026-12-11T09:00'),
			zoned('2026-12-11T10:00')
		);
		expect(reminderTrigger(timedTask, 30, device)?.toString()).toBe(
			'2026-12-11T15:30:00Z'
		);
		const dueOnly = task(null, zoned('2026-12-11T17:00'));
		expect(reminderTrigger(dueOnly, 30, device)?.toString()).toBe(
			'2026-12-11T23:30:00Z'
		);
		const allDayTask = task(null, Temporal.PlainDate.from('2026-12-11'));
		expect(reminderTrigger(allDayTask, 1440, device)?.toString()).toBe(
			'2026-12-10T15:00:00Z'
		);
		expect(reminderTrigger(task(null, null), 10, device)).toBeNull();
	});

	it('parses and formats the all-day reminder time', () => {
		expect(parseAllDayReminderTime('08:00')?.toString()).toBe('08:00:00');
		expect(parseAllDayReminderTime('8:00')).toBeNull();
		expect(parseAllDayReminderTime('25:00')).toBeNull();
		expect(parseAllDayReminderTime(800)).toBeNull();
		expect(formatAllDayReminderTime('08:00', '12-hour')).toBe('8:00 AM');
		expect(formatAllDayReminderTime('19:30', '12-hour')).toBe('7:30 PM');
		expect(formatAllDayReminderTime('00:15', '12-hour')).toBe('12:15 AM');
		expect(formatAllDayReminderTime('19:30', '24-hour')).toBe('19:30');
		expect(formatAllDayReminderTime('bad', '24-hour')).toBe('08:00');
	});

	it('reports provider limits', () => {
		expect(reminderLimitError(0, undefined)).toMatch(/greater than zero/);
		expect(
			reminderLimitError(
				GOOGLE_MAX_REMINDER_MINUTES,
				GOOGLE_MAX_REMINDER_MINUTES
			)
		).toBeNull();
		expect(
			reminderLimitError(
				GOOGLE_MAX_REMINDER_MINUTES + 1,
				GOOGLE_MAX_REMINDER_MINUTES
			)
		).toMatch(/4 weeks/);
		expect(reminderLimitError(MAX_REMINDER_MINUTES, undefined)).toBeNull();
		expect(reminderLimitError(MAX_REMINDER_MINUTES + 1, undefined)).toMatch(
			/12 months/
		);
	});
});
