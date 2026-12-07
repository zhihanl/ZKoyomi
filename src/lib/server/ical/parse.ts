import ICAL from 'ical.js';
import { Temporal } from 'temporal-polyfill';
import { correctCalendarItem } from '../../calendar/item.js';
import { encodeItemId, encodeSeriesId } from '../../calendar/identity.js';
import type {
	Calendar,
	CalendarItem,
	CalendarDateTime,
	TaskInfo
} from '../../calendar/types.js';
import type { ServerSource } from '../sources.js';
import { getProperty, getValue, isTime } from './shared.js';

const DEFAULT_TASK_MINUTES = 30;

function toCalendarDateTime(
	time: InstanceType<typeof ICAL.Time>,
	property: ICAL.Property | null,
	source: ServerSource
): CalendarDateTime {
	if (time.isDate) {
		return Temporal.PlainDate.from(
			`${time.year.toString().padStart(4, '0')}-${time.month.toString().padStart(2, '0')}-${time.day.toString().padStart(2, '0')}`
		);
	}
	const tzid = property?.getParameter('tzid');
	if (typeof tzid === 'string') {
		const local = Temporal.PlainDateTime.from({
			year: time.year,
			month: time.month,
			day: time.day,
			hour: time.hour,
			minute: time.minute,
			second: time.second
		});
		return local.toZonedDateTime(tzid);
	}
	const zone = time.zone?.tzid;
	const instant = Temporal.Instant.fromEpochMilliseconds(
		time.toJSDate().getTime()
	);
	const timeZone =
		typeof zone === 'string' && zone && zone !== 'floating'
			? zone
			: (source.displayTimeZone ?? 'UTC');
	try {
		return instant.toZonedDateTimeISO(timeZone);
	} catch {
		return instant.toZonedDateTimeISO('UTC');
	}
}

function durationEnd(
	start: InstanceType<typeof ICAL.Time>,
	component: ICAL.Component
): InstanceType<typeof ICAL.Time> | null {
	const duration = getValue(component, 'duration');
	if (duration instanceof ICAL.Duration) {
		const end = start.clone();
		end.addDuration(duration);
		return end;
	}
	return null;
}

function valuesAsStrings(value: unknown): string {
	return typeof value === 'string' ? value : '';
}

function textProperty(component: ICAL.Component, name: string): string | null {
	const value = getValue(component, name);
	return typeof value === 'string' && value.length > 0 ? value : null;
}

function recurrenceRule(
	component: ICAL.Component
): CalendarItem['recurrenceRule'] {
	const property = component.getFirstProperty('rrule');
	const value = property?.getFirstValue();
	if (!(value instanceof ICAL.Recur)) return null;
	const frequency = String(value.freq).toLowerCase();
	if (!['daily', 'weekly', 'monthly', 'yearly'].includes(frequency)) {
		return { frequency: 'none', custom: value.toString() };
	}
	const interval =
		typeof value.interval === 'number' && value.interval > 0
			? value.interval
			: 1;
	const complex =
		value.count ||
		value.until ||
		(value.parts && Object.keys(value.parts).length > 0);
	return {
		frequency: frequency as 'daily' | 'weekly' | 'monthly' | 'yearly',
		interval,
		...(complex ? { custom: value.toString() } : {})
	};
}

function reminders(component: ICAL.Component): CalendarItem['reminders'] {
	return component.getAllSubcomponents('valarm').flatMap((alarm) => {
		const trigger = alarm.getFirstProperty('trigger');
		const value = trigger?.getFirstValue();
		if (!(value instanceof ICAL.Duration)) return [];
		const minutes = Math.abs(
			value.weeks * 10080 + value.days * 1440 + value.hours * 60 + value.minutes
		);
		const action = alarm.getFirstPropertyValue('action');
		return [
			{
				method: action === 'EMAIL' ? ('email' as const) : ('popup' as const),
				minutes
			}
		];
	});
}

function participants(component: ICAL.Component): CalendarItem['participants'] {
	return component.getAllProperties('attendee').flatMap((property) => {
		const value = property.getFirstValue();
		if (typeof value !== 'string') return [];
		const email = value.replace(/^mailto:/i, '');
		const name = property.getParameter('cn');
		const optional = property.getParameter('role') === 'OPT-PARTICIPANT';
		return [
			{
				email,
				...(typeof name === 'string' ? { name } : {}),
				optional
			}
		];
	});
}

function overlapsRange(item: CalendarItem, from: string, to: string): boolean {
	const rangeStart = Temporal.Instant.from(from);
	const rangeEnd = Temporal.Instant.from(to);
	const start = item.allDay
		? (item.start as InstanceType<typeof Temporal.PlainDate>)
				.toZonedDateTime('UTC')
				.toInstant()
		: (item.start as InstanceType<typeof Temporal.ZonedDateTime>).toInstant();
	const end = item.allDay
		? (item.end as InstanceType<typeof Temporal.PlainDate>)
				.toZonedDateTime('UTC')
				.toInstant()
		: (item.end as InstanceType<typeof Temporal.ZonedDateTime>).toInstant();
	return (
		Temporal.Instant.compare(start, rangeEnd) < 0 &&
		Temporal.Instant.compare(end, rangeStart) > 0
	);
}

function componentForItem(
	component: ICAL.Component,
	calendar: Calendar,
	source: ServerSource,
	href: string,
	etag: string | null,
	recurrence?: { recurrenceId: string; isException: boolean; seriesId: string }
): CalendarItem | null {
	if (valuesAsStrings(getValue(component, 'status')) === 'CANCELLED')
		return null;
	const uid = valuesAsStrings(getValue(component, 'uid'));
	const due = getValue(component, 'due');
	let start = getValue(component, 'dtstart');
	const isTask = component.name === 'vtodo';
	const hasStartProperty = isTime(start);
	if (!isTime(start) && isTask && isTime(due)) {
		start = due.clone();
		if (!due.isDate)
			(start as InstanceType<typeof ICAL.Time>).adjust(
				0,
				0,
				-DEFAULT_TASK_MINUTES,
				0
			);
	}
	if (!isTime(start)) return null;
	const startProperty = getProperty(component, 'dtstart');
	const endValue = getValue(
		component,
		component.name === 'vtodo' ? 'due' : 'dtend'
	);
	const durationEndValue = durationEnd(start, component);
	const dateValues = [start, isTime(due) ? due : null].filter(
		(value): value is InstanceType<typeof ICAL.Time> => value !== null
	);
	const dateOnly = isTask && dateValues.some((value) => value.isDate);
	let itemStartTime = start;
	let itemEndTime: InstanceType<typeof ICAL.Time> | null = isTime(endValue)
		? endValue
		: durationEndValue;
	let timing: TaskInfo['timing'] | null = null;
	if (isTask) {
		if (dateOnly) {
			const startDate = isTime(start) && start.isDate ? start : null;
			const dueDate = isTime(due) && due.isDate ? due : null;
			const earlier =
				startDate && dueDate
					? startDate.compare(dueDate) <= 0
						? startDate
						: dueDate
					: (startDate ?? dueDate);
			const later =
				startDate && dueDate
					? startDate.compare(dueDate) >= 0
						? startDate
						: dueDate
					: (startDate ?? dueDate);
			if (!earlier || !later) return null;
			itemStartTime = earlier;
			itemEndTime = later.clone();
			itemEndTime.adjust(1, 0, 0, 0);
			timing = 'date';
		} else if (isTime(due)) {
			itemStartTime = isTime(start) ? start : due.clone();
			if (!isTime(start)) itemStartTime.adjust(0, 0, -DEFAULT_TASK_MINUTES, 0);
			itemEndTime = due;
			timing = hasStartProperty
				? durationEndValue
					? 'start-duration'
					: 'start-due'
				: 'due-only';
		} else if (durationEndValue) {
			itemEndTime = durationEndValue;
			timing = 'start-duration';
		} else {
			itemEndTime = start.clone();
			itemEndTime.adjust(0, 0, DEFAULT_TASK_MINUTES, 0);
			timing = 'start-only';
		}
	}
	if (!itemEndTime) {
		itemEndTime = start.clone();
		if (start.isDate) itemEndTime.adjust(1, 0, 0, 0);
	}
	const endProperty = getProperty(
		component,
		isTask && isTime(due) ? 'due' : 'dtend'
	);
	const startValue = toCalendarDateTime(itemStartTime, startProperty, source);
	let end = toCalendarDateTime(
		itemEndTime,
		endProperty ?? startProperty,
		source
	);
	if (
		startValue instanceof Temporal.PlainDate &&
		end instanceof Temporal.PlainDate
	) {
		if (end.equals(startValue)) end = end.add({ days: 1 });
	} else if (
		startValue instanceof Temporal.ZonedDateTime &&
		end instanceof Temporal.ZonedDateTime &&
		Temporal.ZonedDateTime.compare(end, startValue) <= 0
	) {
		end = startValue.add({ minutes: DEFAULT_TASK_MINUTES });
	}
	const recurrenceIdValue = getValue(component, 'recurrence-id');
	const recurrenceId = isTime(recurrenceIdValue)
		? recurrenceIdValue.toString()
		: recurrence?.recurrenceId;
	const objectRef = { href, uid: uid || href };
	const seriesId = encodeSeriesId({ calendarId: calendar.id, objectRef });
	const taskStatus = valuesAsStrings(getValue(component, 'status'));
	const item: CalendarItem = {
		id: encodeItemId({
			calendarId: calendar.id,
			objectRef,
			recurrenceId: recurrenceId ?? null
		}),
		calendarId: calendar.id,
		kind: isTask ? 'task' : 'event',
		title: valuesAsStrings(getValue(component, 'summary')),
		allDay: startValue instanceof Temporal.PlainDate,
		start: startValue,
		end,
		readOnly: calendar.readOnly,
		etag,
		recurrence: recurrenceId
			? {
					seriesId,
					recurrenceId,
					isException:
						recurrence?.isException ?? component.hasProperty('recurrence-id')
				}
			: recurrence
				? {
						seriesId,
						recurrenceId: recurrence.recurrenceId,
						isException: recurrence.isException
					}
				: null,
		task: isTask
			? {
					status: taskStatus
						? (taskStatus as TaskInfo['status'])
						: 'NEEDS-ACTION',
					completedAt: isTime(getValue(component, 'completed'))
						? Temporal.Instant.fromEpochMilliseconds(
								(
									getValue(component, 'completed') as InstanceType<
										typeof ICAL.Time
									>
								)
									.toJSDate()
									.getTime()
							)
						: null,
					timing: timing ?? 'start-only'
				}
			: null,
		location: textProperty(component, 'location'),
		description: textProperty(component, 'description'),
		timeZone:
			startValue instanceof Temporal.ZonedDateTime
				? startValue.timeZoneId
				: null,
		recurrenceRule: recurrenceRule(component),
		reminders: reminders(component),
		participants: participants(component)
	};
	return correctCalendarItem(item);
}

export function parseCalendarObject(
	data: string,
	calendar: Calendar,
	source: ServerSource,
	href: string,
	etag: string | null,
	from: string,
	to: string
): CalendarItem[] {
	const root = new ICAL.Component(ICAL.parse(data));
	const items: CalendarItem[] = [];
	for (const kind of ['vevent', 'vtodo']) {
		const components = root.getAllSubcomponents(kind);
		const masters = components.filter(
			(component) => !component.hasProperty('recurrence-id')
		);
		const exceptions = components.filter((component) =>
			component.hasProperty('recurrence-id')
		);
		for (const master of masters) {
			if (kind === 'vtodo') {
				const item = componentForItem(master, calendar, source, href, etag);
				if (item && overlapsRange(item, from, to)) items.push(item);
				continue;
			}
			const event = new ICAL.Event(master, { exceptions });
			if (!event.isRecurring()) {
				const item = componentForItem(master, calendar, source, href, etag);
				if (item && overlapsRange(item, from, to)) items.push(item);
				continue;
			}
			const startRange = Temporal.Instant.from(from).epochMilliseconds;
			const endRange = Temporal.Instant.from(to).epochMilliseconds;
			const iterator = event.iterator();
			for (let count = 0; count < 10_000; count++) {
				const occurrence = iterator.next();
				if (!occurrence) break;
				const details = event.getOccurrenceDetails(occurrence);
				const occurrenceStart = details.startDate.toJSDate().getTime();
				if (occurrenceStart >= endRange) break;
				if (details.endDate.toJSDate().getTime() <= startRange) continue;
				const recurrenceId = details.recurrenceId.toString();
				const item = componentForItem(
					details.item.component,
					calendar,
					source,
					href,
					etag,
					{ recurrenceId, isException: details.item !== event, seriesId: '' }
				);
				if (item) items.push(item);
			}
		}
	}
	return items;
}
