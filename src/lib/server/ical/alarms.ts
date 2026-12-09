import ICAL from 'ical.js';
import type { Reminder } from '../../calendar/types.js';
import { getProperty, getValue, isTime } from './shared.js';

type Time = InstanceType<typeof ICAL.Time>;

/**
 * The time a reminder offset counts back from: DTSTART, or DUE for a task
 * without a start.
 */
export function alarmAnchor(component: ICAL.Component): Time | null {
	const start = getValue(component, 'dtstart');
	if (isTime(start)) return start;
	const due = getValue(component, 'due');
	return component.name === 'vtodo' && isTime(due) ? due : null;
}

function relatedBase(component: ICAL.Component, related: unknown): Time | null {
	const start = getValue(component, 'dtstart');
	if (related !== 'END') return isTime(start) ? start : null;
	if (component.name === 'vtodo') {
		const due = getValue(component, 'due');
		return isTime(due) ? due : null;
	}
	const end = getValue(component, 'dtend');
	if (isTime(end)) return end;
	const duration = getValue(component, 'duration');
	if (isTime(start) && duration instanceof ICAL.Duration) {
		const value = start.clone();
		value.addDuration(duration);
		return value;
	}
	return null;
}

function minutesBefore(anchor: Time, trigger: Time): number | null {
	const minutes =
		(anchor.toJSDate().getTime() - trigger.toJSDate().getTime()) / 60_000;
	return Number.isInteger(minutes) && minutes >= 0 ? minutes + 0 : null;
}

/** The reminder an alarm represents, or null for alarms the editor leaves alone. */
export function alarmReminder(
	component: ICAL.Component,
	alarm: ICAL.Component
): Reminder | null {
	const action = alarm.getFirstPropertyValue('action');
	const method =
		action === 'DISPLAY' ? 'popup' : action === 'EMAIL' ? 'email' : null;
	if (!method) return null;
	const trigger = alarm.getFirstProperty('trigger');
	const value = trigger?.getFirstValue();
	const anchor = alarmAnchor(component);
	if (!anchor) return null;
	if (value instanceof ICAL.Duration) {
		const base = relatedBase(component, trigger?.getParameter('related'));
		if (!base) return null;
		const seconds = value.toSeconds();
		if (base.compare(anchor) === 0) {
			if (seconds > 0 || seconds % 60 !== 0) return null;
			return { method, minutes: Math.abs(seconds) / 60 };
		}
		const triggerTime = base.clone();
		triggerTime.addDuration(value);
		const minutes = minutesBefore(anchor, triggerTime);
		return minutes === null ? null : { method, minutes };
	}
	if (isTime(value)) {
		const minutes = minutesBefore(anchor, value);
		return minutes === null ? null : { method, minutes };
	}
	return null;
}

export function readAlarms(component: ICAL.Component): Reminder[] {
	return component
		.getAllSubcomponents('valarm')
		.flatMap((alarm) => alarmReminder(component, alarm) ?? []);
}

function buildAlarm(
	component: ICAL.Component,
	reminder: Reminder
): ICAL.Component {
	const alarm = new ICAL.Component('valarm');
	alarm.addPropertyWithValue(
		'action',
		reminder.method === 'email' ? 'EMAIL' : 'DISPLAY'
	);
	const trigger = new ICAL.Property('trigger');
	trigger.setValue(ICAL.Duration.fromSeconds(-reminder.minutes * 60));
	if (isDueOnlyTask(component)) trigger.setParameter('related', 'END');
	alarm.addProperty(trigger);
	const summary = getValue(component, 'summary');
	alarm.addPropertyWithValue(
		'description',
		typeof summary === 'string' && summary ? summary : 'Reminder'
	);
	if (reminder.method === 'email') {
		alarm.addPropertyWithValue(
			'summary',
			typeof summary === 'string' && summary ? summary : 'Reminder'
		);
		const organizer = getProperty(component, 'organizer')?.getFirstValue();
		if (typeof organizer === 'string')
			alarm.addPropertyWithValue('attendee', organizer);
	}
	return alarm;
}

function isDueOnlyTask(component: ICAL.Component): boolean {
	return (
		component.name === 'vtodo' &&
		!isTime(getValue(component, 'dtstart')) &&
		isTime(getValue(component, 'due'))
	);
}

/**
 * A display or email alarm counted back from DUE on a task that has a start:
 * written by earlier versions, and superseded by start-relative alarms.
 */
function isLegacyDueRelativeAlarm(
	component: ICAL.Component,
	alarm: ICAL.Component
): boolean {
	if (component.name !== 'vtodo' || !isTime(getValue(component, 'dtstart')))
		return false;
	const action = alarm.getFirstPropertyValue('action');
	if (action !== 'DISPLAY' && action !== 'EMAIL') return false;
	return alarm.getFirstProperty('trigger')?.getParameter('related') === 'END';
}

/**
 * Makes the component's representable alarms match `reminders`, keeping any
 * alarm that already matches byte-for-byte and never touching alarms the
 * editor does not represent (audio, procedure, or unresolvable triggers).
 * Legacy due-relative alarms on tasks with a start are always replaced.
 */
export function writeAlarms(
	component: ICAL.Component,
	reminders: readonly Reminder[]
): void {
	const existing = component.getAllSubcomponents('valarm').map((alarm) => ({
		alarm,
		reminder: alarmReminder(component, alarm),
		legacy: isLegacyDueRelativeAlarm(component, alarm)
	}));
	const pending = [...reminders];
	for (const entry of existing) {
		if (entry.legacy) {
			component.removeSubcomponent(entry.alarm);
			continue;
		}
		if (!entry.reminder) continue;
		const index = pending.findIndex(
			(reminder) =>
				reminder.method === entry.reminder?.method &&
				reminder.minutes === entry.reminder.minutes
		);
		if (index === -1) component.removeSubcomponent(entry.alarm);
		else pending.splice(index, 1);
	}
	for (const reminder of pending)
		component.addSubcomponent(buildAlarm(component, reminder));
}
