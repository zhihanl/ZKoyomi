import { Temporal } from 'temporal-polyfill';
import type { ItemCreate } from '../client-store.js';
import type { Calendar, RecurrenceRule, Reminder } from '../types.js';
import type {
	QuickEntryDraft,
	QuickEntryField,
	QuickEntryReminder
} from './parse.js';

/** Values chosen through the field buttons; each wins over the typed clause for its field. */
export interface QuickEntryOverrides {
	date?: Temporal.PlainDate | null;
	time?: { start: Temporal.PlainTime; end: Temporal.PlainTime | null } | null;
	duration?: number | null;
	calendar?: string | null;
	kind?: 'event' | 'task' | null;
	repeat?: RecurrenceRule | null;
	/** `'none'` explicitly declines the app's default reminder. */
	reminder?: QuickEntryReminder | 'none' | null;
}

export interface QuickEntryDefaults {
	kind: 'event' | 'task';
	/** Destination when neither the text nor a button names one. */
	calendarId: string | null;
	/** Date used when the text has none; null leaves tasks undated. */
	date: Temporal.PlainDate | null;
	timeZone: string;
	snapMinutes: number;
	/** The app's default reminders for a dated entry of this kind in this calendar. */
	defaultReminders: (
		kind: 'event' | 'task',
		calendar: Calendar | undefined,
		dated: boolean
	) => Reminder[];
	calendars: readonly Calendar[];
}

/** The draft with overrides applied, which the preview and the request share. */
export interface ResolvedQuickEntry {
	title: string;
	kind: 'event' | 'task';
	calendarId: string | null;
	date: Temporal.PlainDate | null;
	startTime: Temporal.PlainTime | null;
	endTime: Temporal.PlainTime | null;
	durationMinutes: number | null;
	recurrenceRule: RecurrenceRule | null;
	reminder: QuickEntryReminder | null;
	/** True when the user chose no reminder, so the default must not apply. */
	noReminder: boolean;
	/** Fields whose typed clause is superseded by a button value. */
	overridden: QuickEntryField[];
}

function has<K extends keyof QuickEntryOverrides>(
	overrides: QuickEntryOverrides,
	key: K
): overrides is QuickEntryOverrides &
	Record<K, NonNullable<QuickEntryOverrides[K]>> {
	return overrides[key] !== undefined && overrides[key] !== null;
}

export function resolveQuickEntry(
	draft: QuickEntryDraft,
	overrides: QuickEntryOverrides,
	defaults: Pick<QuickEntryDefaults, 'kind' | 'calendarId' | 'date'>
): ResolvedQuickEntry {
	const overridden: QuickEntryField[] = [];
	const typed = new Set(draft.clauses.map((clause) => clause.field));
	const mark = (field: QuickEntryField) => {
		if (typed.has(field)) overridden.push(field);
	};
	let startTime = draft.startTime;
	let endTime = draft.endTime;
	if (has(overrides, 'time')) {
		mark('time');
		startTime = overrides.time.start;
		endTime = overrides.time.end;
	}
	let date = draft.date;
	if (has(overrides, 'date')) {
		mark('date');
		date = overrides.date;
	}
	let durationMinutes = draft.durationMinutes;
	if (has(overrides, 'duration')) {
		mark('duration');
		durationMinutes = overrides.duration;
	}
	let calendarId = draft.calendarId;
	if (has(overrides, 'calendar')) {
		mark('calendar');
		calendarId = overrides.calendar;
	}
	let kind = draft.kind;
	if (has(overrides, 'kind')) {
		mark('kind');
		kind = overrides.kind;
	}
	let recurrenceRule = draft.recurrenceRule;
	if (has(overrides, 'repeat')) {
		mark('repeat');
		recurrenceRule = overrides.repeat;
	}
	let reminder = draft.reminder;
	let noReminder = false;
	if (has(overrides, 'reminder')) {
		mark('reminder');
		if (overrides.reminder === 'none') {
			reminder = null;
			noReminder = true;
		} else {
			reminder = overrides.reminder;
		}
	}
	return {
		title: draft.title,
		kind: kind ?? defaults.kind,
		calendarId: calendarId ?? defaults.calendarId,
		date: date ?? (startTime ? null : defaults.date),
		startTime,
		endTime,
		durationMinutes,
		recurrenceRule,
		reminder,
		noReminder,
		overridden
	};
}

export class QuickEntryError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'QuickEntryError';
	}
}

function reminderList(
	reminder: QuickEntryReminder | null,
	start: Temporal.ZonedDateTime | null,
	fallback: Reminder[]
): Reminder[] {
	if (!reminder) return fallback;
	if (reminder.kind === 'before')
		return [{ method: 'popup', minutes: reminder.minutes }];
	// An at-time reminder needs a timed start; date-only entries keep the app's all-day time.
	if (!start) return fallback;
	const trigger = start.toPlainDate().toZonedDateTime({
		timeZone: start.timeZoneId,
		plainTime: reminder.time
	});
	const minutes = Math.round(
		start.since(trigger, { largestUnit: 'minute' }).total({ unit: 'minute' })
	);
	return minutes >= 0 ? [{ method: 'popup', minutes }] : fallback;
}

/**
 * Builds the create request for a resolved quick entry: timed entries get the
 * typed range, duration, or the default duration; dated tasks are date-only;
 * tasks without a date stay undated; events always get a date.
 */
export function toItemCreate(
	resolved: ResolvedQuickEntry,
	defaults: QuickEntryDefaults
): ItemCreate {
	const title = resolved.title.trim();
	if (!title) throw new QuickEntryError('Enter a title for the entry.');
	const kind = resolved.kind;
	const calendarId = resolved.calendarId;
	if (!calendarId)
		throw new QuickEntryError(
			`Choose a calendar that accepts ${kind === 'event' ? 'events' : 'tasks'}.`
		);
	const calendar = defaults.calendars.find((entry) => entry.id === calendarId);
	if (
		calendar &&
		(calendar.readOnly ||
			(kind === 'event' ? !calendar.supports.events : !calendar.supports.tasks))
	)
		throw new QuickEntryError(
			`${calendar.name} does not accept ${kind === 'event' ? 'events' : 'tasks'}.`
		);

	const today = Temporal.Now.plainDateISO(defaults.timeZone);
	const date =
		resolved.date ??
		(resolved.startTime || kind === 'event' ? (defaults.date ?? today) : null);
	const defaultDuration = Math.max(30, defaults.snapMinutes);

	let start: Temporal.ZonedDateTime | null = null;
	let end: Temporal.ZonedDateTime | null = null;
	if (date && resolved.startTime) {
		start = date.toZonedDateTime({
			timeZone: defaults.timeZone,
			plainTime: resolved.startTime
		});
		if (resolved.endTime) {
			end = date.toZonedDateTime({
				timeZone: defaults.timeZone,
				plainTime: resolved.endTime
			});
			if (Temporal.ZonedDateTime.compare(end, start) <= 0)
				end = end.add({ days: 1 });
		} else {
			end = start.add({
				minutes: resolved.durationMinutes ?? defaultDuration
			});
		}
	}

	const dated = date !== null;
	const reminders = reminderList(
		resolved.reminder,
		start,
		resolved.noReminder ? [] : defaults.defaultReminders(kind, calendar, dated)
	);
	const base: ItemCreate = {
		calendarId,
		title,
		kind,
		allDay: dated && start === null,
		start: start?.toString() ?? date?.toString() ?? null,
		end:
			end?.toString() ??
			(date && resolved.durationMinutes && resolved.durationMinutes >= 1440
				? date.add({ days: Math.round(resolved.durationMinutes / 1440) })
				: date?.add({ days: 1 })
			)?.toString() ??
			null
	};
	if (start && calendar?.capabilities?.timeZone === 'read-write')
		base.timeZone = defaults.timeZone;
	if (
		resolved.recurrenceRule &&
		dated &&
		calendar?.capabilities?.recurrence !== 'read-only' &&
		calendar?.capabilities?.recurrence !== 'unsupported'
	)
		base.recurrenceRule = resolved.recurrenceRule;
	if (reminders.length && calendar?.capabilities?.reminders === 'read-write')
		base.reminders = reminders;
	return base;
}
