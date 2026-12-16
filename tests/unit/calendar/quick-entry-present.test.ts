import { describe, expect, it } from 'vitest';
import { Temporal } from 'temporal-polyfill';
import { parseQuickEntry } from '#lib/calendar/quick-entry/index.js';
import {
	caretWordAt,
	formatDuration,
	formatQuickDate,
	mirrorSegments,
	suggestionsFor
} from '#lib/calendar/quick-entry/present.js';

const now = Temporal.ZonedDateTime.from('2026-12-09T10:00:00[America/Denver]');
const today = now.toPlainDate();
const calendars = [
	{ id: 'cal:personal', name: 'Personal', color: '#111111' },
	{ id: 'cal:work', name: 'Work tasks', color: '#222222' }
];

describe('quick entry presentation', () => {
	it('labels dates relative to today and durations in natural units', () => {
		expect(formatQuickDate(today, today)).toBe('Today');
		expect(formatQuickDate(today.add({ days: 1 }), today)).toBe('Tomorrow');
		expect(formatQuickDate(today.add({ days: 2 }), today)).toBe('Fri, Dec 11');
		expect(formatQuickDate(today.add({ months: 1 }), today)).toBe(
			'Sat, Jan 9, 2027'
		);
		expect(formatDuration(45)).toBe('45 min');
		expect(formatDuration(90)).toBe('1.5 hours');
		expect(formatDuration(120)).toBe('2 hours');
		expect(formatDuration(2880)).toBe('2 days');
	});

	it('splits text into plain and highlighted segments with calendar colours', () => {
		const text = 'Lunch #Personal tomorrow';
		const draft = parseQuickEntry(text, { now, calendars });
		const segments = mirrorSegments(
			text,
			draft.clauses,
			['date'],
			(id) => calendars.find((calendar) => calendar.id === id)?.color ?? null
		);
		expect(segments.map((segment) => segment.text).join('')).toBe(text);
		expect(segments.filter((segment) => segment.field)).toEqual([
			{
				text: '#Personal',
				field: 'calendar',
				overridden: false,
				color: '#111111'
			},
			{ text: 'tomorrow', field: 'date', overridden: true, color: null }
		]);
	});

	it('finds the caret word and offers completions that are not already typed', () => {
		expect(caretWordAt('Call mum #wo', 12)).toEqual({
			symbol: '#',
			fragment: 'wo',
			start: 9,
			end: 12
		});
		expect(caretWordAt('Call mum #work ', 15)).toBeNull();
		const word = caretWordAt('Call mum #wo', 12)!;
		expect(suggestionsFor('Call mum #wo', word, calendars, 'qe')).toEqual([
			{
				id: 'qe-calendar-cal:work',
				label: 'Work tasks',
				insert: '#"Work tasks"',
				color: '#222222'
			}
		]);
		const kind = caretWordAt('Pay rent !task', 14)!;
		expect(suggestionsFor('Pay rent !task', kind, calendars, 'qe')).toEqual([]);
		expect(
			suggestionsFor(
				'Pay rent !t',
				caretWordAt('Pay rent !t', 11)!,
				calendars,
				'qe'
			)
		).toEqual([
			{ id: 'qe-kind-task', label: 'task', insert: '!task', color: null }
		]);
	});
});
