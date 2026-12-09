import { describe, expect, it } from 'vitest';
import { Temporal } from 'temporal-polyfill';
import {
	parseQuickEntry,
	removeClauseText,
	resolveQuickEntry,
	toItemCreate,
	type QuickEntryContext,
	type QuickEntryDefaults,
	type QuickEntryOverrides
} from '#lib/calendar/quick-entry/index.js';
import type { Calendar } from '#lib/calendar/types.js';

// Wednesday, 9 December 2026 at 10:00 in Denver.
const now = Temporal.ZonedDateTime.from('2026-12-09T10:00:00[America/Denver]');
const context: QuickEntryContext = {
	now,
	calendars: [
		{ id: 'cal:personal', name: 'Personal' },
		{ id: 'cal:work', name: 'Work tasks' },
		{ id: 'cal:budget', name: 'Budget 2026' }
	]
};

const parse = (text: string, overrides: Partial<QuickEntryContext> = {}) =>
	parseQuickEntry(text, { ...context, ...overrides });
const date = (value: string) => Temporal.PlainDate.from(value);
const time = (value: string) => Temporal.PlainTime.from(value);
const spans = (text: string) =>
	parse(text).clauses.map((clause) => [
		clause.field,
		text.slice(clause.start, clause.end)
	]);

describe('parseQuickEntry', () => {
	it('parses a full event line with calendar, repeat, and reminder', () => {
		const draft = parse(
			'Dentist tomorrow 3pm for 45 min #Personal every year !event remind 1 hour before'
		);
		expect(draft.title).toBe('Dentist');
		expect(draft.kind).toBe('event');
		expect(draft.calendarId).toBe('cal:personal');
		expect(draft.date).toEqual(date('2026-12-10'));
		expect(draft.startTime).toEqual(time('15:00'));
		expect(draft.endTime).toBeNull();
		expect(draft.durationMinutes).toBe(45);
		expect(draft.recurrenceRule).toEqual({ frequency: 'yearly' });
		expect(draft.reminder).toEqual({ kind: 'before', minutes: 60 });
		expect(
			spans(
				'Dentist tomorrow 3pm for 45 min #Personal every year !event remind 1 hour before'
			)
		).toEqual([
			['date', 'tomorrow'],
			['time', '3pm'],
			['duration', 'for 45 min'],
			['calendar', '#Personal'],
			['repeat', 'every year'],
			['kind', '!event'],
			['reminder', 'remind 1 hour before']
		]);
	});

	it('parses a weekday repeat with a time', () => {
		const draft = parse('Standup every weekday 9am');
		expect(draft.title).toBe('Standup');
		expect(draft.recurrenceRule).toEqual({
			frequency: 'weekly',
			byDay: ['MO', 'TU', 'WE', 'TH', 'FR']
		});
		expect(draft.startTime).toEqual(time('09:00'));
		// 09:00 has passed at 10:00, so the first occurrence is tomorrow.
		expect(draft.date).toEqual(date('2026-12-10'));
	});

	it.each([
		['Pay rent on the 1st', '2027-01-01'],
		['Pay rent Dec 1', '2027-12-01'],
		['Pay rent dec 12', '2026-12-12'],
		['Pay rent 12 Dec', '2026-12-12'],
		['Pay rent 2026-12-25', '2026-12-25'],
		['Taxes 4/15', '2027-04-15'],
		['Taxes 12/31', '2026-12-31'],
		['Trip in 3 days', '2026-12-12'],
		['Trip in 2 weeks', '2026-12-23'],
		['Trip next week', '2026-12-16'],
		['Review fri', '2026-12-11'],
		['Review on Friday', '2026-12-11'],
		['Review wed', '2026-12-16'],
		['Review this wed', '2026-12-09'],
		['Review next wed', '2026-12-23'],
		['Review today', '2026-12-09'],
		['Review tmr', '2026-12-10']
	])('dates %s as %s', (text, expected) => {
		const draft = parse(text);
		expect(draft.date).toEqual(date(expected));
		expect(draft.startTime).toBeNull();
		expect(draft.title).toMatch(/^(Pay rent|Taxes|Trip|Review)$/);
	});

	it('parses time ranges and inherits the period', () => {
		expect(parse('Workshop fri 13:00-16:30')).toMatchObject({
			title: 'Workshop',
			date: date('2026-12-11'),
			startTime: time('13:00'),
			endTime: time('16:30')
		});
		expect(parse('Call 3-4pm')).toMatchObject({
			startTime: time('15:00'),
			endTime: time('16:00')
		});
		expect(parse('Call 3pm to 4:30pm')).toMatchObject({
			startTime: time('15:00'),
			endTime: time('16:30')
		});
		expect(parse('Lunch at noon')).toMatchObject({
			title: 'Lunch',
			startTime: time('12:00')
		});
		expect(parse('Focus 9am for 1.5h')).toMatchObject({
			startTime: time('09:00'),
			durationMinutes: 90
		});
	});

	it('rolls a past time forward to tomorrow and keeps today for a future time', () => {
		expect(parse('Call bank 3pm').date).toEqual(date('2026-12-09'));
		const afternoon = now.with({ hour: 16 });
		expect(parse('Call bank 3pm', { now: afternoon }).date).toEqual(
			date('2026-12-10')
		);
		expect(parse('Call bank wed 3pm', { now: afternoon }).date).toEqual(
			date('2026-12-16')
		);
		expect(parse('Call bank wed 3pm').date).toEqual(date('2026-12-09'));
	});

	it('leaves bare numbers and unmatched tags in the title', () => {
		const chairs = parse('Order 3 chairs');
		expect(chairs.title).toBe('Order 3 chairs');
		expect(chairs.clauses).toEqual([]);
		expect(chairs.date).toBeNull();
		const budget = parse('Review #budget2027 tomorrow');
		expect(budget.title).toBe('Review #budget2027');
		expect(budget.calendarId).toBeNull();
		expect(budget.date).toEqual(date('2026-12-10'));
		expect(parse('Buy milk')).toMatchObject({
			title: 'Buy milk',
			kind: null,
			calendarId: null,
			date: null,
			clauses: []
		});
	});

	it('matches calendars by prefix and quoted names', () => {
		expect(parse('Plan trip #"Work tasks"')).toMatchObject({
			title: 'Plan trip',
			calendarId: 'cal:work'
		});
		expect(parse('Plan trip #work')).toMatchObject({
			calendarId: 'cal:work'
		});
		expect(parse('Plan trip #bud')).toMatchObject({
			calendarId: 'cal:budget'
		});
	});

	it('parses repeat variants', () => {
		expect(parse('Gym tomorrow 7am every mon, wed')).toMatchObject({
			title: 'Gym',
			recurrenceRule: { frequency: 'weekly', byDay: ['MO', 'WE'] }
		});
		expect(parse('Water plants every 3 days').recurrenceRule).toEqual({
			frequency: 'daily',
			interval: 3
		});
		expect(parse('Pay rent monthly').recurrenceRule).toEqual({
			frequency: 'monthly'
		});
		expect(parse('Sync every other week').recurrenceRule).toEqual({
			frequency: 'weekly',
			interval: 2
		});
		expect(parse('Team lunch fri noon !event')).toMatchObject({
			kind: 'event',
			title: 'Team lunch',
			startTime: time('12:00')
		});
		expect(spans('Gym every mon and fri')).toEqual([
			['repeat', 'every mon and fri']
		]);
	});

	it('parses reminders before and at a time', () => {
		expect(parse('Flight fri 2pm remind at 8am')).toMatchObject({
			title: 'Flight',
			startTime: time('14:00'),
			reminder: { kind: 'at', time: time('08:00') }
		});
		expect(parse('Submit report fri remind 1 day before')).toMatchObject({
			title: 'Submit report',
			date: date('2026-12-11'),
			reminder: { kind: 'before', minutes: 1440 }
		});
		expect(parse('Pick up remind me 10 min before').reminder).toEqual({
			kind: 'before',
			minutes: 10
		});
	});

	it('uses the right-most clause when a field appears twice', () => {
		const draft = parse('Move tomorrow to friday');
		expect(draft.date).toEqual(date('2026-12-11'));
		expect(draft.title).toBe('Move tomorrow to');
		expect(spans('Move tomorrow to friday')).toEqual([['date', 'friday']]);
	});

	it('resolves dates across a daylight-saving transition', () => {
		const beforeChange = Temporal.ZonedDateTime.from(
			'2027-03-13T10:00:00[America/Denver]'
		);
		expect(parse('Brunch tomorrow 10am', { now: beforeChange })).toMatchObject({
			date: date('2027-03-14'),
			startTime: time('10:00')
		});
	});

	it('removes clause text and collapses whitespace', () => {
		const text = 'Gym tomorrow 7am every mon, wed';
		const repeat = parse(text).clauses.find(
			(clause) => clause.field === 'repeat'
		)!;
		expect(removeClauseText(text, repeat)).toBe('Gym tomorrow 7am');
		const dateClause = parse(text).clauses.find(
			(clause) => clause.field === 'date'
		)!;
		expect(removeClauseText(text, dateClause)).toBe('Gym 7am every mon, wed');
	});
});

describe('resolveQuickEntry and toItemCreate', () => {
	const personal: Calendar = {
		id: 'cal:personal',
		sourceId: 'src',
		name: 'Personal',
		color: '#345678',
		readOnly: false,
		supports: { events: true, tasks: true },
		capabilities: {
			location: 'read-write',
			description: 'read-write',
			timeZone: 'read-write',
			recurrence: 'read-write',
			reminders: 'read-write',
			availability: 'read-write',
			visibility: 'read-write',
			participants: 'read-write',
			participantNotifications: 'controllable'
		},
		visible: true
	};
	const defaults: QuickEntryDefaults = {
		kind: 'task',
		calendarId: 'cal:personal',
		date: null,
		timeZone: 'America/Denver',
		snapMinutes: 15,
		defaultReminders: (kind, calendar, dated) =>
			dated && calendar
				? [{ method: 'popup', minutes: kind === 'event' ? 10 : 30 }]
				: [],
		calendars: [personal]
	};
	const build = (
		text: string,
		overrides: QuickEntryOverrides = {},
		extra: Partial<QuickEntryDefaults> = {}
	) =>
		toItemCreate(
			resolveQuickEntry(parse(text), overrides, { ...defaults, ...extra }),
			{ ...defaults, ...extra }
		);

	it('creates an undated task from a plain title', () => {
		expect(build('Buy milk')).toEqual({
			calendarId: 'cal:personal',
			title: 'Buy milk',
			kind: 'task',
			allDay: false,
			start: null,
			end: null
		});
	});

	it('creates a date-only task with default reminders', () => {
		expect(build('Pay rent fri')).toMatchObject({
			kind: 'task',
			allDay: true,
			start: '2026-12-11',
			end: '2026-12-12',
			reminders: [{ method: 'popup', minutes: 30 }]
		});
	});

	it('creates a timed task with the default duration and time zone', () => {
		expect(build('Dentist tomorrow 3pm #Personal')).toMatchObject({
			kind: 'task',
			allDay: false,
			start: '2026-12-10T15:00:00-07:00[America/Denver]',
			end: '2026-12-10T15:30:00-07:00[America/Denver]',
			timeZone: 'America/Denver'
		});
	});

	it('creates an event with range, repeat, and an at-time reminder', () => {
		const request = build(
			'Flight fri 2pm to 4pm every year remind at 8am !event'
		);
		expect(request).toMatchObject({
			kind: 'event',
			start: '2026-12-11T14:00:00-07:00[America/Denver]',
			end: '2026-12-11T16:00:00-07:00[America/Denver]',
			recurrenceRule: { frequency: 'yearly' },
			reminders: [{ method: 'popup', minutes: 360 }]
		});
	});

	it('gives an event without a date the default date as all-day', () => {
		expect(
			build('Lunch', {}, { kind: 'event', date: date('2026-12-20') })
		).toMatchObject({
			kind: 'event',
			allDay: true,
			start: '2026-12-20',
			end: '2026-12-21',
			reminders: [{ method: 'popup', minutes: 10 }]
		});
	});

	it('lets button overrides win over typed clauses', () => {
		const resolved = resolveQuickEntry(
			parse('Dentist tomorrow'),
			{ date: date('2026-12-18'), time: { start: time('15:00'), end: null } },
			defaults
		);
		expect(resolved.overridden).toEqual(['date']);
		expect(resolved.date).toEqual(date('2026-12-18'));
		expect(toItemCreate(resolved, defaults)).toMatchObject({
			start: '2026-12-18T15:00:00-07:00[America/Denver]'
		});
		const cleared = resolveQuickEntry(
			parse('Dentist tomorrow'),
			{ date: null },
			defaults
		);
		expect(cleared.overridden).toEqual([]);
		expect(cleared.date).toEqual(date('2026-12-10'));
	});

	it('lets the Reminder button decline the default reminder', () => {
		const declined = resolveQuickEntry(
			parse('Pay rent fri'),
			{ reminder: 'none' },
			defaults
		);
		expect(declined.noReminder).toBe(true);
		expect(toItemCreate(declined, defaults)).not.toHaveProperty('reminders');
		expect(
			build('Pay rent fri', { reminder: { kind: 'before', minutes: 5 } })
		).toMatchObject({
			reminders: [{ method: 'popup', minutes: 5 }]
		});
	});

	it('rejects empty titles and unusable calendars', () => {
		expect(() => build('tomorrow 3pm')).toThrow(/title/);
		expect(() => build('Buy milk', {}, { calendarId: null })).toThrow(
			/calendar/
		);
		expect(() =>
			build(
				'Buy milk',
				{},
				{
					calendars: [{ ...personal, supports: { events: true, tasks: false } }]
				}
			)
		).toThrow(/does not accept tasks/);
	});
});
