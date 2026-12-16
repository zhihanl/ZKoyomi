import { Temporal } from 'temporal-polyfill';
import type { ItemCreate } from './client-store.js';
import { isRecurring, sameRecurrenceRule } from './recurrence.js';
import type {
	Calendar,
	CalendarItem,
	EventAvailability,
	EventVisibility,
	ItemPatch,
	Participant,
	PlainDate,
	RecurrenceRule,
	Reminder
} from './types.js';

/** The editor's field values at the moment of saving. */
export interface EditorSnapshot {
	kind: 'event' | 'task';
	title: string;
	location: string;
	description: string;
	calendarId: string;
	allDay: boolean;
	/** A task with no start; `start`/`end` are then ignored. */
	undated: boolean;
	start: string;
	end: string;
	timeZone: string;
	recurrence: RecurrenceRule | null;
	reminders: Reminder[];
	participants: Participant[];
	availability: EventAvailability;
	visibility: EventVisibility;
	completed: boolean;
}

export interface EntrySchedule {
	start: string | null;
	end: string | null;
}

export type EventDetails = {
	availability?: EventAvailability;
	visibility?: EventVisibility;
};

/**
 * The editor's all-day Ends field holds the last covered day; items and the
 * wire format use the exclusive day after it.
 */
export function allDayEndFromField(end: string): string {
	return Temporal.PlainDate.from(end).add({ days: 1 }).toString();
}

export function allDayFieldFromEnd(end: PlainDate | string): string {
	return Temporal.PlainDate.from(end).subtract({ days: 1 }).toString();
}

/**
 * The length of an editor schedule, or null when empty or inverted. All-day
 * lengths count covered days, so a start and end on the same date is one day.
 */
export function scheduleDuration(
	start: string,
	end: string,
	allDay: boolean
): { minutes?: number; days?: number } | null {
	try {
		if (allDay) {
			const days =
				Temporal.PlainDate.from(start).until(Temporal.PlainDate.from(end))
					.days + 1;
			return days > 0 ? { days } : null;
		}
		const minutes = Temporal.PlainDateTime.from(start)
			.until(Temporal.PlainDateTime.from(end))
			.total({ unit: 'minutes' });
		return minutes > 0 ? { minutes } : null;
	} catch {
		return null;
	}
}

/**
 * The end field value that keeps `duration` after the start changes to
 * `start`, falling back to one day or the default length; null while the
 * start is only partially typed, so the previous end is kept.
 */
export function endForStart(
	start: string,
	duration: { minutes?: number; days?: number } | null,
	allDay: boolean,
	snapMinutes: number
): string | null {
	try {
		if (allDay)
			return Temporal.PlainDate.from(start)
				.add({ days: (duration?.days ?? 1) - 1 })
				.toString();
		return Temporal.PlainDateTime.from(start)
			.add({ minutes: duration?.minutes ?? Math.max(30, snapMinutes) })
			.toString()
			.slice(0, 16);
	} catch {
		return null;
	}
}

/** True when two schedule strings denote the same date or instant. */
export function sameEditorTime(a: string | null, b: string | null): boolean {
	if (!a || !b) return a === b;
	const date = /^\d{4}-\d{2}-\d{2}$/.test(a);
	if (date !== /^\d{4}-\d{2}-\d{2}$/.test(b)) return false;
	return date
		? a === b
		: Temporal.ZonedDateTime.compare(
				Temporal.ZonedDateTime.from(a),
				Temporal.ZonedDateTime.from(b)
			) === 0;
}

/** The calendar the entry is saved to, or an error explaining why it cannot be. */
export function resolveDestination(
	calendars: readonly Calendar[],
	snapshot: EditorSnapshot
): Calendar {
	const destination = calendars.find(
		(calendar) => calendar.id === snapshot.calendarId
	);
	if (
		!destination ||
		destination.readOnly ||
		(snapshot.kind === 'event'
			? !destination.supports.events
			: !destination.supports.tasks)
	) {
		throw new Error(
			`Choose a writable calendar that supports ${snapshot.kind}s.`
		);
	}
	return destination;
}

/** The wire-format start and end for the snapshot's schedule. */
export function scheduleStrings(snapshot: EditorSnapshot): EntrySchedule {
	if (snapshot.undated) return { start: null, end: null };
	if (snapshot.allDay)
		return {
			start: Temporal.PlainDate.from(snapshot.start).toString(),
			end: allDayEndFromField(snapshot.end)
		};
	const convert = (value: string) =>
		Temporal.PlainDateTime.from(value)
			.toZonedDateTime(snapshot.timeZone)
			.toString();
	return { start: convert(snapshot.start), end: convert(snapshot.end) };
}

/** Event-only fields the destination accepts. */
export function eventDetails(
	snapshot: EditorSnapshot,
	destination: Calendar
): EventDetails {
	if (snapshot.kind !== 'event') return {};
	return {
		...(destination.capabilities?.availability === 'read-write'
			? { availability: snapshot.availability }
			: {}),
		...(destination.capabilities?.visibility === 'read-write'
			? { visibility: snapshot.visibility }
			: {})
	};
}

export function participantsChanged(
	snapshot: EditorSnapshot,
	original: CalendarItem | null
): boolean {
	return (
		JSON.stringify(snapshot.participants) !==
		JSON.stringify(original?.participants ?? [])
	);
}

/** Whether the provider may notify participants, so the user must confirm. */
export function needsParticipantConfirmation(
	snapshot: EditorSnapshot,
	destination: Calendar,
	changed: boolean
): boolean {
	return (
		snapshot.kind === 'event' &&
		changed &&
		destination.capabilities?.participantNotifications === 'controllable'
	);
}

export interface PatchPlan {
	patch: ItemPatch;
	/** Something other than the version fields is in the patch. */
	fieldsChanged: boolean;
	completionChanged: boolean;
	/** Completing one occurrence of a recurring task, saved alone with occurrence scope. */
	completingOccurrence: boolean;
	repeatChanged: boolean;
}

/**
 * The patch that turns `original` into the snapshot, including only fields
 * that changed and that the destination can write. Throws when a task would
 * gain a repeat rule without an explicit start.
 */
export function planEntryPatch(
	snapshot: EditorSnapshot,
	original: CalendarItem,
	destination: Calendar,
	displayZone: string,
	originalTimes: { start: string; end: string } | null,
	schedule: EntrySchedule,
	details: EventDetails,
	changedParticipants: boolean
): PatchPlan {
	const completionChanged = Boolean(
		original.task &&
		snapshot.completed !== (original.task.status === 'COMPLETED')
	);
	const completingOccurrence =
		completionChanged && snapshot.completed && isRecurring(original);
	const patch: ItemPatch = {
		scope: 'series',
		etag: original.etag,
		seriesEtag: original.seriesEtag
	};
	if (snapshot.title !== original.title) patch.title = snapshot.title;
	if (snapshot.location !== (original.location ?? ''))
		patch.location = snapshot.location || null;
	if (snapshot.description !== (original.description ?? ''))
		patch.description = snapshot.description || null;
	if (snapshot.calendarId !== original.calendarId)
		patch.calendarId = snapshot.calendarId;
	const scheduleChanged =
		snapshot.allDay !== original.allDay ||
		snapshot.undated !== (original.start === null) ||
		(!snapshot.undated &&
			(!sameEditorTime(schedule.start, originalTimes?.start ?? null) ||
				!sameEditorTime(schedule.end, originalTimes?.end ?? null)));
	if (scheduleChanged) {
		patch.start = schedule.start;
		patch.end = schedule.end;
		if (!snapshot.undated) patch.allDay = snapshot.allDay;
	}
	if (
		destination.capabilities?.timeZone === 'read-write' &&
		snapshot.timeZone !==
			(original.timeZone ??
				(original.start instanceof Temporal.ZonedDateTime
					? original.start.timeZoneId
					: displayZone))
	)
		patch.timeZone = snapshot.timeZone;
	const repeatChanged = !sameRecurrenceRule(
		snapshot.recurrence,
		original.recurrenceRule
	);
	if (
		destination.capabilities?.recurrence === 'read-write' &&
		repeatChanged &&
		!completingOccurrence
	) {
		if (
			snapshot.kind === 'task' &&
			(snapshot.undated || (!original.task?.start && !scheduleChanged))
		)
			throw new Error(
				'Set an explicit start schedule before repeating this task.'
			);
		patch.recurrenceRule = snapshot.recurrence;
	}
	if (
		destination.capabilities?.reminders === 'read-write' &&
		JSON.stringify(snapshot.reminders) !==
			JSON.stringify(original.reminders ?? [])
	)
		patch.reminders = snapshot.reminders;
	if (snapshot.kind === 'event') {
		if (details.availability && details.availability !== original.availability)
			patch.availability = details.availability;
		if (details.visibility && details.visibility !== original.visibility)
			patch.visibility = details.visibility;
		if (
			destination.capabilities?.participants === 'read-write' &&
			changedParticipants
		) {
			patch.participants = snapshot.participants;
			patch.notifyParticipants = true;
		}
	}
	const fieldsChanged = Object.keys(patch).some(
		(key) => !['scope', 'etag', 'seriesEtag'].includes(key)
	);
	return {
		patch,
		fieldsChanged,
		completionChanged,
		completingOccurrence,
		repeatChanged
	};
}

/** The creation payload for a new entry, limited to what the destination can write. */
export function createPayload(
	snapshot: EditorSnapshot,
	destination: Calendar,
	schedule: EntrySchedule,
	details: EventDetails,
	changedParticipants: boolean
): ItemCreate {
	return {
		calendarId: snapshot.calendarId,
		title: snapshot.title,
		location: snapshot.location || null,
		description: snapshot.description || null,
		...details,
		allDay: snapshot.undated ? false : snapshot.allDay,
		start: schedule.start,
		end: schedule.end,
		kind: snapshot.kind,
		...(destination.capabilities?.recurrence === 'read-write'
			? { recurrenceRule: snapshot.recurrence }
			: {}),
		...(destination.capabilities?.timeZone === 'read-write'
			? { timeZone: snapshot.timeZone }
			: {}),
		...(destination.capabilities?.reminders === 'read-write'
			? { reminders: snapshot.reminders }
			: {}),
		...(snapshot.kind === 'event' &&
		destination.capabilities?.participants === 'read-write' &&
		changedParticipants
			? { participants: snapshot.participants, notifyParticipants: true }
			: {})
	};
}
