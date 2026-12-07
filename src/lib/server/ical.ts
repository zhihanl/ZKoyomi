import ICAL from 'ical.js';
import { Temporal } from 'temporal-polyfill';
import { correctCalendarItem } from '../calendar/item.js';
import { encodeItemId, encodeSeriesId } from '../calendar/identity.js';
import type {
	Calendar,
	CalendarItem,
	CalendarDateTime,
	TaskInfo
} from '../calendar/types.js';
import type { ServerSource } from './sources.js';

const DEFAULT_TASK_MINUTES = 30;

function isTime(value: unknown): value is InstanceType<typeof ICAL.Time> {
	return value instanceof ICAL.Time;
}

function getValue(component: ICAL.Component, name: string): unknown {
	return component.getFirstPropertyValue(name);
}

function getProperty(
	component: ICAL.Component,
	name: string
): ICAL.Property | null {
	return component.getFirstProperty(name);
}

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
			: null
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

function timeFromWire(
	value: string,
	existing: ICAL.Property
): InstanceType<typeof ICAL.Time> {
	if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
		return ICAL.Time.fromDateString(value);
	}
	let plain: InstanceType<typeof Temporal.ZonedDateTime>;
	try {
		plain = Temporal.ZonedDateTime.from(value);
	} catch {
		const configuredZone = existing.getParameter('tzid');
		plain = Temporal.Instant.from(value).toZonedDateTimeISO(
			typeof configuredZone === 'string' ? configuredZone : 'UTC'
		);
	}
	const tzid = existing.getParameter('tzid');
	const formatted =
		typeof tzid === 'string'
			? plain.toPlainDateTime().toString({ smallestUnit: 'second' })
			: plain.toInstant().toString({ smallestUnit: 'second' });
	return ICAL.Time.fromDateTimeString(formatted, existing);
}

function updateTimeProperty(
	component: ICAL.Component,
	name: string,
	value: string
): void {
	const property = component.getFirstProperty(name);
	if (property) {
		property.setValue(timeFromWire(value, property));
		if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
			property.removeParameter('tzid');
		}
		return;
	}
	const propertyValue = /^\d{4}-\d{2}-\d{2}$/.test(value)
		? ICAL.Time.fromDateString(value)
		: ICAL.Time.fromDateTimeString(
				Temporal.ZonedDateTime.from(value)
					.toInstant()
					.toString({ smallestUnit: 'second' }),
				ICAL.Property.fromString(`${name.toUpperCase()}:20000101T000000Z`)
			);
	component.addProperty(new ICAL.Property(name)).setValue(propertyValue);
}

function shiftTime(
	value: InstanceType<typeof ICAL.Time>,
	deltaMs: number
): InstanceType<typeof ICAL.Time> {
	const shifted = ICAL.Time.fromJSDate(
		new Date(value.toJSDate().getTime() + deltaMs),
		true
	);
	shifted.isDate = value.isDate;
	return shifted;
}

function durationSeconds(start: string, end: string): number {
	const startIsDate = /^\d{4}-\d{2}-\d{2}$/.test(start);
	const endIsDate = /^\d{4}-\d{2}-\d{2}$/.test(end);
	if (startIsDate !== endIsDate) {
		throw new TypeError('Task start and end must both be dates or date-times');
	}
	if (startIsDate) {
		return (
			Temporal.PlainDate.from(end).since(Temporal.PlainDate.from(start)).days *
			86_400
		);
	}
	return (
		(Temporal.Instant.from(end).epochMilliseconds -
			Temporal.Instant.from(start).epochMilliseconds) /
		1000
	);
}

function subtractOneDateDay(value: string): string {
	return Temporal.PlainDate.from(value).subtract({ days: 1 }).toString();
}

function writeTaskTimes(
	component: ICAL.Component,
	patch: { start?: string; end?: string }
): void {
	const start = getValue(component, 'dtstart');
	const due = getValue(component, 'due');
	const hasStart = isTime(start);
	const hasDue = isTime(due);
	const dateShape = (hasStart && start.isDate) || (hasDue && due.isDate);
	const requestedDate =
		(patch.start && /^\d{4}-\d{2}-\d{2}$/.test(patch.start)) ||
		(patch.end && /^\d{4}-\d{2}-\d{2}$/.test(patch.end));

	if (dateShape && requestedDate) {
		if (patch.start) updateTimeProperty(component, 'dtstart', patch.start);
		if (patch.end) {
			updateTimeProperty(component, 'due', subtractOneDateDay(patch.end));
		} else if (patch.start && hasDue && isTime(start)) {
			const delta = Temporal.PlainDate.from(patch.start).since(
				Temporal.PlainDate.from(start.toString().slice(0, 10))
			).days;
			const shiftedDue = Temporal.PlainDate.from(due.toString().slice(0, 10))
				.add({ days: delta })
				.toString();
			updateTimeProperty(component, 'due', shiftedDue);
		}
		return;
	}

	if (dateShape && !requestedDate) {
		if (!patch.start || !patch.end) {
			throw new TypeError(
				'Changing a date task to timed requires start and end'
			);
		}
		updateTimeProperty(component, 'dtstart', patch.start);
		updateTimeProperty(component, 'due', patch.end);
		component.removeAllProperties('duration');
		return;
	}

	const hasDuration = component.hasProperty('duration');
	if (hasDuration) {
		if (patch.end) {
			const effectiveStart =
				patch.start ??
				(isTime(start)
					? Temporal.Instant.fromEpochMilliseconds(start.toJSDate().getTime())
							.toZonedDateTimeISO('UTC')
							.toString()
					: '');
			const seconds = durationSeconds(effectiveStart, patch.end);
			component.updatePropertyWithValue(
				'duration',
				ICAL.Duration.fromSeconds(seconds)
			);
		}
		return;
	}

	if (hasDue && !hasStart) {
		if (patch.start && !patch.end) {
			updateTimeProperty(component, 'dtstart', patch.start);
		}
		if (patch.end) updateTimeProperty(component, 'due', patch.end);
		return;
	}

	if (patch.start) updateTimeProperty(component, 'dtstart', patch.start);
	if (patch.end) updateTimeProperty(component, 'due', patch.end);
}

export function patchCalendarObject(
	data: string,
	locatorUid: string,
	patch: {
		title?: string;
		start?: string;
		end?: string;
		status?: TaskInfo['status'];
		scope?: 'series' | 'occurrence';
	},
	recurrenceId?: string | null
): string {
	const root = new ICAL.Component(ICAL.parse(data));
	const targets = root.getAllSubcomponents().filter((component) => {
		const uid = getValue(component, 'uid');
		return typeof uid === 'string' && uid === locatorUid;
	});
	if (!targets.length) throw new Error('Calendar object not found');
	const isTask = targets[0].name === 'vtodo';
	const master =
		targets.find((component) => !component.hasProperty('recurrence-id')) ??
		targets[0];
	let recurrenceComponent: ICAL.Component | undefined;
	if (patch.scope === 'occurrence' && recurrenceId) {
		recurrenceComponent = targets.find((component) => {
			const value = getValue(component, 'recurrence-id');
			return isTime(value) && value.toString() === recurrenceId;
		});
		if (!recurrenceComponent) {
			recurrenceComponent = new ICAL.Component(
				JSON.parse(JSON.stringify(master.toJSON())) as unknown[]
			);
			recurrenceComponent.removeAllProperties('rrule');
			recurrenceComponent.removeAllProperties('rdate');
			recurrenceComponent.removeAllProperties('exdate');
			const masterStart = getProperty(master, 'dtstart');
			const recurrenceProperty = new ICAL.Property('recurrence-id');
			if (masterStart) {
				recurrenceProperty.setValue(timeFromWire(recurrenceId, masterStart));
			}
			recurrenceComponent.addProperty(recurrenceProperty);
			root.addSubcomponent(recurrenceComponent);
			targets.push(recurrenceComponent);
		}
	}
	const target = recurrenceComponent ?? master;
	if (patch.title !== undefined)
		target.updatePropertyWithValue('summary', patch.title);
	if (patch.status !== undefined && isTask) {
		target.updatePropertyWithValue('status', patch.status);
		if (patch.status === 'COMPLETED') {
			target.updatePropertyWithValue(
				'completed',
				ICAL.Time.fromJSDate(new Date(), true)
			);
			target.updatePropertyWithValue('percent-complete', 100);
		} else {
			target.removeAllProperties('completed');
			target.removeAllProperties('percent-complete');
		}
	}
	if (isTask && (patch.start || patch.end)) {
		if (patch.scope === 'series') {
			const oldStart = getValue(master, 'dtstart');
			const oldDue = getValue(master, 'due');
			const deltaSource = isTime(oldStart) ? oldStart : oldDue;
			if (!isTime(deltaSource))
				throw new TypeError('Calendar object has no DTSTART');
			const dueOnly = !isTime(oldStart) && isTime(oldDue);
			if (patch.start && !(dueOnly && !patch.end)) {
				const desired = timeFromWire(
					patch.start,
					getProperty(master, isTime(oldStart) ? 'dtstart' : 'due')!
				);
				const delta =
					desired.toJSDate().getTime() - deltaSource.toJSDate().getTime();
				for (const component of targets) {
					for (const propertyName of [
						'dtstart',
						'dtend',
						'due',
						'recurrence-id'
					]) {
						const property = component.getFirstProperty(propertyName);
						const value = property?.getFirstValue();
						if (property && isTime(value)) {
							property.setValue(shiftTime(value, delta));
						}
					}
				}
			}
			writeTaskTimes(master, patch);
		} else {
			writeTaskTimes(target, patch);
		}
	} else if (patch.start || patch.end) {
		if (patch.scope === 'series') {
			if (patch.start) {
				const oldStart = getValue(master, 'dtstart');
				if (!isTime(oldStart))
					throw new TypeError('Calendar object has no DTSTART');
				const desired = timeFromWire(
					patch.start,
					getProperty(master, 'dtstart')!
				);
				const delta =
					desired.toJSDate().getTime() - oldStart.toJSDate().getTime();
				for (const component of targets) {
					for (const propertyName of [
						'dtstart',
						'dtend',
						'due',
						'recurrence-id'
					]) {
						const property = component.getFirstProperty(propertyName);
						const value = property?.getFirstValue();
						if (property && isTime(value)) {
							property.setValue(shiftTime(value, delta));
						}
					}
				}
			}
			if (patch.end) updateTimeProperty(master, 'dtend', patch.end);
		} else {
			if (patch.start) updateTimeProperty(target, 'dtstart', patch.start);
			if (patch.end) updateTimeProperty(target, 'dtend', patch.end);
		}
	}
	return root.toString();
}

export function deleteCalendarOccurrence(
	data: string,
	locatorUid: string,
	recurrenceId: string
): string {
	const root = new ICAL.Component(ICAL.parse(data));
	const targets = root.getAllSubcomponents().filter((component) => {
		const uid = getValue(component, 'uid');
		return typeof uid === 'string' && uid === locatorUid;
	});
	const master =
		targets.find((component) => !component.hasProperty('recurrence-id')) ??
		targets[0];
	if (!master) throw new Error('Calendar object not found');
	for (const exception of targets.filter((component) =>
		component.hasProperty('recurrence-id')
	)) {
		const value = getValue(exception, 'recurrence-id');
		if (isTime(value) && value.toString() === recurrenceId) {
			root.removeSubcomponent(exception);
		}
	}
	const startProperty = getProperty(master, 'dtstart');
	if (!startProperty) throw new TypeError('Calendar object has no DTSTART');
	const exdate = new ICAL.Property('exdate');
	exdate.setValue(timeFromWire(recurrenceId, startProperty));
	master.addProperty(exdate);
	return root.toString();
}

export function createCalendarObject(
	draft: Partial<CalendarItem> & { title: string; kind: 'event' | 'task' },
	uid: string
): string {
	if (!draft.start || !draft.end)
		throw new TypeError('Draft start and end are required');
	const start = draft.start;
	const end = draft.end;
	const format = (value: CalendarDateTime): string => {
		if (value instanceof Temporal.PlainDate)
			return `${value.toString().replaceAll('-', '')}`;
		return value
			.toInstant()
			.toString({ smallestUnit: 'second' })
			.replaceAll('-', '')
			.replaceAll(':', '');
	};
	const component = draft.kind === 'task' ? 'VTODO' : 'VEVENT';
	const startName = draft.kind === 'task' ? 'DTSTART' : 'DTSTART';
	const endName = draft.kind === 'task' ? 'DUE' : 'DTEND';
	const dateParams = start instanceof Temporal.PlainDate ? ';VALUE=DATE' : '';
	const serializedEnd =
		draft.kind === 'task' && end instanceof Temporal.PlainDate
			? end.subtract({ days: 1 })
			: end;
	const body = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//ZKoyomi//Calendar//EN',
		`BEGIN:${component}`,
		`UID:${uid}`,
		`DTSTAMP:${new Date()
			.toISOString()
			.replaceAll('-', '')
			.replaceAll(':', '')
			.replace(/\.\d{3}/, '')}`,
		`${startName}${dateParams}:${format(start)}`,
		`${endName}${dateParams}:${format(serializedEnd)}`,
		`SUMMARY:${draft.title.replace(/[\r\n]/g, ' ')}`,
		...(draft.kind === 'task' ? ['STATUS:NEEDS-ACTION'] : []),
		`END:${component}`,
		'END:VCALENDAR',
		''
	];
	return body.join('\r\n');
}
