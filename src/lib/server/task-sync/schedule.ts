import ICAL from 'ical.js';
import type { calendar_v3 } from 'googleapis';
import { Temporal } from 'temporal-polyfill';
import { getProperty, getValue, isTime } from '../ical/shared.js';

type DateValue = InstanceType<typeof Temporal.PlainDate>;
type ZonedValue = InstanceType<typeof Temporal.ZonedDateTime>;

export type SyncSchedule =
	| { kind: 'date'; start: DateValue; end: DateValue }
	| { kind: 'timed'; start: ZonedValue; end: ZonedValue };

function taskTime(
	time: ICAL.Time,
	property: ICAL.Property | null,
	floatingZone: string
): DateValue | ZonedValue {
	if (time.isDate)
		return Temporal.PlainDate.from({
			year: time.year,
			month: time.month,
			day: time.day
		});
	const tzid = property?.getParameter('tzid');
	const zone =
		typeof tzid === 'string'
			? tzid
			: time.zone?.tzid && time.zone.tzid !== 'floating'
				? time.zone.tzid
				: floatingZone;
	return Temporal.PlainDateTime.from({
		year: time.year,
		month: time.month,
		day: time.day,
		hour: time.hour,
		minute: time.minute,
		second: time.second
	}).toZonedDateTime(zone);
}

function checkedSchedule(
	start: DateValue | ZonedValue,
	end: DateValue | ZonedValue
): SyncSchedule {
	if (
		start instanceof Temporal.PlainDate &&
		end instanceof Temporal.PlainDate
	) {
		if (Temporal.PlainDate.compare(start, end) >= 0)
			throw new TypeError('Schedule end must follow start');
		return { kind: 'date', start, end };
	}
	if (
		start instanceof Temporal.ZonedDateTime &&
		end instanceof Temporal.ZonedDateTime
	) {
		if (Temporal.ZonedDateTime.compare(start, end) >= 0)
			throw new TypeError('Schedule end must follow start');
		return { kind: 'timed', start, end };
	}
	throw new TypeError('Schedule start and end have different date types');
}

export function caldavTaskSchedule(
	task: ICAL.Component,
	floatingZone: string
): SyncSchedule | null {
	if (task.name !== 'vtodo') throw new TypeError('Expected a CalDAV task');
	const startValue = getValue(task, 'dtstart');
	const dueValue = getValue(task, 'due');
	const duration = getValue(task, 'duration');
	if (startValue != null && !isTime(startValue))
		throw new TypeError('Task start is invalid');
	if (dueValue != null && !isTime(dueValue))
		throw new TypeError('Task due is invalid');
	if (duration != null && !(duration instanceof ICAL.Duration))
		throw new TypeError('Task duration is invalid');
	if (dueValue && duration)
		throw new TypeError('Task has both due and duration');
	if (!startValue && duration)
		throw new TypeError('Task duration requires a start');
	if (!startValue && !dueValue) return null;

	const start = startValue
		? taskTime(startValue, getProperty(task, 'dtstart'), floatingZone)
		: null;
	const due = dueValue
		? taskTime(dueValue, getProperty(task, 'due'), floatingZone)
		: null;
	if (
		start instanceof Temporal.PlainDate ||
		due instanceof Temporal.PlainDate
	) {
		if (
			(start && !(start instanceof Temporal.PlainDate)) ||
			(due && !(due instanceof Temporal.PlainDate))
		)
			throw new TypeError('Task start and due have different date types');
		const dateStart = start ?? due;
		if (!dateStart) throw new TypeError('Task date is missing');
		let end: DateValue;
		if (due) end = due.add({ days: 1 });
		else if (duration && startValue) {
			const durationEnd = startValue.clone();
			durationEnd.addDuration(duration);
			const mapped = taskTime(
				durationEnd,
				getProperty(task, 'dtstart'),
				floatingZone
			);
			if (!(mapped instanceof Temporal.PlainDate))
				throw new TypeError('Task date duration is invalid');
			end = mapped;
		} else end = dateStart.add({ days: 1 });
		return checkedSchedule(dateStart, end);
	}
	if (start && !(start instanceof Temporal.ZonedDateTime))
		throw new TypeError('Task start is invalid');
	if (due && !(due instanceof Temporal.ZonedDateTime))
		throw new TypeError('Task due is invalid');
	if (start && due) return checkedSchedule(start, due);
	if (start && duration && startValue) {
		const durationEnd = startValue.clone();
		durationEnd.addDuration(duration);
		return checkedSchedule(
			start,
			taskTime(durationEnd, getProperty(task, 'dtstart'), floatingZone)
		);
	}
	if (start) return checkedSchedule(start, start.add({ minutes: 30 }));
	if (due) return checkedSchedule(due.subtract({ minutes: 30 }), due);
	throw new TypeError('Task schedule is invalid');
}

export function googleEventTime(
	value: calendar_v3.Schema$EventDateTime,
	fallbackTimeZone: string
): DateValue | ZonedValue {
	if (value.date && !value.dateTime) return Temporal.PlainDate.from(value.date);
	if (!value.dateTime || value.date)
		throw new TypeError('Google event schedule is invalid');
	const dateTime = value.dateTime;
	if (/(?:Z|[+-]\d{2}:\d{2})$/i.test(dateTime)) {
		const instant = Temporal.Instant.from(dateTime);
		return instant.toZonedDateTimeISO(value.timeZone || fallbackTimeZone);
	}
	if (!value.timeZone) throw new TypeError('Google event time zone is missing');
	return Temporal.PlainDateTime.from(dateTime).toZonedDateTime(value.timeZone, {
		disambiguation: 'reject'
	});
}

export function googleEventSchedule(
	event: calendar_v3.Schema$Event,
	fallbackTimeZone = 'UTC'
): SyncSchedule {
	if (event.endTimeUnspecified)
		throw new TypeError('Google event has an unspecified end time');
	if (!event.start || !event.end)
		throw new TypeError('Google event schedule is missing');
	return checkedSchedule(
		googleEventTime(event.start, fallbackTimeZone),
		googleEventTime(event.end, fallbackTimeZone)
	);
}

export function googleSchedulePatch(
	schedule: SyncSchedule
): Required<Pick<calendar_v3.Schema$Event, 'start' | 'end'>> {
	if (schedule.kind === 'date')
		return {
			start: { date: schedule.start.toString() },
			end: { date: schedule.end.toString() }
		};
	const value = (date: ZonedValue): calendar_v3.Schema$EventDateTime => ({
		dateTime: date.toString({ timeZoneName: 'never' }),
		...(!/^[+-]/.test(date.timeZoneId) ? { timeZone: date.timeZoneId } : {})
	});
	return { start: value(schedule.start), end: value(schedule.end) };
}

export function sameSchedule(a: SyncSchedule, b: SyncSchedule): boolean {
	if (a.kind === 'date' && b.kind === 'date')
		return a.start.equals(b.start) && a.end.equals(b.end);
	if (a.kind === 'timed' && b.kind === 'timed')
		return (
			Temporal.ZonedDateTime.compare(a.start, b.start) === 0 &&
			Temporal.ZonedDateTime.compare(a.end, b.end) === 0
		);
	return false;
}
