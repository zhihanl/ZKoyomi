import { Temporal } from 'temporal-polyfill';
import type { RecurrenceDay, RecurrenceRule } from '../types.js';

export type QuickEntryField =
	'date' | 'time' | 'duration' | 'calendar' | 'kind' | 'repeat' | 'reminder';

export const quickEntryFields: readonly QuickEntryField[] = [
	'date',
	'time',
	'duration',
	'calendar',
	'kind',
	'repeat',
	'reminder'
];

export type QuickEntryReminder =
	| { kind: 'before'; minutes: number }
	| { kind: 'at'; time: Temporal.PlainTime };

export type QuickEntryClauseValue =
	| { field: 'date'; date: Temporal.PlainDate }
	| {
			field: 'time';
			startTime: Temporal.PlainTime;
			endTime: Temporal.PlainTime | null;
	  }
	| { field: 'duration'; minutes: number }
	| { field: 'calendar'; calendarId: string }
	| { field: 'kind'; kind: 'event' | 'task' }
	| { field: 'repeat'; rule: RecurrenceRule }
	| { field: 'reminder'; reminder: QuickEntryReminder };

/** A recognised span of the raw text and the field value it produces. */
export type QuickEntryClause = QuickEntryClauseValue & {
	/** Character offsets into the raw text, end exclusive. */
	start: number;
	end: number;
};

export interface QuickEntryCalendar {
	id: string;
	name: string;
}

export interface QuickEntryContext {
	/** The current moment in the display time zone. */
	now: Temporal.ZonedDateTime;
	/** Writable calendars the `#name` clause may target. */
	calendars: readonly QuickEntryCalendar[];
}

export interface QuickEntryDraft {
	title: string;
	kind: 'event' | 'task' | null;
	calendarId: string | null;
	date: Temporal.PlainDate | null;
	startTime: Temporal.PlainTime | null;
	endTime: Temporal.PlainTime | null;
	durationMinutes: number | null;
	recurrenceRule: RecurrenceRule | null;
	reminder: QuickEntryReminder | null;
	clauses: QuickEntryClause[];
}

const WEEKDAYS: Record<string, number> = {
	monday: 1,
	mon: 1,
	tuesday: 2,
	tue: 2,
	tues: 2,
	wednesday: 3,
	wed: 3,
	thursday: 4,
	thu: 4,
	thur: 4,
	thurs: 4,
	friday: 5,
	fri: 5,
	saturday: 6,
	sat: 6,
	sunday: 7,
	sun: 7
};
const WEEKDAY_PATTERN =
	'(?:mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
const RECURRENCE_DAYS: RecurrenceDay[] = [
	'MO',
	'TU',
	'WE',
	'TH',
	'FR',
	'SA',
	'SU'
];

const MONTHS: Record<string, number> = {
	jan: 1,
	feb: 2,
	mar: 3,
	apr: 4,
	may: 5,
	jun: 6,
	jul: 7,
	aug: 8,
	sep: 9,
	oct: 10,
	nov: 11,
	dec: 12
};
const MONTH_PATTERN =
	'(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

/** Clock time: `3pm`, `3:30 pm`, `15:00`, `noon`, `midnight`; am/pm is optional so range starts can inherit it. */
const TIME_PATTERN =
	'(?:(noon|midnight)|(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm|a\\.m\\.|p\\.m\\.)?)';
const DURATION_UNIT_PATTERN =
	'(min|mins|minute|minutes|m|h|hr|hrs|hour|hours|d|day|days)';

const BOUNDARY_BEFORE = '(?<![\\w#!/:.-])';
const BOUNDARY_AFTER = '(?![\\w/:-])';

interface Span {
	start: number;
	end: number;
}

interface Match extends Span {
	groups: (string | undefined)[];
}

function allMatches(pattern: string, text: string): Match[] {
	const regex = new RegExp(
		`${BOUNDARY_BEFORE}${pattern}${BOUNDARY_AFTER}`,
		'gi'
	);
	const matches: Match[] = [];
	for (const match of text.matchAll(regex)) {
		matches.push({
			start: match.index,
			end: match.index + match[0].length,
			groups: match.slice(1)
		});
	}
	return matches;
}

function timeFromGroups(
	groups: (string | undefined)[],
	offset: number,
	inheritedPeriod?: string
): Temporal.PlainTime | null {
	const [word, hourText, minuteText, periodText] = groups.slice(
		offset,
		offset + 4
	);
	if (word)
		return Temporal.PlainTime.from(
			word.toLowerCase() === 'noon' ? '12:00' : '00:00'
		);
	if (hourText === undefined) return null;
	const period = (periodText ?? inheritedPeriod)
		?.toLowerCase()
		.replace(/\./g, '');
	let hour = Number(hourText);
	const minute = minuteText === undefined ? 0 : Number(minuteText);
	if (minute > 59) return null;
	if (period) {
		if (hour < 1 || hour > 12) return null;
		hour = period === 'am' ? hour % 12 : (hour % 12) + 12;
	} else {
		// Without am/pm only explicit `HH:MM` is a time; bare numbers stay in the title.
		if (minuteText === undefined || hour > 23) return null;
	}
	return Temporal.PlainTime.from({ hour, minute });
}

function overlaps(range: Span, claimed: readonly Span[]): boolean {
	return claimed.some(
		(other) => range.start < other.end && other.start < range.end
	);
}

/** The right-most match that does not touch an already claimed span and builds a value. */
function rightmost<T>(
	matches: Match[],
	claimed: readonly Span[],
	build: (match: Match) => T | null
): (T & Span) | null {
	for (let index = matches.length - 1; index >= 0; index -= 1) {
		const match = matches[index];
		if (overlaps(match, claimed)) continue;
		const value = build(match);
		if (value !== null) return { ...value, start: match.start, end: match.end };
	}
	return null;
}

function durationMinutes(amountText: string, unit: string): number | null {
	const amount = Number(amountText);
	if (!Number.isFinite(amount) || amount <= 0) return null;
	const normalized = unit.toLowerCase();
	const factor = normalized.startsWith('d')
		? 1440
		: normalized.startsWith('h')
			? 60
			: 1;
	const minutes = Math.round(amount * factor);
	return minutes > 0 ? minutes : null;
}

function monthNumber(name: string): number | null {
	return MONTHS[name.toLowerCase().slice(0, 3)] ?? null;
}

function parseCalendar(
	text: string,
	claimed: readonly Span[],
	calendars: readonly QuickEntryCalendar[]
): QuickEntryClause | null {
	const matches = allMatches('#(?:"([^"]+)"|([^\\s"#!]+))', text);
	return rightmost(matches, claimed, ({ groups }) => {
		const name = (groups[0] ?? groups[1] ?? '').trim().toLowerCase();
		if (!name) return null;
		const normalized = (calendar: QuickEntryCalendar) =>
			calendar.name.trim().toLowerCase();
		const calendar =
			calendars.find((candidate) => normalized(candidate) === name) ??
			calendars.find((candidate) => normalized(candidate).startsWith(name));
		return calendar
			? ({ field: 'calendar', calendarId: calendar.id } as const)
			: null;
	});
}

function parseKind(
	text: string,
	claimed: readonly Span[]
): QuickEntryClause | null {
	const matches = allMatches('!(task|todo|event)', text);
	return rightmost(matches, claimed, ({ groups }) => ({
		field: 'kind' as const,
		kind:
			groups[0]?.toLowerCase() === 'event'
				? ('event' as const)
				: ('task' as const)
	}));
}

function parseReminder(
	text: string,
	claimed: readonly Span[]
): QuickEntryClause | null {
	const before = allMatches(
		`remind(?:\\s+me)?\\s+(\\d+(?:\\.\\d+)?)\\s*${DURATION_UNIT_PATTERN}(?:\\s+(?:before|prior|ahead|early))?`,
		text
	);
	const at = allMatches(`remind(?:\\s+me)?\\s+at\\s+${TIME_PATTERN}`, text);
	const candidates = [
		...before.map((match) => ({ match, kind: 'before' as const })),
		...at.map((match) => ({ match, kind: 'at' as const }))
	].sort((a, b) => a.match.start - b.match.start);
	for (let index = candidates.length - 1; index >= 0; index -= 1) {
		const { match, kind } = candidates[index];
		if (overlaps(match, claimed)) continue;
		if (kind === 'before') {
			const minutes = durationMinutes(match.groups[0]!, match.groups[1]!);
			if (minutes === null) continue;
			return {
				field: 'reminder',
				reminder: { kind: 'before', minutes },
				start: match.start,
				end: match.end
			};
		}
		const time = timeFromGroups(match.groups, 0);
		if (!time) continue;
		return {
			field: 'reminder',
			reminder: { kind: 'at', time },
			start: match.start,
			end: match.end
		};
	}
	return null;
}

function weekdayList(text: string): RecurrenceDay[] | null {
	const days: RecurrenceDay[] = [];
	for (const token of text.toLowerCase().split(/\s*(?:,|and|&)\s*|\s+/)) {
		if (!token) continue;
		const day = WEEKDAYS[token];
		if (!day) return null;
		const code = RECURRENCE_DAYS[day - 1];
		if (!days.includes(code)) days.push(code);
	}
	return days.length ? days : null;
}

function frequencyFor(unit: string): RecurrenceRule['frequency'] {
	const normalized = unit.toLowerCase();
	if (normalized.startsWith('da')) return 'daily';
	if (normalized.startsWith('we')) return 'weekly';
	if (normalized.startsWith('mo')) return 'monthly';
	return 'yearly';
}

function parseRepeat(
	text: string,
	claimed: readonly Span[]
): QuickEntryClause | null {
	const candidates: { match: Match; rule: RecurrenceRule | null }[] = [];
	for (const match of allMatches(
		'(daily|weekly|monthly|yearly|annually)',
		text
	)) {
		const word = match.groups[0]!.toLowerCase();
		candidates.push({
			match,
			rule: { frequency: word === 'annually' ? 'yearly' : frequencyFor(word) }
		});
	}
	for (const match of allMatches('every\\s+weekday', text))
		candidates.push({
			match,
			rule: { frequency: 'weekly', byDay: ['MO', 'TU', 'WE', 'TH', 'FR'] }
		});
	for (const match of allMatches(
		'every\\s+(other\\s+|\\d+\\s+)?(day|days|week|weeks|month|months|year|years)',
		text
	)) {
		const count = match.groups[0]?.trim().toLowerCase();
		const interval =
			count === undefined ? 1 : count === 'other' ? 2 : Number(count);
		if (!Number.isInteger(interval) || interval < 1) continue;
		const frequency = frequencyFor(match.groups[1]!);
		candidates.push({
			match,
			rule: interval === 1 ? { frequency } : { frequency, interval }
		});
	}
	for (const match of allMatches(
		`every\\s+(${WEEKDAY_PATTERN}(?:\\s*(?:,|and|&)\\s*${WEEKDAY_PATTERN})*)`,
		text
	)) {
		const byDay = weekdayList(match.groups[0]!);
		candidates.push({
			match,
			rule: byDay ? { frequency: 'weekly', byDay } : null
		});
	}
	candidates.sort(
		(a, b) => a.match.start - b.match.start || b.match.end - a.match.end
	);
	for (let index = candidates.length - 1; index >= 0; index -= 1) {
		const { match, rule } = candidates[index];
		if (!rule || overlaps(match, claimed)) continue;
		return { field: 'repeat', rule, start: match.start, end: match.end };
	}
	return null;
}

function parseDuration(
	text: string,
	claimed: readonly Span[]
): QuickEntryClause | null {
	const matches = allMatches(
		`for\\s+(\\d+(?:\\.\\d+)?)\\s*${DURATION_UNIT_PATTERN}`,
		text
	);
	return rightmost(matches, claimed, ({ groups }) => {
		const minutes = durationMinutes(groups[0]!, groups[1]!);
		return minutes === null ? null : ({ field: 'duration', minutes } as const);
	});
}

function parseTime(
	text: string,
	claimed: readonly Span[]
): QuickEntryClause | null {
	const ranges = allMatches(
		`(?:at\\s+|from\\s+)?${TIME_PATTERN}\\s*(?:-|–|—|to|until|till)\\s*${TIME_PATTERN}`,
		text
	);
	const range = rightmost(ranges, claimed, ({ groups }) => {
		const end = timeFromGroups(groups, 4);
		if (!end) return null;
		const start = timeFromGroups(groups, 0, groups[7]);
		if (!start) return null;
		return { field: 'time', startTime: start, endTime: end } as const;
	});
	const singles = allMatches(`(?:at\\s+)?${TIME_PATTERN}`, text);
	const single = rightmost(
		singles,
		range ? [...claimed, range] : claimed,
		({ groups }) => {
			const start = timeFromGroups(groups, 0);
			return start
				? ({ field: 'time', startTime: start, endTime: null } as const)
				: null;
		}
	);
	const hours = allMatches('at\\s+(\\d{1,2})', text);
	const hour = rightmost(
		hours,
		[...claimed, ...(range ? [range] : []), ...(single ? [single] : [])],
		({ groups }) => {
			const value = Number(groups[0]);
			return value <= 23
				? ({
						field: 'time',
						startTime: Temporal.PlainTime.from({ hour: value }),
						endTime: null
					} as const)
				: null;
		}
	);
	const candidates = [range, single, hour].filter(
		(clause): clause is NonNullable<typeof clause> => clause !== null
	);
	candidates.sort((a, b) => b.start - a.start);
	return candidates[0] ?? null;
}

type DateResolver = (
	now: Temporal.ZonedDateTime,
	time: Temporal.PlainTime | null
) => Temporal.PlainDate | null;

function nextWeekday(
	today: Temporal.PlainDate,
	weekday: number,
	allowToday: boolean,
	skipFirst: boolean
): Temporal.PlainDate {
	let delta = (weekday - today.dayOfWeek + 7) % 7;
	if (delta === 0 && !allowToday) delta = 7;
	if (skipFirst) delta += 7;
	return today.add({ days: delta });
}

function safeDate(
	year: number,
	month: number,
	day: number
): Temporal.PlainDate | null {
	try {
		return Temporal.PlainDate.from(
			{ year, month, day },
			{ overflow: 'reject' }
		);
	} catch {
		return null;
	}
}

/** The given month and day this year, or next year once it has passed. */
function upcoming(
	today: Temporal.PlainDate,
	month: number,
	day: number,
	year: number | null
): Temporal.PlainDate | null {
	if (year !== null) return safeDate(year, month, day);
	const thisYear = safeDate(today.year, month, day);
	if (thisYear && Temporal.PlainDate.compare(thisYear, today) >= 0)
		return thisYear;
	return safeDate(today.year + 1, month, day) ?? thisYear;
}

function parseDate(
	text: string,
	claimed: readonly Span[],
	now: Temporal.ZonedDateTime,
	time: Temporal.PlainTime | null
): QuickEntryClause | null {
	const candidates: { match: Match; resolve: DateResolver }[] = [];
	const push = (
		pattern: string,
		resolve: (groups: (string | undefined)[]) => DateResolver | null
	) => {
		for (const match of allMatches(pattern, text)) {
			const resolver = resolve(match.groups);
			if (resolver) candidates.push({ match, resolve: resolver });
		}
	};
	push('(today|tonight)', () => (current) => current.toPlainDate());
	push(
		'(tomorrow|tmr|tmrw)',
		() => (current) => current.toPlainDate().add({ days: 1 })
	);
	push(`(?:on\\s+)?(?:(next|this)\\s+)?(${WEEKDAY_PATTERN})`, (groups) => {
		const qualifier = groups[0]?.toLowerCase();
		const weekday = WEEKDAYS[groups[1]!.toLowerCase()];
		if (!weekday) return null;
		return (current, clockTime) => {
			const todayAhead =
				clockTime !== null &&
				Temporal.PlainTime.compare(clockTime, current.toPlainTime()) > 0;
			return nextWeekday(
				current.toPlainDate(),
				weekday,
				qualifier === 'this' || todayAhead,
				qualifier === 'next'
			);
		};
	});
	push(
		'next\\s+week',
		() => (current) => current.toPlainDate().add({ days: 7 })
	);
	push('in\\s+(\\d+)\\s+(day|days|week|weeks)', (groups) => {
		const amount = Number(groups[0]);
		if (!Number.isInteger(amount) || amount < 1) return null;
		const weeks = groups[1]!.toLowerCase().startsWith('week');
		return (current) =>
			current.toPlainDate().add(weeks ? { weeks: amount } : { days: amount });
	});
	push(
		`(?:on\\s+)?(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`,
		(groups) => {
			const month = monthNumber(groups[0]!);
			const day = Number(groups[1]);
			const year = groups[2] ? Number(groups[2]) : null;
			if (!month) return null;
			return (current) => upcoming(current.toPlainDate(), month, day, year);
		}
	);
	push(
		`(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})\\.?(?:,?\\s+(\\d{4}))?`,
		(groups) => {
			const day = Number(groups[0]);
			const month = monthNumber(groups[1]!);
			const year = groups[2] ? Number(groups[2]) : null;
			if (!month) return null;
			return (current) => upcoming(current.toPlainDate(), month, day, year);
		}
	);
	push('(?:on\\s+)?(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?', (groups) => {
		const month = Number(groups[0]);
		const day = Number(groups[1]);
		const year = groups[2]
			? groups[2].length === 2
				? 2000 + Number(groups[2])
				: Number(groups[2])
			: null;
		if (month < 1 || month > 12) return null;
		return (current) => upcoming(current.toPlainDate(), month, day, year);
	});
	push('(?:on\\s+)?(\\d{4})-(\\d{2})-(\\d{2})', (groups) => {
		const date = safeDate(
			Number(groups[0]),
			Number(groups[1]),
			Number(groups[2])
		);
		return date ? () => date : null;
	});
	push('(?:on\\s+)?the\\s+(\\d{1,2})(?:st|nd|rd|th)', (groups) => {
		const day = Number(groups[0]);
		if (day < 1 || day > 31) return null;
		return (current) => {
			const today = current.toPlainDate();
			const thisMonth = safeDate(today.year, today.month, day);
			if (thisMonth && Temporal.PlainDate.compare(thisMonth, today) >= 0)
				return thisMonth;
			const next = today.add({ months: 1 });
			return safeDate(next.year, next.month, day);
		};
	});
	candidates.sort(
		(a, b) => a.match.start - b.match.start || b.match.end - a.match.end
	);
	for (let index = candidates.length - 1; index >= 0; index -= 1) {
		const { match, resolve } = candidates[index];
		if (overlaps(match, claimed)) continue;
		const date = resolve(now, time);
		if (!date) continue;
		return { field: 'date', date, start: match.start, end: match.end };
	}
	return null;
}

/** Removes claimed spans and tidies the remaining text into a title. */
function remainingTitle(
	text: string,
	clauses: readonly QuickEntryClause[]
): string {
	const sorted = [...clauses].sort((a, b) => a.start - b.start);
	let title = '';
	let cursor = 0;
	for (const clause of sorted) {
		title += text.slice(cursor, clause.start) + ' ';
		cursor = clause.end;
	}
	title += text.slice(cursor);
	return title
		.replace(/\s+/g, ' ')
		.replace(/\s+([,.;:])/g, '$1')
		.replace(/^[\s,;:-]+|[\s,;:-]+$/g, '')
		.trim();
}

/**
 * Parses one line of quick-entry text. Each field takes its right-most
 * clause that does not overlap an earlier field's clause; unrecognised text
 * stays in the title. A time without a date means today, or tomorrow once
 * that time has passed.
 */
export function parseQuickEntry(
	text: string,
	context: QuickEntryContext
): QuickEntryDraft {
	const clauses: QuickEntryClause[] = [];
	const claim = <T extends QuickEntryClause | null>(clause: T): T => {
		if (clause) clauses.push(clause);
		return clause;
	};
	const calendar = claim(parseCalendar(text, clauses, context.calendars));
	const kind = claim(parseKind(text, clauses));
	const reminder = claim(parseReminder(text, clauses));
	const repeat = claim(parseRepeat(text, clauses));
	const duration = claim(parseDuration(text, clauses));
	const time = claim(parseTime(text, clauses));
	const startTime = time?.field === 'time' ? time.startTime : null;
	const date = claim(parseDate(text, clauses, context.now, startTime));

	let resolvedDate = date?.field === 'date' ? date.date : null;
	if (!resolvedDate && startTime) {
		const today = context.now.toPlainDate();
		resolvedDate =
			Temporal.PlainTime.compare(startTime, context.now.toPlainTime()) > 0
				? today
				: today.add({ days: 1 });
	}

	return {
		title: remainingTitle(text, clauses),
		kind: kind?.field === 'kind' ? kind.kind : null,
		calendarId: calendar?.field === 'calendar' ? calendar.calendarId : null,
		date: resolvedDate,
		startTime,
		endTime: time?.field === 'time' ? time.endTime : null,
		durationMinutes: duration?.field === 'duration' ? duration.minutes : null,
		recurrenceRule: repeat?.field === 'repeat' ? repeat.rule : null,
		reminder: reminder?.field === 'reminder' ? reminder.reminder : null,
		clauses: clauses.sort((a, b) => a.start - b.start)
	};
}

/** Deletes a clause's text, collapsing the whitespace it leaves behind. */
export function removeClauseText(text: string, clause: Span): string {
	const before = text.slice(0, clause.start).replace(/\s+$/, '');
	const after = text.slice(clause.end).replace(/^\s+/, '');
	return before && after ? `${before} ${after}` : before + after;
}
