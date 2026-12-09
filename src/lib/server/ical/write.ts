import ICAL from 'ical.js';
import { Temporal } from 'temporal-polyfill';
import type {
	CalendarDateTime,
	CalendarItem,
	RecurrenceRule,
	DeleteScope,
	Reminder,
	TaskInfo
} from '../../calendar/types.js';
import { getProperty, getValue, isTime } from './shared.js';
import { writeAlarms } from './alarms.js';
import {
	commonRule,
	replaceRecurrence,
	truncateRecurrence
} from './recurrence.js';
import { HttpError } from '../errors.js';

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
		const zone = typeof configuredZone === 'string' ? configuredZone : 'UTC';
		plain = /(?:Z|[+-]\d{2}:\d{2})$/.test(value)
			? Temporal.Instant.from(value).toZonedDateTimeISO(zone)
			: Temporal.PlainDateTime.from(value).toZonedDateTime(zone);
	}
	const tzid = existing.getParameter('tzid');
	const formatted =
		typeof tzid === 'string'
			? plain
					.withTimeZone(tzid)
					.toPlainDateTime()
					.toString({ smallestUnit: 'second' })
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
	const shifted = value.clone();
	shifted.addDuration(ICAL.Duration.fromSeconds(deltaMs / 1000));
	return shifted;
}

function shiftProperty(property: ICAL.Property, delta: number): void {
	if (property.name === 'rrule') {
		const rule = property.getFirstValue();
		if (rule instanceof ICAL.Recur && rule.until) {
			rule.until = shiftTime(rule.until, delta);
			property.setValue(rule);
		}
		return;
	}
	const values = property.getValues().map((value) => {
		if (isTime(value)) return shiftTime(value, delta);
		if (value instanceof ICAL.Period) {
			const shifted = value.clone();
			shifted.start = shiftTime(value.start, delta);
			if (value.end) shifted.end = shiftTime(value.end, delta);
			return shifted;
		}
		return value;
	});
	if (property.name === 'rdate' || property.name === 'exdate')
		property.setValues(values);
	else property.setValue(values[0]);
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
		if (patch.start) updateTimeProperty(component, 'dtstart', patch.start);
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
		recurrence?: RecurrenceRule | null;
		recurrenceRule?: RecurrenceRule | null;
		confirmRecurrenceChange?: boolean;
		reminders?: Reminder[] | null;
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
	const selected = recurrenceId
		? (targets.find(
				(entry) => String(getValue(entry, 'recurrence-id')) === recurrenceId
			) ?? occurrenceAt(master, recurrenceId))
		: master;
	const repeat =
		patch.recurrenceRule !== undefined
			? patch.recurrenceRule
			: patch.recurrence;
	if (repeat !== undefined) {
		if (patch.scope === 'occurrence')
			throw new HttpError(
				400,
				'Recurrence rules can only change for the series'
			);
		// A due-only task must be explicitly scheduled before it can repeat.
		if (
			repeat &&
			repeat.frequency !== 'none' &&
			!isTime(getValue(master, 'dtstart'))
		) {
			if (!patch.start)
				throw new HttpError(
					400,
					'Recurring tasks require an explicit start schedule'
				);
			updateTimeProperty(master, 'dtstart', patch.start);
		}
		const changed = replaceRecurrence(
			root,
			master,
			repeat,
			patch.confirmRecurrenceChange
		);
		if (
			changed &&
			(!repeat || repeat.frequency === 'none') &&
			selected !== master
		) {
			for (const name of [
				'dtstart',
				'dtend',
				'due',
				'duration',
				'status',
				'completed',
				'percent-complete'
			]) {
				master.removeAllProperties(name);
				for (const property of selected.getAllProperties(name))
					master.addProperty(
						new ICAL.Property(
							JSON.parse(JSON.stringify(property.toJSON())) as unknown[]
						)
					);
			}
		}
	}
	const masterStart = getValue(master, 'dtstart');
	const changingDateType = Boolean(
		patch.start &&
		isTime(masterStart) &&
		masterStart.isDate !== /^\d{4}-\d{2}-\d{2}$/.test(patch.start)
	);
	if (
		patch.scope === 'series' &&
		recurrenceId &&
		!changingDateType &&
		repeat !== null &&
		repeat?.frequency !== 'none'
	) {
		patch = relativeSeriesTimes(master, selected, patch);
	}
	let recurrenceComponent: ICAL.Component | undefined;
	if (patch.scope === 'occurrence' && recurrenceId) {
		recurrenceComponent = targets.find((component) => {
			const value = getValue(component, 'recurrence-id');
			return isTime(value) && value.toString() === recurrenceId;
		});
		if (!recurrenceComponent) {
			recurrenceComponent = new ICAL.Component(
				JSON.parse(JSON.stringify(selected.toJSON())) as unknown[]
			);
			recurrenceComponent.removeAllProperties('rrule');
			recurrenceComponent.removeAllProperties('rdate');
			recurrenceComponent.removeAllProperties('exdate');
			const masterStart = getProperty(master, 'dtstart');
			const recurrenceProperty = new ICAL.Property('recurrence-id');
			if (masterStart) {
				const value = timeFromWire(recurrenceId, masterStart);
				recurrenceProperty.setValue(value);
				const zone = masterStart.getParameter('tzid');
				if (!value.isDate && typeof zone === 'string')
					recurrenceProperty.setParameter('tzid', zone);
			}
			recurrenceComponent.addProperty(recurrenceProperty);
			root.addSubcomponent(recurrenceComponent);
			targets.push(recurrenceComponent);
		}
	}
	const target = recurrenceComponent ?? master;
	for (const entry of patch.scope === 'series'
		? root
				.getAllSubcomponents()
				.filter((entry) => getValue(entry, 'uid') === locatorUid)
		: [target]) {
		if (patch.title !== undefined)
			entry.updatePropertyWithValue('summary', patch.title);
		if (patch.location !== undefined)
			updateTextProperty(entry, 'location', patch.location);
		if (patch.description !== undefined)
			updateTextProperty(entry, 'description', patch.description);
	}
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
	const applyReminders = () => {
		if (patch.reminders === undefined) return;
		const components =
			patch.scope === 'occurrence' && recurrenceId
				? [target]
				: root
						.getAllSubcomponents()
						.filter((entry) => getValue(entry, 'uid') === locatorUid);
		for (const entry of components) writeAlarms(entry, patch.reminders ?? []);
	};
	if (patch.scope === 'series' && changingDateType) {
		convertSeriesDateType(root, master, selected, patch);
		applyReminders();
		return root.toString();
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
				const delta = desired.subtractDate(deltaSource).toSeconds() * 1000;
				for (const component of root
					.getAllSubcomponents()
					.filter((entry) => getValue(entry, 'uid') === locatorUid)) {
					for (const propertyName of [
						'dtstart',
						'dtend',
						'due',
						'recurrence-id',
						'rrule',
						'rdate',
						'exdate'
					]) {
						for (const property of component.getAllProperties(propertyName))
							shiftProperty(property, delta);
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
				const delta = desired.subtractDate(oldStart).toSeconds() * 1000;
				for (const component of root
					.getAllSubcomponents()
					.filter((entry) => getValue(entry, 'uid') === locatorUid)) {
					for (const propertyName of [
						'dtstart',
						'dtend',
						'due',
						'recurrence-id',
						'rrule',
						'rdate',
						'exdate'
					]) {
						for (const property of component.getAllProperties(propertyName))
							shiftProperty(property, delta);
					}
				}
			}
			if (patch.end) updateTimeProperty(master, 'dtend', patch.end);
		} else {
			if (patch.start) updateTimeProperty(target, 'dtstart', patch.start);
			if (patch.end) updateTimeProperty(target, 'dtend', patch.end);
		}
	}
	applyReminders();
	return root.toString();
}

function convertSeriesDateType(
	root: ICAL.Component,
	master: ICAL.Component,
	selected: ICAL.Component,
	patch: { start?: string | null; end?: string | null }
): void {
	if (!patch.start || !patch.end)
		throw new HttpError(
			400,
			'Changing all-day state requires both start and end'
		);
	const toDate = /^\d{4}-\d{2}-\d{2}$/.test(patch.start);
	if (toDate !== /^\d{4}-\d{2}-\d{2}$/.test(patch.end))
		throw new HttpError(400, 'Start and end must both be dates or date-times');
	const oldStart = getValue(selected, 'dtstart');
	if (!isTime(oldStart))
		throw new HttpError(400, 'Recurring entry has no DTSTART');
	const endName = master.name === 'vtodo' ? 'due' : 'dtend';
	const oldEndValue = getValue(selected, endName);
	const oldEnd = isTime(oldEndValue)
		? oldEndValue
		: durationEndForWrite(oldStart, selected);
	const startProperty = getProperty(master, 'dtstart')!;
	const configuredZone = startProperty.getParameter('tzid');
	const zone =
		/\[([^\]]+)\]$/.exec(patch.start)?.[1] ??
		(typeof configuredZone === 'string' ? configuredZone : 'UTC');
	const newStart = toDate
		? Temporal.PlainDate.from(patch.start)
		: Temporal.Instant.from(patch.start).toZonedDateTimeISO(zone);
	let newEnd: CalendarDateTime = toDate
		? Temporal.PlainDate.from(patch.end)
		: Temporal.Instant.from(patch.end).toZonedDateTimeISO(zone);
	if (
		master.name === 'vtodo' &&
		isTime(oldEndValue) &&
		newEnd instanceof Temporal.PlainDate
	)
		newEnd = newEnd.subtract({ days: 1 });
	const convert = (value: ICAL.Time, end = false): CalendarDateTime => {
		const original = end ? oldEnd : oldStart;
		const days = Temporal.PlainDate.from(value.toString().slice(0, 10)).since(
			Temporal.PlainDate.from(original.toString().slice(0, 10))
		).days;
		return (end ? newEnd : newStart).add({ days });
	};
	const write = (property: ICAL.Property, values: CalendarDateTime[]) => {
		property.resetType(toDate ? 'date' : 'date-time');
		if (toDate || zone === 'UTC') property.removeParameter('tzid');
		else property.setParameter('tzid', zone);
		const times = values.map((value) =>
			timeFromWire(value.toString(), property)
		);
		if (property.name === 'rdate' || property.name === 'exdate')
			property.setValues(times);
		else property.setValue(times[0]);
	};
	for (const entry of root
		.getAllSubcomponents()
		.filter(
			(component) => getValue(component, 'uid') === getValue(master, 'uid')
		)) {
		const entryStart = getValue(entry, 'dtstart');
		const entryEnd = getValue(entry, endName);
		const convertedStart = isTime(entryStart) ? convert(entryStart) : null;
		const convertedEnd = isTime(entryEnd)
			? convert(entryEnd, true)
			: isTime(entryStart)
				? convert(durationEndForWrite(entryStart, entry), true)
				: null;
		for (const name of [
			'dtstart',
			'dtend',
			'due',
			'recurrence-id',
			'rdate',
			'exdate'
		]) {
			for (const property of entry.getAllProperties(name)) {
				const values = property.getValues();
				if (!values.every(isTime))
					throw new HttpError(
						400,
						'Changing all-day state requires date or date-time recurrence values'
					);
				write(
					property,
					values.map((value) => convert(value, name === endName))
				);
			}
		}
		for (const property of entry.getAllProperties('rrule')) {
			const rule = property.getFirstValue();
			if (rule instanceof ICAL.Recur && rule.until) {
				const until = convert(rule.until);
				rule.until =
					until instanceof Temporal.PlainDate
						? ICAL.Time.fromDateString(until.toString())
						: ICAL.Time.fromDateTimeString(
								until.toInstant().toString({ smallestUnit: 'second' })
							);
				property.setValue(rule);
			}
		}
		if (convertedStart && convertedEnd && entry.hasProperty('duration')) {
			entry.updatePropertyWithValue(
				'duration',
				ICAL.Duration.fromSeconds(
					durationSeconds(convertedStart.toString(), convertedEnd.toString())
				)
			);
		} else if (convertedEnd && !entry.hasProperty(endName)) {
			write(entry.addProperty(new ICAL.Property(endName)), [convertedEnd]);
		}
	}
}

function occurrenceAt(
	master: ICAL.Component,
	recurrenceId: string
): ICAL.Component {
	const startProperty = getProperty(master, 'dtstart');
	if (!startProperty)
		throw new HttpError(400, 'Recurring entry has no DTSTART');
	const start = getValue(master, 'dtstart');
	const occurrence = timeFromWire(recurrenceId, startProperty);
	const selected = new ICAL.Component(
		JSON.parse(JSON.stringify(master.toJSON())) as unknown[]
	);
	if (!isTime(start))
		throw new HttpError(400, 'Recurring entry has no DTSTART');
	const delta = occurrence.subtractDate(start).toSeconds() * 1000;
	for (const name of ['dtstart', 'dtend', 'due']) {
		const property = selected.getFirstProperty(name);
		const value = property?.getFirstValue();
		if (property && isTime(value)) property.setValue(shiftTime(value, delta));
	}
	if (master.name === 'vevent') {
		for (const property of master.getAllProperties('rdate')) {
			const period = property
				.getValues()
				.find(
					(value) =>
						value instanceof ICAL.Period &&
						value.start.compare(occurrence) === 0
				);
			if (period instanceof ICAL.Period) {
				selected.removeAllProperties('duration');
				const end =
					selected.getFirstProperty('dtend') ??
					selected.addProperty(new ICAL.Property('dtend'));
				end.setValue(period.getEnd());
				const zone = property.getParameter('tzid');
				if (typeof zone === 'string') end.setParameter('tzid', zone);
				else end.removeParameter('tzid');
			}
		}
	}
	return selected;
}

function relativeSeriesTimes<
	T extends { start?: string | null; end?: string | null }
>(master: ICAL.Component, selected: ICAL.Component, patch: T): T {
	const next = { ...patch };
	for (const [field, name] of [
		['start', 'dtstart'],
		['end', master.name === 'vtodo' ? 'due' : 'dtend']
	] as const) {
		const value = patch[field];
		let original = getValue(master, name);
		let occurrence = getValue(selected, name);
		const property =
			getProperty(master, name) ?? getProperty(master, 'dtstart');
		if (field === 'end' && !isTime(occurrence)) {
			const selectedStart = getValue(selected, 'dtstart');
			const masterStart = getValue(master, 'dtstart');
			if (isTime(selectedStart))
				occurrence = durationEndForWrite(selectedStart, selected);
			if (isTime(masterStart))
				original = durationEndForWrite(masterStart, master);
		}
		if (value && property && isTime(original) && isTime(occurrence)) {
			const desired = timeFromWire(value, property);
			if (master.name === 'vtodo' && field === 'end' && desired.isDate)
				desired.adjust(-1, 0, 0, 0);
			const shifted = original.clone();
			shifted.addDuration(desired.subtractDate(occurrence));
			next[field] = shifted.isDate
				? shifted.toString()
				: wireTime(shifted, property);
			if (master.name === 'vtodo' && field === 'end' && shifted.isDate)
				next[field] = Temporal.PlainDate.from(shifted.toString())
					.add({ days: 1 })
					.toString();
		}
	}
	return next;
}

function durationEndForWrite(
	start: ICAL.Time,
	component: ICAL.Component
): ICAL.Time {
	const end = start.clone();
	const duration = getValue(component, 'duration');
	end.addDuration(
		duration instanceof ICAL.Duration
			? duration
			: ICAL.Duration.fromSeconds(1800)
	);
	return end;
}

function wireTime(time: ICAL.Time, property: ICAL.Property): string {
	const zone = property.getParameter('tzid');
	return Temporal.PlainDateTime.from(time.toString().replace(/Z$/, ''))
		.toZonedDateTime(typeof zone === 'string' ? zone : 'UTC')
		.toString();
}

export function deleteCalendarSeries(
	data: string,
	uid: string,
	scope: DeleteScope,
	recurrenceId: string | null
): string {
	if (scope === 'occurrence') {
		if (!recurrenceId)
			throw new HttpError(400, 'Occurrence deletion requires an occurrence');
		return deleteCalendarOccurrence(data, uid, recurrenceId);
	}
	const root = new ICAL.Component(ICAL.parse(data));
	const targets = root
		.getAllSubcomponents()
		.filter((entry) => getValue(entry, 'uid') === uid);
	const master = targets.find((entry) => !entry.hasProperty('recurrence-id'));
	if (!master) throw new HttpError(404, 'Calendar item not found');
	if (scope === 'series') {
		for (const entry of targets) root.removeSubcomponent(entry);
	} else {
		if (!recurrenceId)
			throw new HttpError(400, 'Future deletion requires an occurrence');
		const start = getProperty(master, 'dtstart');
		if (!start) throw new HttpError(400, 'Recurring entry has no DTSTART');
		truncateRecurrence(root, master, timeFromWire(recurrenceId, start));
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
	const occurrence = timeFromWire(recurrenceId, startProperty);
	exdate.setValue(occurrence);
	const zone = startProperty.getParameter('tzid');
	if (!occurrence.isDate && typeof zone === 'string')
		exdate.setParameter('tzid', zone);
	master.addProperty(exdate);
	return root.toString();
}

export function detachCalendarOccurrence(
	data: string,
	uid: string,
	patch: Parameters<typeof patchCalendarObject>[2],
	recurrenceId: string,
	newUid: string
): { series: string; standalone: string } {
	if (patch.recurrenceRule !== undefined || patch.recurrence !== undefined)
		throw new HttpError(400, 'Recurrence rules can only change for the series');
	const root = new ICAL.Component(
		ICAL.parse(
			patchCalendarObject(data, uid, { scope: 'occurrence' }, recurrenceId)
		)
	);
	const selected = root
		.getAllSubcomponents()
		.find(
			(entry) =>
				getValue(entry, 'uid') === uid &&
				String(getValue(entry, 'recurrence-id')) === recurrenceId
		);
	if (!selected) throw new HttpError(404, 'Calendar occurrence not found');
	for (const entry of [...root.getAllSubcomponents()])
		if (entry.name === 'vevent' || entry.name === 'vtodo')
			root.removeSubcomponent(entry);
	for (const name of ['recurrence-id', 'rrule', 'rdate', 'exdate', 'exrule'])
		selected.removeAllProperties(name);
	selected.updatePropertyWithValue('uid', newUid);
	selected.updatePropertyWithValue(
		'dtstamp',
		ICAL.Time.fromJSDate(new Date(), true)
	);
	root.addSubcomponent(selected);
	return {
		series: deleteCalendarOccurrence(data, uid, recurrenceId),
		standalone: patchCalendarObject(root.toString(), newUid, patch)
	};
}

function alarmLines(
	reminder: Reminder,
	draft: {
		title: string;
		kind: 'event' | 'task';
		start?: CalendarDateTime | null;
		end?: CalendarDateTime | null;
	}
): string[] {
	const duration = ICAL.Duration.fromSeconds(-reminder.minutes * 60);
	const related =
		draft.kind === 'task' && !draft.start && draft.end ? ';RELATED=END' : '';
	return [
		'BEGIN:VALARM',
		`ACTION:${reminder.method === 'email' ? 'EMAIL' : 'DISPLAY'}`,
		`TRIGGER${related}:${duration.toString()}`,
		`DESCRIPTION:${escapeText(draft.title)}`,
		...(reminder.method === 'email'
			? [`SUMMARY:${escapeText(draft.title)}`]
			: []),
		'END:VALARM'
	];
}

export function createCalendarObject(
	draft: Partial<CalendarItem> & { title: string; kind: 'event' | 'task' },
	uid: string
): string {
	if (draft.recurrenceRule?.custom)
		throw new HttpError(
			400,
			'Custom recurrence can be preserved, but not newly authored'
		);
	const repeating = Boolean(
		draft.recurrenceRule && draft.recurrenceRule.frequency !== 'none'
	);
	const undated = draft.kind === 'task' && !draft.start && !draft.end;
	if (
		draft.recurrenceRule &&
		(draft.recurrenceRule.frequency !== 'none' ||
			draft.recurrenceRule.custom) &&
		undated
	)
		throw new HttpError(400, 'Recurring tasks require a start schedule');
	if (!undated && (!draft.start || !draft.end))
		throw new TypeError('Draft start and end are required');
	const format = (value: CalendarDateTime): string => {
		if (value instanceof Temporal.PlainDate)
			return `${value.toString().replaceAll('-', '')}`;
		if (repeating && value.timeZoneId !== 'UTC')
			return value
				.toPlainDateTime()
				.toString({ smallestUnit: 'second' })
				.replaceAll('-', '')
				.replaceAll(':', '');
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
		const dateParams =
			start instanceof Temporal.PlainDate
				? ';VALUE=DATE'
				: repeating && start.timeZoneId !== 'UTC'
					? `;TZID=${start.timeZoneId}`
					: '';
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
		...(draft.recurrenceRule && draft.recurrenceRule.frequency !== 'none'
			? [
					`RRULE:${commonRule(draft.recurrenceRule, draft.start ?? undefined).toString()}`
				]
			: []),
		`SUMMARY:${escapeText(draft.title)}`,
		...(draft.location == null
			? []
			: [`LOCATION:${escapeText(draft.location)}`]),
		...(draft.description == null
			? []
			: [`DESCRIPTION:${escapeText(draft.description)}`]),
		...(draft.kind === 'task' ? ['STATUS:NEEDS-ACTION'] : []),
		...(draft.reminders ?? []).flatMap((reminder) =>
			alarmLines(reminder, draft)
		),
		`END:${component}`,
		'END:VCALENDAR',
		''
	];
	return body.join('\r\n');
}
