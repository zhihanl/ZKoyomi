import { createHash } from 'node:crypto';
import ICAL from 'ical.js';
import {
	MAX_OCCURRENCE_ITERATIONS,
	isRecurringMaster,
	occurrenceComponent,
	occurrenceDetails,
	relatedExceptions
} from '../ical/parse.js';
import { getValue } from '../ical/shared.js';
import { caldavTaskFields, type SyncTaskFields } from './fields.js';
import type { SyncIssue, SyncIssueDetail } from './repository.js';
import { caldavTaskSchedule, type SyncSchedule } from './schedule.js';

export const UPCOMING_OCCURRENCES = 7;

export interface MirrorTaskObject {
	url: string;
	data: string;
}

export interface DesiredEvent {
	id: string;
	uid: string;
	occurrence: string;
	fields: SyncTaskFields;
	schedule: SyncSchedule;
}

export interface MirrorPlan {
	events: DesiredEvent[];
	issues: SyncIssue[];
	/** Task UIDs whose existing events must be left unchanged this run. */
	preservedUids: Set<string>;
	/** Every task UID found in the CalDAV calendar. */
	taskUids: Set<string>;
	/** False when a resource could not be read, so missing UIDs are unknown. */
	deleteOrphans: boolean;
}

export interface MirrorInput {
	objects: MirrorTaskObject[];
	taskCalendarIdentity: string;
	/** Occurrence keys that already have owned Google events, by task UID. */
	existing: Map<string, Set<string>>;
	now: number;
	floatingZone: string;
}

/** Derives the Google event ID that marks an event as owned by a sync. */
export function mirroredEventId(
	taskCalendarIdentity: string,
	uid: string,
	occurrence: string
): string {
	return createHash('sha256')
		.update(`${taskCalendarIdentity}\u0000${uid}\u0000${occurrence}`)
		.digest('hex');
}

function scheduleEnd(schedule: SyncSchedule, floatingZone: string): number {
	return schedule.kind === 'date'
		? schedule.end.toZonedDateTime(floatingZone).epochMilliseconds
		: schedule.end.epochMilliseconds;
}

/** Approximate end of an occurrence that is not mirrored, for the upcoming window. */
function occurrenceEnd(time: ICAL.Time): number {
	return time.toUnixTime() * 1000;
}

function isClosed(status: SyncTaskFields['status']): boolean {
	return status === 'COMPLETED' || status === 'CANCELLED';
}

function issueId(type: SyncIssue['type'], taskIds: string[]): string {
	return createHash('sha256')
		.update(`${type}\u0000${taskIds.join('\u0000')}`)
		.digest('hex')
		.slice(0, 32);
}

function taskTitle(component: ICAL.Component | undefined): string | null {
	const summary = component ? getValue(component, 'summary') : null;
	return typeof summary === 'string' && summary.trim() ? summary.trim() : null;
}

function errorReason(error: unknown): string {
	return error instanceof Error && error.message
		? error.message
		: 'Task could not be read';
}

type LocatingDetails = Pick<
	SyncIssueDetail,
	'url' | 'status' | 'start' | 'due' | 'duration' | 'occurrence'
>;

function writtenValue(component: ICAL.Component, name: string): string {
	const property = component.getFirstProperty(name);
	const value = property?.getFirstValue();
	if (value == null) return 'none';
	const tzid = property?.getParameter('tzid');
	const text = String(value);
	return typeof tzid === 'string' ? `${text} (${tzid})` : text;
}

/** Values that identify a task outside ZKoyomi: where it is and what it says. */
function locatingDetails(
	url: string,
	component: ICAL.Component | undefined,
	occurrence?: string
): LocatingDetails {
	if (!component) return { url };
	const status = getValue(component, 'status');
	return {
		url,
		status: typeof status === 'string' && status ? status : 'NEEDS-ACTION',
		start: writtenValue(component, 'dtstart'),
		due: writtenValue(component, 'due'),
		duration: writtenValue(component, 'duration'),
		...(occurrence ? { occurrence } : {})
	};
}

export function planTaskMirror(input: MirrorInput): MirrorPlan {
	const { taskCalendarIdentity, existing, now, floatingZone } = input;
	const events: DesiredEvent[] = [];
	const undated: SyncIssueDetail[] = [];
	const unsupported: SyncIssueDetail[] = [];
	const preservedUids = new Set<string>();
	const seenUids = new Set<string>();
	let deleteOrphans = true;

	function desired(
		uid: string,
		occurrence: string,
		fields: SyncTaskFields,
		schedule: SyncSchedule
	): DesiredEvent {
		return {
			id: mirroredEventId(taskCalendarIdentity, uid, occurrence),
			uid,
			occurrence,
			fields,
			schedule
		};
	}

	function unsupportedTask(
		uid: string,
		reason: string,
		title: string | null,
		details: LocatingDetails
	): void {
		unsupported.push({ taskId: uid, title, reason, ...details });
		preservedUids.add(uid);
	}

	/** A schedule error on one occurrence, carrying that occurrence's values. */
	class OccurrenceError extends TypeError {
		constructor(
			message: string,
			readonly details: LocatingDetails
		) {
			super(message);
		}
	}

	function recurringEvents(
		uid: string,
		url: string,
		master: ICAL.Component,
		event: ICAL.Event
	): DesiredEvent[] {
		const masterStatus = caldavTaskFields(master).status;
		// A cancelled series has no mirrored events at all; a completed one
		// keeps the occurrences already mirrored.
		if (masterStatus === 'CANCELLED') return [];
		const closed = isClosed(masterStatus);
		const known = existing.get(uid) ?? new Set<string>();
		const result: DesiredEvent[] = [];
		let upcoming = 0;
		const iterator = event.iterator();
		for (let count = 0; ; count++) {
			if (count >= MAX_OCCURRENCE_ITERATIONS)
				throw new TypeError('Recurring task has too many occurrences');
			const next = iterator.next();
			if (!next) break;
			const details = occurrenceDetails(event, next);
			const component =
				details.item === event
					? occurrenceComponent(master, details.startDate)
					: details.item.component;
			const occurrence = details.recurrenceId.toString();
			const fields = caldavTaskFields(component);
			// A cancelled occurrence is never mirrored, so its schedule is not
			// examined either; it only counts towards the upcoming window.
			let schedule: ReturnType<typeof caldavTaskSchedule> = null;
			if (fields.status !== 'CANCELLED') {
				try {
					schedule = caldavTaskSchedule(component, floatingZone);
					if (!schedule)
						throw new TypeError('Recurring occurrence has no date');
				} catch (error) {
					throw new OccurrenceError(
						errorReason(error),
						locatingDetails(url, component, occurrence)
					);
				}
			}
			const end = schedule
				? scheduleEnd(schedule, floatingZone)
				: occurrenceEnd(details.endDate ?? details.startDate);
			if (end > now) {
				if (closed) break;
				if (schedule) result.push(desired(uid, occurrence, fields, schedule));
				if (++upcoming >= UPCOMING_OCCURRENCES) break;
			} else if (schedule && known.has(occurrence)) {
				result.push(desired(uid, occurrence, fields, schedule));
			}
		}
		return result;
	}

	for (const object of input.objects) {
		let tasks: ICAL.Component[];
		try {
			tasks = new ICAL.Component(ICAL.parse(object.data)).getAllSubcomponents(
				'vtodo'
			);
		} catch (error) {
			unsupported.push({
				taskId: object.url,
				title: null,
				reason: `Resource could not be parsed as iCalendar: ${errorReason(error)}`,
				url: object.url
			});
			deleteOrphans = false;
			continue;
		}
		const uids = new Set(tasks.map((task) => getValue(task, 'uid')));
		if ([...uids].some((uid) => typeof uid !== 'string' || !uid)) {
			unsupported.push({
				taskId: object.url,
				title: taskTitle(tasks[0]),
				reason: 'A task in this resource has no UID',
				...locatingDetails(object.url, tasks[0])
			});
			deleteOrphans = false;
			continue;
		}
		const masters = tasks.filter((task) => !task.hasProperty('recurrence-id'));
		const exceptions = tasks.filter((task) =>
			task.hasProperty('recurrence-id')
		);
		for (const uid of uids as Set<string>) {
			const uidMasters = masters.filter(
				(task) => getValue(task, 'uid') === uid
			);
			const title = taskTitle(uidMasters[0]);
			const located = locatingDetails(
				object.url,
				uidMasters[0] ?? tasks.find((task) => getValue(task, 'uid') === uid)
			);
			if (seenUids.has(uid)) {
				unsupportedTask(
					uid,
					`UID appears in more than one resource (also in ${object.url})`,
					title,
					located
				);
				for (let index = events.length - 1; index >= 0; index--)
					if (events[index].uid === uid) events.splice(index, 1);
				continue;
			}
			seenUids.add(uid);
			if (uidMasters.length !== 1) {
				unsupportedTask(
					uid,
					uidMasters.length === 0
						? 'Only exception occurrences were found; the master task is missing'
						: 'More than one master task shares this UID',
					title,
					located
				);
				continue;
			}
			const [master] = uidMasters;
			try {
				const event = new ICAL.Event(master, {
					exceptions: relatedExceptions(master, exceptions)
				});
				if (isRecurringMaster(master, event)) {
					events.push(...recurringEvents(uid, object.url, master, event));
					continue;
				}
				const fields = caldavTaskFields(master);
				// Cancelled tasks are not mirrored and their schedule is not
				// examined; an existing event is deleted.
				if (fields.status === 'CANCELLED') continue;
				if (master.hasProperty('rrule') || master.hasProperty('rdate'))
					throw new TypeError('Recurring task has no start');
				const schedule = caldavTaskSchedule(master, floatingZone);
				if (schedule) events.push(desired(uid, '', fields, schedule));
				else
					undated.push({
						taskId: uid,
						title,
						reason: 'Task has neither a start nor a due date',
						...located
					});
			} catch (error) {
				unsupportedTask(
					uid,
					errorReason(error),
					title,
					error instanceof OccurrenceError ? error.details : located
				);
			}
		}
	}

	const issues: SyncIssue[] = [];
	for (const [type, details] of [
		['undated', undated],
		['unsupported', unsupported]
	] as const) {
		if (!details.length) continue;
		const taskIds = details.map((detail) => detail.taskId);
		issues.push({ id: issueId(type, taskIds), type, taskIds, details });
	}
	return { events, issues, preservedUids, taskUids: seenUids, deleteOrphans };
}
