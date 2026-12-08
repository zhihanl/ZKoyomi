import ICAL from 'ical.js';
import { Temporal } from 'temporal-polyfill';
import type {
	CalendarDateTime,
	CalendarItem,
	TaskInfo
} from '../../calendar/types.js';
import { getProperty, getValue, isTime } from './shared.js';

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

function updateTextProperty(
	component: ICAL.Component,
	name: string,
	value: string | null
): void {
	if (value === null) {
		component.removeAllProperties(name);
		return;
	}
	component.updatePropertyWithValue(name, value);
}

function escapeText(value: string): string {
	return value
		.replaceAll('\\', '\\\\')
		.replace(/\r\n|\r|\n/g, '\\n')
		.replaceAll(',', '\\,')
		.replaceAll(';', '\\;');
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
	patch: { start?: string | null; end?: string | null }
): void {
	const start = getValue(component, 'dtstart');
	const due = getValue(component, 'due');
	const hasStart = isTime(start);
	const hasDue = isTime(due);
	if (!hasStart && !hasDue) {
		if (!patch.start || !patch.end) {
			throw new TypeError('Scheduling an undated task requires start and end');
		}
		updateTimeProperty(component, 'dtstart', patch.start);
		updateTimeProperty(
			component,
			'due',
			/^\d{4}-\d{2}-\d{2}$/.test(patch.end)
				? subtractOneDateDay(patch.end)
				: patch.end
		);
		component.removeAllProperties('duration');
		return;
	}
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
		location?: string | null;
		description?: string | null;
		start?: string | null;
		end?: string | null;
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
	if (patch.location !== undefined)
		updateTextProperty(target, 'location', patch.location);
	if (patch.description !== undefined)
		updateTextProperty(target, 'description', patch.description);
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
	if (isTask && patch.start === null && patch.end === null) {
		if (master.hasProperty('rrule') || master.hasProperty('rdate')) {
			throw new TypeError('Recurring tasks cannot be undated');
		}
		for (const name of ['dtstart', 'due', 'duration']) {
			target.removeAllProperties(name);
		}
	} else if (patch.start === null || patch.end === null) {
		throw new TypeError('Only tasks can remove both start and end');
	} else if (isTask && (patch.start || patch.end)) {
		const oldStart = getValue(master, 'dtstart');
		const oldDue = getValue(master, 'due');
		const deltaSource = isTime(oldStart) ? oldStart : oldDue;
		if (patch.scope === 'series' && isTime(deltaSource)) {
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
	const undated = draft.kind === 'task' && !draft.start && !draft.end;
	if (!undated && (!draft.start || !draft.end))
		throw new TypeError('Draft start and end are required');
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
	const dateLines: string[] = [];
	if (draft.start && draft.end) {
		const start = draft.start;
		const end = draft.end;
		const endName = draft.kind === 'task' ? 'DUE' : 'DTEND';
		const dateParams = start instanceof Temporal.PlainDate ? ';VALUE=DATE' : '';
		const serializedEnd =
			draft.kind === 'task' && end instanceof Temporal.PlainDate
				? end.subtract({ days: 1 })
				: end;
		dateLines.push(
			`DTSTART${dateParams}:${format(start)}`,
			`${endName}${dateParams}:${format(serializedEnd)}`
		);
	}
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
		...dateLines,
		`SUMMARY:${escapeText(draft.title)}`,
		...(draft.location == null
			? []
			: [`LOCATION:${escapeText(draft.location)}`]),
		...(draft.description == null
			? []
			: [`DESCRIPTION:${escapeText(draft.description)}`]),
		...(draft.kind === 'task' ? ['STATUS:NEEDS-ACTION'] : []),
		`END:${component}`,
		'END:VCALENDAR',
		''
	];
	return body.join('\r\n');
}
