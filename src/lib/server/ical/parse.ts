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
import { readRecurrenceRule as recurrenceRule } from './recurrence.js';
import { readAlarms } from './alarms.js';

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
	if (item.start === null || item.end === null) return false;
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

function taskDateValue(
	component: ICAL.Component,
	name: 'dtstart' | 'due',
	source: ServerSource
): CalendarDateTime | null {
	const value = getValue(component, name);
	return isTime(value)
		? toCalendarDateTime(value, getProperty(component, name), source)
		: null;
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
	const isUndatedTask =
		component.name === 'vtodo' &&
		!isTime(getValue(component, 'dtstart')) &&
		!isTime(getValue(component, 'due'));
	let startValue: CalendarDateTime | null = null;
	let end: CalendarDateTime | null = null;
	let timing: TaskInfo['timing'] | null = isUndatedTask ? 'undated' : null;
	if (!isUndatedTask) {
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
				if (!isTime(start))
					itemStartTime.adjust(0, 0, -DEFAULT_TASK_MINUTES, 0);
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
		startValue = toCalendarDateTime(itemStartTime, startProperty, source);
		end = toCalendarDateTime(itemEndTime, endProperty ?? startProperty, source);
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
		kind: component.name === 'vtodo' ? 'task' : 'event',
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
		task:
			component.name === 'vtodo'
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
						timing: timing ?? 'start-only',
						start: taskDateValue(component, 'dtstart', source),
						due: taskDateValue(component, 'due', source)
					}
				: null,
		location: textProperty(component, 'location'),
		description: textProperty(component, 'description'),
		timeZone:
			startValue instanceof Temporal.ZonedDateTime
				? startValue.timeZoneId
				: null,
		recurrenceRule: recurrenceRule(component),
		reminders: readAlarms(component),
		participants: participants(component)
	};
	return correctCalendarItem(item);
}

type ICALTime = InstanceType<typeof ICAL.Time>;
type OccurrenceDetails = ReturnType<
	InstanceType<typeof ICAL.Event>['getOccurrenceDetails']
>;

export function occurrenceDetails(
	event: ICAL.Event,
	occurrence: ICAL.Time | ICAL.Period
): OccurrenceDetails {
	if (occurrence instanceof ICAL.Period) {
		const details = event.getOccurrenceDetails(occurrence.start);
		if (details.item === event) details.endDate = occurrence.getEnd();
		return details;
	}
	return event.getOccurrenceDetails(occurrence);
}

export const MAX_OCCURRENCE_ITERATIONS = 10_000;

/** Copies a series master and moves its dates to one occurrence. */
export function occurrenceComponent(
	master: ICAL.Component,
	occurrenceStart: ICALTime
): ICAL.Component {
	const clone = new ICAL.Component(
		JSON.parse(JSON.stringify(master.toJSON())) as unknown[]
	);
	const startProperty = clone.getFirstProperty('dtstart');
	const originalStart = startProperty?.getFirstValue();
	if (!startProperty || !isTime(originalStart)) return clone;
	if (originalStart.compare(occurrenceStart) === 0) return clone;
	for (const name of ['dtend', 'due']) {
		const property = clone.getFirstProperty(name);
		const value = property?.getFirstValue();
		if (property && isTime(value)) {
			const shifted = occurrenceStart.clone();
			shifted.isDate = value.isDate;
			shifted.addDuration(value.subtractDateTz(originalStart));
			property.setValue(shifted);
		}
	}
	const start = occurrenceStart.clone();
	start.isDate = originalStart.isDate;
	startProperty.setValue(start);
	return clone;
}

export function relatedExceptions(
	master: ICAL.Component,
	exceptions: ICAL.Component[]
): ICAL.Component[] {
	const uid = getValue(master, 'uid');
	return exceptions.filter((exception) => getValue(exception, 'uid') === uid);
}

export function isRecurringMaster(
	master: ICAL.Component,
	event: InstanceType<typeof ICAL.Event>
): boolean {
	return isTime(getValue(master, 'dtstart')) && event.isRecurring();
}

function occurrenceItem(
	master: ICAL.Component,
	event: InstanceType<typeof ICAL.Event>,
	details: OccurrenceDetails,
	calendar: Calendar,
	source: ServerSource,
	href: string,
	etag: string | null
): CalendarItem | null {
	const isException = details.item !== event;
	const component = isException
		? details.item.component
		: occurrenceComponent(master, details.startDate);
	if (!isException && master.name === 'vevent') {
		if (component.hasProperty('duration'))
			component.updatePropertyWithValue(
				'duration',
				details.endDate.subtractDate(details.startDate)
			);
		else component.updatePropertyWithValue('dtend', details.endDate);
	}
	const item = componentForItem(component, calendar, source, href, etag, {
		recurrenceId: details.recurrenceId.toString(),
		isException,
		seriesId: ''
	});
	return item ? { ...item, recurrenceRule: recurrenceRule(master) } : null;
}

function occurrenceStatus(details: OccurrenceDetails): string {
	return valuesAsStrings(getValue(details.item.component, 'status'));
}

function isOpenStatus(status: string): boolean {
	return status !== 'COMPLETED' && status !== 'CANCELLED';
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
	const startRange = Temporal.Instant.from(from).epochMilliseconds;
	const endRange = Temporal.Instant.from(to).epochMilliseconds;
	for (const kind of ['vevent', 'vtodo']) {
		const components = root.getAllSubcomponents(kind);
		const masters = components.filter(
			(component) => !component.hasProperty('recurrence-id')
		);
		const exceptions = components.filter((component) =>
			component.hasProperty('recurrence-id')
		);
		for (const master of masters) {
			const event = new ICAL.Event(master, {
				exceptions: relatedExceptions(master, exceptions)
			});
			if (!isRecurringMaster(master, event)) {
				const item = componentForItem(master, calendar, source, href, etag);
				if (item && overlapsRange(item, from, to)) items.push(item);
				continue;
			}
			const iterator = event.iterator();
			for (let count = 0; count < MAX_OCCURRENCE_ITERATIONS; count++) {
				const occurrence = iterator.next();
				if (!occurrence) break;
				const details = occurrenceDetails(event, occurrence);
				if (details.startDate.toJSDate().getTime() >= endRange) break;
				const occurrenceEnd = Math.max(
					details.endDate.toJSDate().getTime(),
					details.startDate.toJSDate().getTime() + 86_400_000
				);
				if (occurrenceEnd <= startRange) continue;
				const item = occurrenceItem(
					master,
					event,
					details,
					calendar,
					source,
					href,
					etag
				);
				if (item && overlapsRange(item, from, to)) items.push(item);
			}
		}
		for (const exception of exceptions) {
			const item = componentForItem(exception, calendar, source, href, etag);
			const master = masters.find(
				(entry) => getValue(entry, 'uid') === getValue(exception, 'uid')
			);
			if (
				item &&
				overlapsRange(item, from, to) &&
				!items.some((entry) => entry.id === item.id)
			) {
				items.push({
					...item,
					recurrenceRule: master ? recurrenceRule(master) : null
				});
			}
		}
	}
	return items;
}

/**
 * Parses an object for search results: one item per series. Non-recurring
 * components are returned as-is; recurring series return the first occurrence
 * starting at or after `now`, or the last occurrence when the series ended.
 */
export function parseSearchObject(
	data: string,
	calendar: Calendar,
	source: ServerSource,
	href: string,
	etag: string | null,
	now: string
): CalendarItem[] {
	const root = new ICAL.Component(ICAL.parse(data));
	const nowMs = Temporal.Instant.from(now).epochMilliseconds;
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
			const event = new ICAL.Event(master, {
				exceptions: relatedExceptions(master, exceptions)
			});
			if (!isRecurringMaster(master, event)) {
				const item = componentForItem(master, calendar, source, href, etag);
				if (item) items.push(item);
				continue;
			}
			let chosen: OccurrenceDetails | null = null;
			const iterator = event.iterator();
			for (let count = 0; count < MAX_OCCURRENCE_ITERATIONS; count++) {
				const occurrence = iterator.next();
				if (!occurrence) break;
				chosen = occurrenceDetails(event, occurrence);
				if (chosen.startDate.toJSDate().getTime() >= nowMs) break;
			}
			if (!chosen) continue;
			const item = occurrenceItem(
				master,
				event,
				chosen,
				calendar,
				source,
				href,
				etag
			);
			if (item) items.push(item);
		}
	}
	return items;
}

export interface TaskWindow {
	/** Occurrences starting from here through `to` are all returned. */
	from: string;
	to: string;
}

/**
 * Parses every task in an object for task views. Non-recurring tasks are
 * returned regardless of date. Recurring series return the latest open
 * occurrence before the window, every occurrence inside it, the first open
 * occurrence after it, and completed overrides.
 */
export function parseTaskObject(
	data: string,
	calendar: Calendar,
	source: ServerSource,
	href: string,
	etag: string | null,
	window: TaskWindow
): CalendarItem[] {
	const root = new ICAL.Component(ICAL.parse(data));
	const components = root.getAllSubcomponents('vtodo');
	const masters = components.filter(
		(component) => !component.hasProperty('recurrence-id')
	);
	const exceptions = components.filter((component) =>
		component.hasProperty('recurrence-id')
	);
	const windowStart = Temporal.Instant.from(window.from).epochMilliseconds;
	const windowEnd = Temporal.Instant.from(window.to).epochMilliseconds;
	const items: CalendarItem[] = [];
	for (const master of masters) {
		const event = new ICAL.Event(master, {
			exceptions: relatedExceptions(master, exceptions)
		});
		if (!isRecurringMaster(master, event)) {
			const item = componentForItem(master, calendar, source, href, etag);
			if (item) items.push(item);
			continue;
		}
		if (!isOpenStatus(valuesAsStrings(getValue(master, 'status')))) continue;
		const selected: OccurrenceDetails[] = [];
		let missed: OccurrenceDetails | null = null;
		const iterator = event.iterator();
		for (let count = 0; count < MAX_OCCURRENCE_ITERATIONS; count++) {
			const occurrence = iterator.next();
			if (!occurrence) break;
			const details = occurrenceDetails(event, occurrence);
			const start = details.startDate.toJSDate().getTime();
			const status = occurrenceStatus(details);
			if (start < windowStart) {
				if (isOpenStatus(status)) missed = details;
				else if (status === 'COMPLETED') selected.push(details);
			} else if (start < windowEnd) {
				selected.push(details);
			} else if (isOpenStatus(status)) {
				selected.push(details);
				break;
			}
		}
		if (missed) selected.unshift(missed);
		for (const details of selected) {
			const item = occurrenceItem(
				master,
				event,
				details,
				calendar,
				source,
				href,
				etag
			);
			if (item) items.push(item);
		}
	}
	for (const exception of exceptions) {
		const item = componentForItem(exception, calendar, source, href, etag);
		const master = masters.find(
			(entry) => getValue(entry, 'uid') === getValue(exception, 'uid')
		);
		if (
			item?.task?.status === 'COMPLETED' &&
			!items.some((entry) => entry.id === item.id)
		) {
			items.push({
				...item,
				recurrenceRule: master ? recurrenceRule(master) : null
			});
		}
	}
	return items;
}
