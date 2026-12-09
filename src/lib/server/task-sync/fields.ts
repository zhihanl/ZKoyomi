import ICAL from 'ical.js';
import type { calendar_v3 } from 'googleapis';
import type { TaskInfo } from '../../calendar/types.js';
import { getValue } from '../ical/shared.js';
import { formatTaskEventTitle } from './title.js';

export interface SyncTaskFields {
	title: string;
	description: string | null;
	location: string | null;
	status: TaskInfo['status'];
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
	return {
		title: title ?? '',
		description: description || null,
		location: location || null,
		status: status ?? 'NEEDS-ACTION'
	};
}

export function googleTaskEventPatch(
	task: SyncTaskFields
): Required<
	Pick<calendar_v3.Schema$Event, 'summary' | 'description' | 'location'>
> {
	return {
		summary: formatTaskEventTitle(task.title, task.status),
		description: task.description
			? `${task.description}\n\n${MANAGED_EVENT_NOTE}`
			: MANAGED_EVENT_NOTE,
		location: task.location ?? ''
	};
}
