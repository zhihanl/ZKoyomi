import ICAL from 'ical.js';
import type { calendar_v3 } from 'googleapis';
import { GOOGLE_MAX_REMINDER_MINUTES } from '../../calendar/reminders.js';
import type { Reminder, TaskInfo } from '../../calendar/types.js';
import { readAlarms } from '../ical/alarms.js';
import { getValue, isTime } from '../ical/shared.js';
import { formatTaskEventTitle } from './title.js';

/** Google accepts at most this many reminder overrides per event. */
const GOOGLE_MAX_REMINDER_OVERRIDES = 5;

/** The grid projection placed before a timed due-only task's due time. */
const DUE_ONLY_PROJECTION_MINUTES = 30;

export interface SyncTaskFields {
	title: string;
	description: string | null;
	location: string | null;
	status: TaskInfo['status'];
	reminders: Reminder[];
	/**
	 * Minutes between the mirrored event's start and the task's reminder
	 * anchor: the projection for a timed due-only task, otherwise zero.
	 */
	reminderShiftMinutes: number;
}

export interface GoogleSyncReminders {
	useDefault: false;
	overrides: { method: Reminder['method']; minutes: number }[];
}

export const MANAGED_EVENT_NOTE =
	'Managed by ZKoyomi. Edit the task instead; changes made here are overwritten.';

export function caldavTaskFields(task: ICAL.Component): SyncTaskFields {
	if (task.name !== 'vtodo') throw new TypeError('Expected a CalDAV task');
	const status = getValue(task, 'status');
	if (
		status !== null &&
		status !== undefined &&
		status !== 'NEEDS-ACTION' &&
		status !== 'IN-PROCESS' &&
		status !== 'COMPLETED' &&
		status !== 'CANCELLED'
	)
		throw new TypeError('CalDAV task status is unsupported');
	const title = getValue(task, 'summary');
	const description = getValue(task, 'description');
	const location = getValue(task, 'location');
	if (
		(title != null && typeof title !== 'string') ||
		(description != null && typeof description !== 'string') ||
		(location != null && typeof location !== 'string')
	)
		throw new TypeError('CalDAV task text is invalid');
	const start = getValue(task, 'dtstart');
	const due = getValue(task, 'due');
	const dueOnlyTimed = !isTime(start) && isTime(due) && !due.isDate;
	return {
		title: title ?? '',
		description: description || null,
		location: location || null,
		status: status ?? 'NEEDS-ACTION',
		reminders: readAlarms(task),
		reminderShiftMinutes: dueOnlyTimed ? DUE_ONLY_PROJECTION_MINUTES : 0
	};
}

/** Google reminders firing when the task's reminders fire, within Google's limits. */
export function googleTaskReminders(
	task: Pick<SyncTaskFields, 'reminders' | 'reminderShiftMinutes'>
): GoogleSyncReminders {
	const overrides: GoogleSyncReminders['overrides'] = [];
	for (const reminder of task.reminders) {
		const minutes = Math.min(
			Math.max(0, reminder.minutes - task.reminderShiftMinutes),
			GOOGLE_MAX_REMINDER_MINUTES
		);
		if (
			overrides.some(
				(entry) => entry.method === reminder.method && entry.minutes === minutes
			)
		)
			continue;
		overrides.push({ method: reminder.method, minutes });
		if (overrides.length >= GOOGLE_MAX_REMINDER_OVERRIDES) break;
	}
	return { useDefault: false, overrides };
}

export function googleTaskEventPatch(
	task: SyncTaskFields
): Required<
	Pick<calendar_v3.Schema$Event, 'summary' | 'description' | 'location'>
> & { reminders: GoogleSyncReminders } {
	return {
		summary: formatTaskEventTitle(task.title, task.status),
		description: task.description
			? `${task.description}\n\n${MANAGED_EVENT_NOTE}`
			: MANAGED_EVENT_NOTE,
		location: task.location ?? '',
		reminders: googleTaskReminders(task)
	};
}

/** Whether a Google event's reminders already equal the mirrored set. */
export function sameGoogleReminders(
	actual: calendar_v3.Schema$Event['reminders'] | undefined,
	expected: GoogleSyncReminders
): boolean {
	if (!actual || actual.useDefault !== false) return false;
	const key = (entry: { method?: string | null; minutes?: number | null }) =>
		`${entry.method ?? ''}\u0000${entry.minutes ?? ''}`;
	const remaining = expected.overrides.map(key);
	for (const override of actual.overrides ?? []) {
		const index = remaining.indexOf(key(override));
		if (index === -1) return false;
		remaining.splice(index, 1);
	}
	return remaining.length === 0;
}
