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
import type { SyncIssue } from './repository.js';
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

function isClosed(status: SyncTaskFields['status']): boolean {
	return status === 'COMPLETED' || status === 'CANCELLED';
}

function issueId(type: SyncIssue['type'], taskIds: string[]): string {
	return createHash('sha256')
		.update(`${type}\u0000${taskIds.join('\u0000')}`)
		.digest('hex')
		.slice(0, 32);
}

export function planTaskMirror(input: MirrorInput): MirrorPlan {
	const { taskCalendarIdentity, existing, now, floatingZone } = input;
	const events: DesiredEvent[] = [];
	const undated: string[] = [];
	const unsupported: string[] = [];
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

	function unsupportedTask(uid: string): void {
		unsupported.push(uid);
		preservedUids.add(uid);
	}

	function recurringEvents(
		uid: string,
		master: ICAL.Component,
		event: ICAL.Event
	): DesiredEvent[] {
		const closed = isClosed(caldavTaskFields(master).status);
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
			const schedule = caldavTaskSchedule(component, floatingZone);
			if (!schedule) throw new TypeError('Recurring occurrence has no date');
			const fields = caldavTaskFields(component);
			if (scheduleEnd(schedule, floatingZone) > now) {
				if (closed) break;
				result.push(desired(uid, occurrence, fields, schedule));
				if (++upcoming >= UPCOMING_OCCURRENCES) break;
			} else if (known.has(occurrence)) {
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
		} catch {
			unsupported.push(object.url);
			deleteOrphans = false;
			continue;
		}
		const uids = new Set(tasks.map((task) => getValue(task, 'uid')));
		if ([...uids].some((uid) => typeof uid !== 'string' || !uid)) {
			unsupported.push(object.url);
			deleteOrphans = false;
			continue;
		}
		const masters = tasks.filter((task) => !task.hasProperty('recurrence-id'));
		const exceptions = tasks.filter((task) =>
			task.hasProperty('recurrence-id')
		);
		for (const uid of uids as Set<string>) {
			if (seenUids.has(uid)) {
				unsupportedTask(uid);
				for (let index = events.length - 1; index >= 0; index--)
					if (events[index].uid === uid) events.splice(index, 1);
				continue;
			}
			seenUids.add(uid);
			const uidMasters = masters.filter(
				(task) => getValue(task, 'uid') === uid
			);
			if (uidMasters.length !== 1) {
				unsupportedTask(uid);
				continue;
			}
			const [master] = uidMasters;
			try {
				const event = new ICAL.Event(master, {
					exceptions: relatedExceptions(master, exceptions)
				});
				if (isRecurringMaster(master, event)) {
					events.push(...recurringEvents(uid, master, event));
					continue;
				}
				if (master.hasProperty('rrule') || master.hasProperty('rdate'))
					throw new TypeError('Recurring task has no start');
				const schedule = caldavTaskSchedule(master, floatingZone);
				const fields = caldavTaskFields(master);
				if (schedule) events.push(desired(uid, '', fields, schedule));
				else undated.push(uid);
			} catch {
				unsupportedTask(uid);
			}
		}
	}

	const issues: SyncIssue[] = [];
	for (const [type, taskIds] of [
		['undated', undated],
		['unsupported', unsupported]
	] as const)
		if (taskIds.length)
			issues.push({ id: issueId(type, taskIds), type, taskIds });
	return { events, issues, preservedUids, taskUids: seenUids, deleteOrphans };
}
