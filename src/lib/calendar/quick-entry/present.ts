import type { Temporal } from 'temporal-polyfill';
import type { QuickEntryClause, QuickEntryField } from './parse.js';

/** Presentation helpers for the quick-add field: labels, legend, mirror segments, and suggestions. */

export const fieldNames: Record<QuickEntryField, string> = {
	date: 'Date',
	time: 'Time',
	duration: 'Duration',
	calendar: 'Calendar',
	kind: 'Type',
	repeat: 'Repeat',
	reminder: 'Reminder'
};

export const fieldHints: Record<QuickEntryField, string> = {
	date: 'tomorrow, fri, Dec 12, in 3 days',
	time: '3pm, 15:00, 3-4pm, noon',
	duration: 'for 45 min, for 1.5h',
	calendar: '#name or #"Two words"',
	kind: '!task or !event',
	repeat: 'every weekday, every 2 weeks, daily',
	reminder: 'remind 1 hour before'
};

export const legendEntries: readonly {
	symbol: string;
	example: string;
	field: QuickEntryField;
}[] = [
	{ symbol: '#', example: '#Work', field: 'calendar' },
	{ symbol: '!', example: '!event', field: 'kind' },
	{ symbol: 'date words', example: 'tomorrow · fri · Dec 12', field: 'date' },
	{ symbol: 'clock time', example: '3pm · 15:00 · 3-4pm', field: 'time' },
	{ symbol: 'for', example: 'for 45 min', field: 'duration' },
	{ symbol: 'every', example: 'every mon, wed', field: 'repeat' },
	{ symbol: 'remind', example: 'remind 10 min before', field: 'reminder' }
];

/** "Today", "Tomorrow", or a short weekday-month-day label (with the year when it differs). */
export function formatQuickDate(
	date: Temporal.PlainDate,
	today: Temporal.PlainDate
): string {
	const delta = date.since(today, { largestUnit: 'day' }).days;
	if (delta === 0) return 'Today';
	if (delta === 1) return 'Tomorrow';
	return new Intl.DateTimeFormat('en-US', {
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		...(date.year !== today.year ? { year: 'numeric' } : {}),
		timeZone: 'UTC'
	}).format(new Date(`${date.toString()}T12:00:00Z`));
}

export function formatDuration(minutes: number): string {
	if (minutes % 1440 === 0) {
		const days = minutes / 1440;
		return `${days} ${days === 1 ? 'day' : 'days'}`;
	}
	if (minutes % 60 === 0) {
		const hours = minutes / 60;
		return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
	}
	if (minutes > 60)
		return `${(minutes / 60).toFixed(1).replace(/\.0$/, '')} hours`;
	return `${minutes} min`;
}

export interface Chip {
	field: QuickEntryField;
	label: string;
	color: string | null;
	overridden: boolean;
}

export interface Segment {
	text: string;
	field: QuickEntryField | null;
	overridden: boolean;
	color: string | null;
}

/** Splits the raw text into plain runs and recognised clauses for the highlight mirror. */
export function mirrorSegments(
	text: string,
	clauses: readonly QuickEntryClause[],
	overridden: readonly QuickEntryField[],
	calendarColor: (calendarId: string) => string | null
): Segment[] {
	const parts: Segment[] = [];
	let cursor = 0;
	for (const clause of clauses) {
		if (clause.start > cursor)
			parts.push({
				text: text.slice(cursor, clause.start),
				field: null,
				overridden: false,
				color: null
			});
		parts.push({
			text: text.slice(clause.start, clause.end),
			field: clause.field,
			overridden: overridden.includes(clause.field),
			color:
				clause.field === 'calendar' ? calendarColor(clause.calendarId) : null
		});
		cursor = clause.end;
	}
	if (cursor < text.length)
		parts.push({
			text: text.slice(cursor),
			field: null,
			overridden: false,
			color: null
		});
	return parts;
}

export interface CaretWord {
	symbol: '#' | '!';
	fragment: string;
	start: number;
	end: number;
}

/** The `#` or `!` word the caret sits in, if any. */
export function caretWordAt(text: string, caret: number): CaretWord | null {
	const before = text.slice(0, caret);
	const match = /(?:^|\s)([#!])("?)([^\s"#!]*)$/.exec(before);
	if (!match) return null;
	const start = caret - match[1].length - match[2].length - match[3].length;
	return {
		symbol: match[1] as '#' | '!',
		fragment: match[3].toLowerCase(),
		start,
		end: caret
	};
}

export interface Suggestion {
	id: string;
	label: string;
	insert: string;
	color: string | null;
}

/** Completions for the caret word: entry kinds after `!`, writable calendars after `#`. */
export function suggestionsFor(
	text: string,
	word: CaretWord,
	calendars: readonly { id: string; name: string; color: string }[],
	idPrefix: string
): Suggestion[] {
	const typed = text.slice(word.start, word.end).toLowerCase();
	const list: Suggestion[] =
		word.symbol === '!'
			? (['task', 'event'] as const)
					.filter((kind) => kind.startsWith(word.fragment))
					.map((kind) => ({
						id: `${idPrefix}-kind-${kind}`,
						label: kind,
						insert: `!${kind}`,
						color: null
					}))
			: calendars
					.filter((calendar) =>
						calendar.name.toLowerCase().includes(word.fragment)
					)
					.slice(0, 8)
					.map((calendar) => ({
						id: `${idPrefix}-calendar-${calendar.id}`,
						label: calendar.name,
						insert: /\s/.test(calendar.name)
							? `#"${calendar.name}"`
							: `#${calendar.name}`,
						color: calendar.color
					}));
	// A fully typed symbol needs no suggestion, so Enter can submit.
	return list.filter((suggestion) => suggestion.insert.toLowerCase() !== typed);
}
