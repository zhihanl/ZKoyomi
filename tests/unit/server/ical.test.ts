import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Temporal } from 'temporal-polyfill';
import type { Calendar, RecurrenceRule } from '#lib/calendar/types.js';
import {
	deleteCalendarOccurrence,
	patchCalendarObject,
	createCalendarObject,
	deleteCalendarSeries,
	detachCalendarOccurrence
} from '#lib/server/ical/write.js';
import {
	parseCalendarObject,
	parseSearchObject,
	parseTaskObject
} from '#lib/server/ical/parse.js';
import type { ServerSource } from '#lib/server/sources.js';

const fixture = resolve(
	process.cwd(),
	'tests/fixtures/server/calendar-items.ics'
);
const calendar: Calendar = {
	id: 'cal-test',
	sourceId: 'source-test',
	name: 'Test',
	color: '#123456',
	readOnly: false,
	supports: { events: true, tasks: true },
	visible: true
};
const source: ServerSource = {
	id: 'source-test',
	provider: 'caldav',
	name: 'Test',
	url: 'https://calendar.example.test/'
};

describe('CalDAV iCalendar mapping', () => {
	it.each(['event', 'task'] as const)(
		'writes and expands structured %s recurrence patterns',
		(kind) => {
			const cases: { rule: RecurrenceRule; dates: string[] }[] = [
				{
					rule: { frequency: 'daily', count: 3 },
					dates: ['2026-12-07', '2026-12-08', '2026-12-09']
				},
				{
					rule: {
						frequency: 'weekly',
						interval: 2,
						byDay: ['MO', 'WE', 'FR'],
						count: 4
					},
					dates: ['2026-12-07', '2026-12-09', '2026-12-11', '2026-12-21']
				},
				{
					rule: { frequency: 'monthly', byDay: ['MO'], bySetPos: 1, count: 3 },
					dates: ['2026-12-07', '2027-01-04', '2027-02-01']
				},
				{
					rule: { frequency: 'yearly', count: 2 },
					dates: ['2026-12-07', '2027-12-07']
				},
				{
					rule: { frequency: 'daily', until: '2026-12-09' },
					dates: ['2026-12-07', '2026-12-08', '2026-12-09']
				}
			];
			for (const { rule, dates } of cases) {
				const data = createCalendarObject(
					{
						kind,
						title: 'Custom repeat',
						start: Temporal.PlainDate.from('2026-12-07'),
						end: Temporal.PlainDate.from('2026-12-08'),
						recurrenceRule: rule
					},
					'custom'
				);
				expect(
					parseCalendarObject(
						data,
						calendar,
						source,
						'custom.ics',
						null,
						'2026-12-01T00:00:00Z',
						'2028-01-01T00:00:00Z'
					).map((item) => item.start?.toString())
				).toEqual(dates);
			}
		}
	);
	it('uses an inclusive local end date for timed repeats across DST on create and replacement', () => {
		const start = Temporal.ZonedDateTime.from(
			'2026-03-07T09:00:00-05:00[America/New_York]'
		);
		const data = createCalendarObject(
			{
				kind: 'event',
				title: 'DST repeat',
				start,
				end: start.add({ hours: 1 }),
				recurrenceRule: { frequency: 'daily', until: '2026-03-09' }
			},
			'dst-end'
		);
		expect(data).toContain('UNTIL=20260310T035959Z');
		const saved = patchCalendarObject(data, 'dst-end', {
			scope: 'series',
			recurrenceRule: { frequency: 'daily', until: '2026-03-10' }
		});
		expect(saved).toContain('UNTIL=20260311T035959Z');
		expect(
			parseCalendarObject(
				saved,
				calendar,
				source,
				'dst.ics',
				null,
				'2026-03-06T00:00:00Z',
				'2026-03-12T00:00:00Z'
			).map((item) => item.start?.toString())
		).toEqual([
			'2026-03-07T09:00:00-05:00[America/New_York]',
			'2026-03-08T09:00:00-04:00[America/New_York]',
			'2026-03-09T09:00:00-04:00[America/New_York]',
			'2026-03-10T09:00:00-04:00[America/New_York]'
		]);
	});
	it.each(['VEVENT', 'VTODO'])(
		'converts a later all-day %s occurrence and its whole series to local timed entries',
		(kind) => {
			const data = [
				'BEGIN:VCALENDAR',
				'VERSION:2.0',
				`BEGIN:${kind}`,
				'UID:all-day',
				'DTSTART;VALUE=DATE:20260307',
				kind === 'VEVENT'
					? 'DTEND;VALUE=DATE:20260308'
					: 'DUE;VALUE=DATE:20260307',
				'RRULE:FREQ=DAILY;UNTIL=20260310',
				'EXDATE;VALUE=DATE:20260308',
				'RDATE;VALUE=DATE:20260312',
				`END:${kind}`,
				'END:VCALENDAR',
				''
			].join('\r\n');
			const saved = patchCalendarObject(
				data,
				'all-day',
				{
					scope: 'series',
					start: '2026-03-09T09:00:00-04:00[America/New_York]',
					end: '2026-03-09T09:30:00-04:00[America/New_York]'
				},
				'2026-03-09'
			);
			const entries = parseCalendarObject(
				saved,
				calendar,
				source,
				'all-day.ics',
				null,
				'2026-03-06T00:00:00Z',
				'2026-03-14T00:00:00Z'
			);
			expect(entries.map((item) => item.start?.toString())).toEqual([
				'2026-03-07T09:00:00-05:00[America/New_York]',
				'2026-03-09T09:00:00-04:00[America/New_York]',
				'2026-03-10T09:00:00-04:00[America/New_York]',
				'2026-03-12T09:00:00-04:00[America/New_York]'
			]);
			expect(entries.every((item) => !item.allDay && item.recurrence)).toBe(
				true
			);
			expect(entries.map((item) => item.end?.toString())).toEqual([
				'2026-03-07T09:30:00-05:00[America/New_York]',
				'2026-03-09T09:30:00-04:00[America/New_York]',
				'2026-03-10T09:30:00-04:00[America/New_York]',
				'2026-03-12T09:30:00-04:00[America/New_York]'
			]);
			expect(saved).toContain('EXDATE;TZID=America/New_York:20260308T090000');
			expect(saved).toContain('UNTIL=20260310T130000Z');
		}
	);

	it('converts moved exceptions and linked completion history without re-anchoring a series', () => {
		const data = [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'BEGIN:VEVENT',
			'UID:moved',
			'DTSTART;VALUE=DATE:20261207',
			'DTEND;VALUE=DATE:20261208',
			'RRULE:FREQ=DAILY;COUNT=3',
			'EXDATE;VALUE=DATE:20261208',
			'END:VEVENT',
			'BEGIN:VEVENT',
			'UID:moved',
			'RECURRENCE-ID;VALUE=DATE:20261209',
			'DTSTART;VALUE=DATE:20261211',
			'DTEND;VALUE=DATE:20261212',
			'END:VEVENT',
			'END:VCALENDAR',
			''
		].join('\r\n');
		const saved = patchCalendarObject(
			data,
			'moved',
			{
				scope: 'series',
				start: '2026-12-12T09:00:00-05:00[America/New_York]',
				end: '2026-12-12T09:30:00-05:00[America/New_York]'
			},
			'2026-12-09'
		);
		expect(saved).toContain('DTSTART;TZID=America/New_York:20261208T090000');
		expect(saved).toContain(
			'RECURRENCE-ID;TZID=America/New_York:20261210T090000'
		);
		expect(saved).toContain('DTSTART;TZID=America/New_York:20261212T090000');
		const restored = patchCalendarObject(
			saved,
			'moved',
			{
				scope: 'series',
				start: '2026-12-11',
				end: '2026-12-12'
			},
			'2026-12-10T09:00:00'
		);
		expect(restored).toContain('DTSTART;VALUE=DATE:20261207');
		expect(restored).toContain('DTEND;VALUE=DATE:20261208');
		expect(restored).toContain('RECURRENCE-ID;VALUE=DATE:20261209');
		expect(restored).toContain('EXDATE;VALUE=DATE:20261208');
		const task = data
			.replaceAll('VEVENT', 'VTODO')
			.replaceAll('DTEND;', 'DUE;')
			.replace(
				'END:VTODO\r\nEND:VCALENDAR',
				'STATUS:COMPLETED\r\nCOMPLETED:20261206T120000Z\r\nEND:VTODO\r\nEND:VCALENDAR'
			);
		const completed = patchCalendarObject(
			task,
			'moved',
			{
				scope: 'series',
				start: '2026-12-12T09:00:00-05:00[America/New_York]',
				end: '2026-12-12T09:30:00-05:00[America/New_York]'
			},
			'2026-12-09'
		);
		expect(completed).toContain('COMPLETED:20261206T120000Z');
		expect(completed).toContain(
			'RECURRENCE-ID;TZID=America/New_York:20261210T090000'
		);
		const durationTask = [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'BEGIN:VTODO',
			'UID:duration',
			'DTSTART;TZID=America/New_York:20261207T090000',
			'DURATION:PT30M',
			'RRULE:FREQ=DAILY;COUNT=3',
			'END:VTODO',
			'END:VCALENDAR',
			''
		].join('\r\n');
		const dateTask = patchCalendarObject(
			durationTask,
			'duration',
			{
				scope: 'series',
				start: '2026-12-09',
				end: '2026-12-10'
			},
			'2026-12-09T09:00:00'
		);
		expect(dateTask).toContain('DTSTART;VALUE=DATE:20261207');
		expect(dateTask).toContain('DURATION:P1D');
	});
	it.each(['VEVENT', 'VTODO'])(
		'detaches a moved %s override while preserving its schedule and history',
		(kind) => {
			const endName = kind === 'VEVENT' ? 'DTEND' : 'DUE';
			const data = [
				'BEGIN:VCALENDAR',
				'VERSION:2.0',
				`BEGIN:${kind}`,
				'UID:series',
				'SUMMARY:Series',
				'DTSTART;VALUE=DATE:20261207',
				`${endName};VALUE=DATE:20261208`,
				'RRULE:FREQ=DAILY;COUNT=4',
				`END:${kind}`,
				`BEGIN:${kind}`,
				'UID:series',
				'RECURRENCE-ID;VALUE=DATE:20261207',
				'DTSTART;VALUE=DATE:20261207',
				`${endName};VALUE=DATE:20261208`,
				'SUMMARY:Earlier history',
				`END:${kind}`,
				`BEGIN:${kind}`,
				'UID:series',
				'RECURRENCE-ID;VALUE=DATE:20261208',
				'DTSTART;VALUE=DATE:20261210',
				`${endName};VALUE=DATE:20261211`,
				'SUMMARY:Moved',
				'DESCRIPTION:Keep details',
				'X-CUSTOM:keep',
				...(kind === 'VTODO'
					? ['STATUS:COMPLETED', 'COMPLETED:20261206T120000Z']
					: []),
				`END:${kind}`,
				'END:VCALENDAR',
				''
			].join('\r\n');
			const saved = detachCalendarOccurrence(
				data,
				'series',
				{ scope: 'occurrence', title: 'Independent' },
				'2026-12-08',
				'independent'
			);
			const read = (value: string) =>
				parseCalendarObject(
					value,
					calendar,
					source,
					'items.ics',
					null,
					'2026-12-07T00:00:00Z',
					'2026-12-13T00:00:00Z'
				);
			expect(read(saved.series).map((item) => item.start?.toString())).toEqual([
				'2026-12-07',
				'2026-12-09',
				'2026-12-10'
			]);
			const [independent] = read(saved.standalone);
			expect(read(saved.standalone)).toHaveLength(1);
			expect(independent.recurrence).toBeNull();
			expect(independent.recurrenceRule).toBeNull();
			expect(independent.start?.toString()).toBe('2026-12-10');
			expect(independent.description).toBe('Keep details');
			expect(saved.standalone).toContain('X-CUSTOM:keep');
			if (kind === 'VTODO')
				expect(independent.task?.completedAt?.toString()).toBe(
					'2026-12-06T12:00:00Z'
				);
			const changedSeries = patchCalendarObject(saved.series, 'series', {
				scope: 'series',
				title: 'Changed series'
			});
			expect(
				read(changedSeries).every((item) => item.title === 'Changed series')
			).toBe(true);
			const changedCopy = patchCalendarObject(saved.standalone, 'independent', {
				scope: 'series',
				title: 'Changed copy'
			});
			expect(read(changedCopy)[0].title).toBe('Changed copy');
			expect(read(saved.standalone)[0].title).toBe('Independent');
		}
	);

	it('retains a period occurrence duration when detaching and allows a detached task to become undated', () => {
		const data = [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'BEGIN:VEVENT',
			'UID:period',
			'DTSTART:20261207T090000Z',
			'DTEND:20261207T100000Z',
			'RDATE;VALUE=PERIOD:20261210T090000Z/20261210T110000Z',
			'END:VEVENT',
			'END:VCALENDAR',
			''
		].join('\r\n');
		const saved = detachCalendarOccurrence(
			data,
			'period',
			{ scope: 'occurrence', title: 'Independent' },
			'2026-12-10T09:00:00Z',
			'copy'
		);
		const [item] = parseCalendarObject(
			saved.standalone,
			calendar,
			source,
			'copy.ics',
			null,
			'2026-12-10T00:00:00Z',
			'2026-12-11T00:00:00Z'
		);
		expect(item.end?.toString()).toBe('2026-12-10T11:00:00+00:00[UTC]');
		const task = data.replaceAll('VEVENT', 'VTODO').replace('DTEND:', 'DUE:');
		const undated = detachCalendarOccurrence(
			task,
			'period',
			{ scope: 'occurrence', start: null, end: null },
			'2026-12-10T09:00:00Z',
			'task-copy'
		);
		const [entry] = parseTaskObject(
			undated.standalone,
			calendar,
			source,
			'copy.ics',
			null,
			{ from: '2026-12-07T00:00:00Z', to: '2026-12-13T00:00:00Z' }
		);
		expect(entry.start).toBeNull();
		expect(entry.task?.timing).toBe('undated');
	});
	it('moves UNTIL and period dates with the series rather than losing its bounded occurrences', () => {
		const data = [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'BEGIN:VEVENT',
			'UID:bounded',
			'DTSTART:20261207T090000Z',
			'DTEND:20261207T100000Z',
			'RRULE:FREQ=DAILY;UNTIL=20261209T090000Z',
			'RDATE;VALUE=PERIOD:20261210T090000Z/20261210T110000Z',
			'END:VEVENT',
			'END:VCALENDAR',
			''
		].join('\r\n');
		const saved = patchCalendarObject(
			data,
			'bounded',
			{
				scope: 'series',
				start: '2026-12-10T09:00:00+00:00[UTC]',
				end: '2026-12-10T10:00:00+00:00[UTC]'
			},
			'2026-12-09T09:00:00Z'
		);
		expect(saved).toContain('UNTIL=20261210T090000Z');
		expect(saved).toContain(
			'RDATE;VALUE=PERIOD:20261211T090000Z/20261211T110000Z'
		);
		expect(
			parseCalendarObject(
				saved,
				calendar,
				source,
				'bounded.ics',
				null,
				'2026-12-07T00:00:00Z',
				'2026-12-12T00:00:00Z'
			).map((item) => item.start?.toString())
		).toEqual([
			'2026-12-08T09:00:00+00:00[UTC]',
			'2026-12-09T09:00:00+00:00[UTC]',
			'2026-12-10T09:00:00+00:00[UTC]',
			'2026-12-11T09:00:00+00:00[UTC]'
		]);
	});
	it('retains historical RDATE periods when deleting future occurrences', () => {
		const data = [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'BEGIN:VEVENT',
			'UID:period',
			'DTSTART:20261207T090000Z',
			'DTEND:20261207T100000Z',
			'RDATE;VALUE=PERIOD:20261208T090000Z/20261208T110000Z,20261210T090000Z/20261210T110000Z',
			'END:VEVENT',
			'END:VCALENDAR',
			''
		].join('\r\n');
		const saved = deleteCalendarSeries(
			data,
			'period',
			'future',
			'2026-12-09T09:00:00Z'
		);
		expect(saved).toContain(
			'RDATE;VALUE=PERIOD:20261208T090000Z/20261208T110000Z'
		);
		expect(saved).not.toContain('20261210');
	});
	it('preserves compatible RDATE/EXDATE values during an explicit repeat replacement', () => {
		const data = [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'BEGIN:VEVENT',
			'UID:repeat',
			'DTSTART;VALUE=DATE:20261207',
			'DTEND;VALUE=DATE:20261208',
			'RRULE:FREQ=DAILY;COUNT=8',
			'RDATE;VALUE=DATE:20261214',
			'EXDATE;VALUE=DATE:20261221',
			'END:VEVENT',
			'END:VCALENDAR',
			''
		].join('\r\n');
		const saved = patchCalendarObject(data, 'repeat', {
			scope: 'series',
			recurrenceRule: { frequency: 'weekly' }
		});
		expect(saved).toContain('RDATE;VALUE=DATE:20261214');
		expect(saved).toContain('EXDATE;VALUE=DATE:20261221');
	});
	it.each(['none', 'daily'] as const)(
		'rejects newly authored custom %s recurrence',
		(frequency) => {
			expect(() =>
				createCalendarObject(
					{
						kind: 'event',
						title: 'Custom',
						start: Temporal.PlainDate.from('2026-12-07'),
						end: Temporal.PlainDate.from('2026-12-08'),
						recurrenceRule: { frequency, custom: 'RDATE;VALUE=DATE:20261214' }
					},
					'custom'
				)
			).toThrow('not newly authored');
		}
	);
	it.each(['event', 'task'] as const)(
		'round trips daily date-only %s creation and weekly replacement',
		(kind) => {
			const data = createCalendarObject(
				{
					kind,
					title: 'Repeat',
					start: Temporal.PlainDate.from('2026-12-07'),
					end: Temporal.PlainDate.from('2026-12-08'),
					recurrenceRule: { frequency: 'daily' }
				},
				'repeat'
			);
			const read = (value: string) =>
				parseCalendarObject(
					value,
					calendar,
					source,
					'https://calendar.example.test/repeat.ics',
					'"v1"',
					'2026-12-07T00:00:00Z',
					'2026-12-22T00:00:00Z'
				);
			expect(read(data)).toHaveLength(15);
			const weekly = patchCalendarObject(
				data,
				'repeat',
				{ scope: 'series', recurrenceRule: { frequency: 'weekly' } },
				'2026-12-14'
			);
			expect(read(weekly).map((item) => item.start?.toString())).toEqual([
				'2026-12-07',
				'2026-12-14',
				'2026-12-21'
			]);
			const single = patchCalendarObject(
				weekly,
				'repeat',
				{ scope: 'series', recurrenceRule: null },
				'2026-12-14'
			);
			expect(read(single).map((item) => item.start?.toString())).toEqual([
				'2026-12-14'
			]);
		}
	);

	it('requires consent for incompatible overrides and preserves completed history on future deletion', () => {
		const data = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:s\r\nDTSTART;VALUE=DATE:20261207\r\nDUE;VALUE=DATE:20261207\r\nRRULE:FREQ=DAILY\r\nEND:VTODO\r\nBEGIN:VTODO\r\nUID:s\r\nRECURRENCE-ID;VALUE=DATE:20261208\r\nDTSTART;VALUE=DATE:20261210\r\nDUE;VALUE=DATE:20261210\r\nSTATUS:COMPLETED\r\nCOMPLETED:20261209T120000Z\r\nEND:VTODO\r\nEND:VCALENDAR`;
		expect(() =>
			patchCalendarObject(
				data,
				's',
				{ scope: 'series', recurrenceRule: { frequency: 'weekly' } },
				'2026-12-07'
			)
		).toThrow('Confirm');
		const replaced = patchCalendarObject(
			data,
			's',
			{
				scope: 'series',
				recurrenceRule: { frequency: 'weekly' },
				confirmRecurrenceChange: true
			},
			'2026-12-07'
		);
		expect(replaced).not.toContain('RECURRENCE-ID');
		const stopped = deleteCalendarSeries(data, 's', 'future', '2026-12-07');
		const history = parseTaskObject(
			stopped,
			calendar,
			source,
			'https://calendar.example.test/s.ics',
			'"v2"',
			{ from: '2026-12-07T00:00:00Z', to: '2026-12-12T00:00:00Z' }
		);
		expect(history).toHaveLength(1);
		expect(history[0].task?.completedAt?.toString()).toBe(
			'2026-12-09T12:00:00Z'
		);
		expect(
			deleteCalendarSeries(data, 's', 'series', '2026-12-07')
		).not.toContain('UID:s');
	});

	it('moves a series from a later occurrence without re-anchoring its master', () => {
		const data = createCalendarObject(
			{
				kind: 'event',
				title: 'Repeat',
				start: Temporal.PlainDate.from('2026-12-07'),
				end: Temporal.PlainDate.from('2026-12-08'),
				recurrenceRule: { frequency: 'daily' }
			},
			'repeat'
		);
		const moved = patchCalendarObject(
			data,
			'repeat',
			{ scope: 'series', start: '2026-12-15', end: '2026-12-16' },
			'2026-12-14'
		);
		expect(moved).toContain('DTSTART;VALUE=DATE:20261208');
		expect(moved).toContain('DTEND;VALUE=DATE:20261209');
	});

	it.each([
		['daily', ['2026-12-07', '2026-12-08', '2026-12-09']],
		['weekly', ['2026-12-07', '2026-12-14', '2026-12-21']],
		['monthly', ['2026-12-07', '2027-01-07', '2027-02-07']],
		['yearly', ['2026-12-07', '2027-12-07', '2028-12-07']]
	] as const)('creates exact %s timed occurrences', (frequency, expected) => {
		const data = createCalendarObject(
			{
				kind: 'event',
				title: 'Repeat',
				start: Temporal.ZonedDateTime.from('2026-12-07T09:00:00Z[UTC]'),
				end: Temporal.ZonedDateTime.from('2026-12-07T10:00:00Z[UTC]'),
				recurrenceRule: { frequency }
			},
			'repeat'
		);
		const items = parseCalendarObject(
			data,
			calendar,
			source,
			'https://calendar.example.test/r.ics',
			null,
			'2026-12-07T00:00:00Z',
			`${expected[2]}T23:59:59Z`
		);
		expect(items.map((item) => item.start?.toString().slice(0, 10))).toEqual(
			expected
		);
	});

	it('retains local repeat times across DST and start-duration shape on a later series move', () => {
		const data = createCalendarObject(
			{
				kind: 'event',
				title: 'Repeat',
				start: Temporal.ZonedDateTime.from(
					'2026-03-07T09:00:00-05:00[America/New_York]'
				),
				end: Temporal.ZonedDateTime.from(
					'2026-03-07T10:00:00-05:00[America/New_York]'
				),
				recurrenceRule: { frequency: 'daily' }
			},
			'dst'
		);
		const items = parseCalendarObject(
			data,
			calendar,
			source,
			'https://calendar.example.test/r.ics',
			null,
			'2026-03-07T00:00:00Z',
			'2026-03-10T00:00:00Z'
		);
		expect(
			items.map((item) => (item.start as Temporal.ZonedDateTime).hour)
		).toEqual([9, 9, 9]);
		expect(
			items.map((item) => (item.start as Temporal.ZonedDateTime).offset)
		).toEqual(['-05:00', '-04:00', '-04:00']);
		const task = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:d\r\nDTSTART:20261207T090000Z\r\nDURATION:PT45M\r\nRRULE:FREQ=DAILY\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const moved = patchCalendarObject(
			task,
			'd',
			{
				scope: 'series',
				start: '2026-12-09T10:00:00Z[UTC]',
				end: '2026-12-09T10:45:00Z[UTC]'
			},
			'2026-12-09T09:00:00Z'
		);
		expect(moved).toContain('DTSTART:20261207T100000Z');
		expect(moved).toContain('DURATION:PT45M');
		expect(moved).not.toContain('DUE:');
	});

	it('preserves compatible custom recurrence on unrelated edits and truncates by original identity', () => {
		const data = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:c\r\nDTSTART;VALUE=DATE:20261207\r\nDTEND;VALUE=DATE:20261208\r\nRRULE:FREQ=DAILY;COUNT=5\r\nEXDATE;VALUE=DATE:20261208\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:c\r\nRECURRENCE-ID;VALUE=DATE:20261209\r\nDTSTART;VALUE=DATE:20261212\r\nDTEND;VALUE=DATE:20261213\r\nEND:VEVENT\r\nEND:VCALENDAR`;
		const items = parseCalendarObject(
			data,
			calendar,
			source,
			'https://calendar.example.test/c.ics',
			null,
			'2026-12-07T00:00:00Z',
			'2026-12-15T00:00:00Z'
		);
		const edited = patchCalendarObject(
			data,
			'c',
			{
				scope: 'series',
				title: 'Changed',
				recurrenceRule: items[0].recurrenceRule
			},
			'2026-12-07'
		);
		expect(edited).toContain('RRULE:FREQ=DAILY;COUNT=5');
		expect(edited).toContain('EXDATE;VALUE=DATE:20261208');
		expect(edited).toContain('RECURRENCE-ID;VALUE=DATE:20261209');
		const stopped = deleteCalendarSeries(data, 'c', 'future', '2026-12-10');
		const remaining = parseCalendarObject(
			stopped,
			calendar,
			source,
			'https://calendar.example.test/c.ics',
			null,
			'2026-12-07T00:00:00Z',
			'2026-12-15T00:00:00Z'
		);
		expect(remaining.map((item) => item.start?.toString())).toEqual([
			'2026-12-07',
			'2026-12-12'
		]);
		expect(() =>
			patchCalendarObject(
				`BEGIN:VCALENDAR\r\nBEGIN:VTODO\r\nUID:u\r\nDUE:20261207T090000Z\r\nEND:VTODO\r\nEND:VCALENDAR`,
				'u',
				{ scope: 'series', recurrenceRule: { frequency: 'daily' } }
			)
		).toThrow('start schedule');
	});
	it('retains master repeat context on moved and completed overrides and added dates', () => {
		const data = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:series\r\nDTSTART;VALUE=DATE:20261207\r\nDUE;VALUE=DATE:20261207\r\nRRULE:FREQ=DAILY\r\nEND:VTODO\r\nBEGIN:VTODO\r\nUID:series\r\nRECURRENCE-ID;VALUE=DATE:20261208\r\nDTSTART;VALUE=DATE:20261209\r\nDUE;VALUE=DATE:20261209\r\nSTATUS:COMPLETED\r\nCOMPLETED:20261209T120000Z\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const tasks = parseTaskObject(
			data,
			calendar,
			source,
			'https://calendar.example.test/series.ics',
			'"v1"',
			{ from: '2026-12-07T00:00:00Z', to: '2026-12-10T00:00:00Z' }
		);
		expect(
			tasks.find((item) => item.task?.status === 'COMPLETED')?.recurrenceRule
		).toEqual({ frequency: 'daily', interval: 1 });
		const added = data.replace(
			'RRULE:FREQ=DAILY',
			'RDATE;VALUE=DATE:20261208,20261210'
		);
		const dates = parseTaskObject(
			added,
			calendar,
			source,
			'https://calendar.example.test/series.ics',
			null,
			{ from: '2026-12-07T00:00:00Z', to: '2026-12-12T00:00:00Z' }
		);
		expect(dates[0].recurrenceRule?.custom).toContain('RDATE');
	});
	it('preserves DST and all-day date shapes through iCalendar parsing and writes', () => {
		const dst = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:dst\r\nDTSTART;TZID=America/New_York:20260308T013000\r\nDTEND;TZID=America/New_York:20260308T033000\r\nSUMMARY:DST transition\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M\r\nDESCRIPTION:Reminder\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR`;
		const [event] = parseCalendarObject(
			dst,
			calendar,
			source,
			'https://calendar.example.test/dst.ics',
			'"dst-etag"',
			'2026-03-08T00:00:00Z',
			'2026-03-09T00:00:00Z'
		);
		expect(event.start).toBeInstanceOf(Temporal.ZonedDateTime);
		expect(event.start?.toString()).toContain('America/New_York');
		expect(event.end?.toString()).toContain('America/New_York');
		expect(event.etag).toBe('"dst-etag"');
		expect(event.reminders).toEqual([{ method: 'popup', minutes: 15 }]);

		const allDay = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:date\r\nDTSTART;VALUE=DATE:20260308\r\nDTEND;VALUE=DATE:20260309\r\nSUMMARY:Date only\r\nEND:VEVENT\r\nEND:VCALENDAR`;
		const [date] = parseCalendarObject(
			allDay,
			calendar,
			source,
			'https://calendar.example.test/date.ics',
			'"date-etag"',
			'2026-03-07T00:00:00Z',
			'2026-03-10T00:00:00Z'
		);
		expect(date.allDay).toBe(true);
		expect(date.start?.toString()).toBe('2026-03-08');
		expect(date.end?.toString()).toBe('2026-03-09');
		const updated = patchCalendarObject(allDay, 'date', {
			scope: 'series',
			title: 'Date moved',
			start: '2026-03-10',
			end: '2026-03-11'
		});
		expect(updated).toContain('DTSTART;VALUE=DATE:20260310');
		expect(updated).toContain('DTEND;VALUE=DATE:20260311');
	});

	it('expands recurrence with exception override and maps supported VTODO shapes', async () => {
		const content = await readFile(fixture, 'utf8');
		const items = parseCalendarObject(
			content,
			calendar,
			source,
			'https://calendar.example.test/test.ics',
			'"etag-1"',
			'2026-12-07T00:00:00Z',
			'2026-12-11T00:00:00Z'
		);
		const recurring = items.filter((item) => item.recurrence !== null);
		expect(recurring).toHaveLength(3);
		expect(
			recurring.find((item) => item.recurrence?.isException)?.start?.toString()
		).toContain('11:00');
		expect(
			items.find((item) => item.title === 'Start and due')?.task?.timing
		).toBe('start-due');
		expect(
			items.find((item) => item.title === 'Start and duration')?.task?.timing
		).toBe('start-duration');
		expect(
			items.find((item) => item.title === 'Start only')?.task?.timing
		).toBe('start-only');
		expect(items.find((item) => item.title === 'Due only')?.task?.timing).toBe(
			'due-only'
		);
		const dateTask = items.find((item) => item.title === 'Date task');
		expect(dateTask?.task?.timing).toBe('date');
		expect(dateTask?.start?.toString()).toBe('2026-12-07');
		expect(dateTask?.end?.toString()).toBe('2026-12-10');
		expect(items.some((item) => item.title === 'Undated')).toBe(false);
	});

	it('preserves unmodelled properties when patching an iCalendar object', async () => {
		const content = await readFile(fixture, 'utf8');
		const updated = patchCalendarObject(content, 'weekly-event@example.test', {
			scope: 'occurrence',
			title: 'Updated event'
		});
		expect(updated).toContain('DESCRIPTION:Keep this on writes');
		expect(updated).toContain('SUMMARY:Updated event');
	});

	it('maps and clears descriptive fields without disturbing alarms or attendees', async () => {
		const content = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:details\r\nDTSTART:20261207T090000Z\r\nDTEND:20261207T100000Z\r\nSUMMARY:Details\r\nLOCATION:Old room\r\nDESCRIPTION:Old description\r\nATTENDEE;CN=Guest:mailto:guest@example.test\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M\r\nDESCRIPTION:Reminder\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR`;
		const updated = patchCalendarObject(content, 'details', {
			scope: 'series',
			location: null,
			description: 'Agenda\nDecisions'
		});
		expect(updated).not.toContain('LOCATION:Old room');
		expect(updated).toContain('DESCRIPTION:Agenda\\nDecisions');
		expect(updated).toContain('ATTENDEE;CN=Guest:mailto:guest@example.test');
		expect(updated).toContain('TRIGGER:-PT15M');

		const [item] = parseCalendarObject(
			updated,
			calendar,
			source,
			'https://calendar.example.test/details.ics',
			null,
			'2026-12-07T00:00:00Z',
			'2026-12-08T00:00:00Z'
		);
		expect(item.location).toBeNull();
		expect(item.description).toBe('Agenda\nDecisions');
	});

	it('reads alarms relative to the entry anchor and leaves others opaque', () => {
		const content = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:alarms\r\nDTSTART:20261207T080000Z\r\nDUE:20261207T100000Z\r\nSUMMARY:Alarms\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER;RELATED=END:-PT30M\r\nDESCRIPTION:Due soon\r\nEND:VALARM\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M\r\nDESCRIPTION:From start\r\nEND:VALARM\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER;VALUE=DATE-TIME:20261207T070000Z\r\nDESCRIPTION:Absolute\r\nEND:VALARM\r\nBEGIN:VALARM\r\nACTION:AUDIO\r\nTRIGGER:-PT5M\r\nEND:VALARM\r\nBEGIN:VALARM\r\nACTION:EMAIL\r\nTRIGGER;RELATED=END:-P1D\r\nDESCRIPTION:Mail\r\nSUMMARY:Mail\r\nATTENDEE:mailto:me@example.test\r\nEND:VALARM\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const [item] = parseCalendarObject(
			content,
			calendar,
			source,
			'https://calendar.example.test/alarms.ics',
			null,
			'2026-12-07T00:00:00Z',
			'2026-12-08T00:00:00Z'
		);
		// The due-relative 30-minute alarm fires after the start and is omitted;
		// the due-relative day-before alarm keeps its instant, 22 hours before.
		expect(item.reminders).toEqual([
			{ method: 'popup', minutes: 15 },
			{ method: 'popup', minutes: 60 },
			{ method: 'email', minutes: 1320 }
		]);
	});

	it('anchors due-only task alarms on the due time', () => {
		const content = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:due-only\r\nDUE:20261207T100000Z\r\nSUMMARY:Due only\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const updated = patchCalendarObject(content, 'due-only', {
			scope: 'series',
			reminders: [{ method: 'popup', minutes: 30 }]
		});
		expect(updated).toContain('TRIGGER;RELATED=END:-PT30M');
		const [item] = parseCalendarObject(
			updated,
			calendar,
			source,
			'https://calendar.example.test/due-only.ics',
			null,
			'2026-12-07T00:00:00Z',
			'2026-12-08T00:00:00Z'
		);
		expect(item.reminders).toEqual([{ method: 'popup', minutes: 30 }]);
	});

	it('writes the managed alarm for events and tasks without disturbing other alarms', () => {
		const content = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:write\r\nDTSTART:20261207T080000Z\r\nDUE:20261207T100000Z\r\nSUMMARY:Write\r\nBEGIN:VALARM\r\nACTION:AUDIO\r\nTRIGGER:-PT5M\r\nATTACH;FMTTYPE=audio/basic:ftp://example.test/ping.aud\r\nEND:VALARM\r\nBEGIN:VALARM\r\nACTION:EMAIL\r\nTRIGGER;RELATED=END:-P1D\r\nDESCRIPTION:Mail\r\nSUMMARY:Mail\r\nATTENDEE:mailto:me@example.test\r\nEND:VALARM\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER;RELATED=END:-PT10M\r\nDESCRIPTION:Old\r\nEND:VALARM\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const [legacy] = parseCalendarObject(
			content,
			calendar,
			source,
			'https://calendar.example.test/write.ics',
			null,
			'2026-12-07T00:00:00Z',
			'2026-12-08T00:00:00Z'
		);
		expect(legacy.reminders).toEqual([{ method: 'email', minutes: 1320 }]);
		const updated = patchCalendarObject(content, 'write', {
			scope: 'series',
			reminders: [
				{ method: 'email', minutes: 1440 },
				{ method: 'popup', minutes: 90 }
			]
		});
		expect(updated).toContain('ACTION:AUDIO');
		expect(updated).toContain(
			'ATTACH;FMTTYPE=audio/basic:ftp://example.test/ping.aud'
		);
		// Legacy due-relative alarms are replaced by start-relative ones on save.
		expect(updated).not.toContain('RELATED=END');
		expect(updated).not.toContain('DESCRIPTION:Old');
		expect(updated).toContain('TRIGGER:-P1D');
		expect(updated).toContain('TRIGGER:-PT1H30M');
		expect(updated.match(/BEGIN:VALARM/g)).toHaveLength(3);
		const [item] = parseCalendarObject(
			updated,
			calendar,
			source,
			'https://calendar.example.test/write.ics',
			null,
			'2026-12-07T00:00:00Z',
			'2026-12-08T00:00:00Z'
		);
		expect(item.reminders).toEqual([
			{ method: 'email', minutes: 1440 },
			{ method: 'popup', minutes: 90 }
		]);

		const cleared = patchCalendarObject(updated, 'write', {
			scope: 'series',
			reminders: []
		});
		expect(cleared).toContain('ACTION:AUDIO');
		expect(cleared.match(/BEGIN:VALARM/g)).toHaveLength(1);

		const event = createCalendarObject(
			{
				kind: 'event',
				title: 'Launch',
				allDay: false,
				start: Temporal.ZonedDateTime.from('2026-12-07T09:00:00[UTC]'),
				end: Temporal.ZonedDateTime.from('2026-12-07T10:00:00[UTC]'),
				reminders: [{ method: 'popup', minutes: 3 * 1440 }]
			},
			'launch'
		);
		expect(event).toContain(
			'BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-P3D\r\nDESCRIPTION:Launch\r\nEND:VALARM'
		);
		const dated = createCalendarObject(
			{
				kind: 'task',
				title: 'Chore',
				allDay: true,
				start: Temporal.PlainDate.from('2026-12-11'),
				end: Temporal.PlainDate.from('2026-12-12'),
				reminders: [{ method: 'popup', minutes: 1440 }]
			},
			'chore'
		);
		expect(dated).toContain('TRIGGER:-P1D');
		expect(dated).not.toContain('RELATED=END');
		const atTime = patchCalendarObject(dated, 'chore', {
			scope: 'series',
			reminders: [{ method: 'popup', minutes: 0 }]
		});
		expect(atTime).toContain('TRIGGER:PT0S');
		expect(
			parseCalendarObject(
				atTime,
				calendar,
				source,
				'https://calendar.example.test/chore.ics',
				null,
				'2026-12-01T00:00:00Z',
				'2026-12-31T00:00:00Z'
			)[0].reminders
		).toEqual([{ method: 'popup', minutes: 0 }]);
		const [chore] = parseCalendarObject(
			dated,
			calendar,
			source,
			'https://calendar.example.test/chore.ics',
			null,
			'2026-12-01T00:00:00Z',
			'2026-12-31T00:00:00Z'
		);
		expect(chore.reminders).toEqual([{ method: 'popup', minutes: 1440 }]);
	});

	it('keeps relative alarms when a series moves and scopes alarm edits to a detached occurrence', async () => {
		const content = await readFile(fixture, 'utf8');
		const withReminder = patchCalendarObject(
			content,
			'weekly-event@example.test',
			{ scope: 'series', reminders: [{ method: 'popup', minutes: 20 }] }
		);
		expect(withReminder).toContain('TRIGGER:-PT20M');
		const moved = patchCalendarObject(
			withReminder,
			'weekly-event@example.test',
			{
				scope: 'series',
				start: '2026-12-07T10:00:00Z',
				end: '2026-12-07T11:00:00Z'
			}
		);
		expect(moved).toContain('TRIGGER:-PT20M');
		const occurrence = patchCalendarObject(
			moved,
			'weekly-event@example.test',
			{ scope: 'occurrence', reminders: [{ method: 'popup', minutes: 5 }] },
			'2026-12-09T10:00:00Z'
		);
		expect(occurrence).toContain('TRIGGER:-PT5M');
		expect(occurrence).toContain('TRIGGER:-PT20M');
	});

	it('creates a RECURRENCE-ID override when patching an unmodified occurrence', async () => {
		const content = await readFile(fixture, 'utf8');
		const updated = patchCalendarObject(
			content,
			'weekly-event@example.test',
			{
				scope: 'occurrence',
				title: 'One changed instance',
				start: '2026-12-07T10:00:00Z[UTC]',
				end: '2026-12-07T11:00:00Z[UTC]'
			},
			'2026-12-07T09:00:00Z'
		);
		expect(updated).toContain('RECURRENCE-ID:20261207T090000Z');
		expect(updated).toContain('SUMMARY:One changed instance');
		expect(updated).toContain('DESCRIPTION:Keep this on writes');
	});

	it('deletes only the selected recurring occurrence', async () => {
		const content = await readFile(fixture, 'utf8');
		const updated = deleteCalendarOccurrence(
			content,
			'weekly-event@example.test',
			'2026-12-07T09:00:00Z'
		);
		expect(updated).toContain('EXDATE:20261207T090000Z');
		const remaining = parseCalendarObject(
			updated,
			calendar,
			source,
			'https://calendar.example.test/weekly.ics',
			null,
			'2026-12-07T00:00:00Z',
			'2026-12-11T00:00:00Z'
		);
		expect(remaining.filter((item) => item.recurrence !== null)).toHaveLength(
			2
		);
	});

	it('correctly maps completed timestamps to Temporal instants', async () => {
		const content = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:done\r\nDTSTART:20261207T100000Z\r\nDUE:20261207T110000Z\r\nSTATUS:COMPLETED\r\nCOMPLETED:20261207T110000Z\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const items = parseCalendarObject(
			content,
			calendar,
			source,
			'https://calendar.example.test/done.ics',
			null,
			'2026-12-07T00:00:00Z',
			'2026-12-08T00:00:00Z'
		);
		expect(items[0].task?.completedAt?.toString()).toBe('2026-12-07T11:00:00Z');
		expect(items[0].start).toBeInstanceOf(Temporal.ZonedDateTime);
	});

	it('writes task timing transitions without changing their original shape', () => {
		const startDuration = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:duration\r\nDTSTART:20261207T090000Z\r\nDURATION:PT1H\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const durationUpdate = patchCalendarObject(startDuration, 'duration', {
			scope: 'series',
			start: '2026-12-07T10:00:00Z[UTC]',
			end: '2026-12-07T12:00:00Z[UTC]'
		});
		expect(durationUpdate).toContain('DURATION:PT2H');
		expect(durationUpdate).not.toContain('DUE:');

		const startOnly = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:start-only\r\nDTSTART:20261207T090000Z\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const moved = patchCalendarObject(startOnly, 'start-only', {
			scope: 'series',
			start: '2026-12-07T10:00:00Z[UTC]'
		});
		expect(moved).toContain('DTSTART:20261207T100000Z');
		expect(moved).not.toContain('DUE:');
		const resized = patchCalendarObject(startOnly, 'start-only', {
			scope: 'series',
			start: '2026-12-07T10:00:00Z[UTC]',
			end: '2026-12-07T11:00:00Z[UTC]'
		});
		expect(resized).toContain('DUE:20261207T110000Z');

		const dueOnly = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:due-only\r\nDUE:20261207T110000Z\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const dueMove = patchCalendarObject(dueOnly, 'due-only', {
			scope: 'series',
			start: '2026-12-07T10:00:00Z[UTC]',
			end: '2026-12-07T11:30:00Z[UTC]'
		});
		expect(dueMove).not.toContain('DTSTART:');
		expect(dueMove).toContain('DUE:20261207T113000Z');
		const dueResize = patchCalendarObject(dueOnly, 'due-only', {
			scope: 'series',
			start: '2026-12-07T10:30:00Z[UTC]'
		});
		expect(dueResize).toContain('DTSTART:20261207T103000Z');
		expect(dueResize).toContain('DUE:20261207T110000Z');
	});

	it('writes all-day task ends as exclusive dates and completion can be reopened', () => {
		const dateTask = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:date\r\nDTSTART;VALUE=DATE:20261207\r\nDUE;VALUE=DATE:20261207\r\nSTATUS:COMPLETED\r\nCOMPLETED:20261207T100000Z\r\nPERCENT-COMPLETE:100\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const moved = patchCalendarObject(dateTask, 'date', {
			scope: 'series',
			start: '2026-12-08',
			end: '2026-12-10'
		});
		expect(moved).toContain('DTSTART;VALUE=DATE:20261208');
		expect(moved).toContain('DUE;VALUE=DATE:20261209');
		expect(moved.match(/VALUE=DATE/g)).toHaveLength(2);
		const reopened = patchCalendarObject(moved, 'date', {
			scope: 'series',
			status: 'NEEDS-ACTION'
		});
		expect(reopened).toContain('STATUS:NEEDS-ACTION');
		expect(reopened).not.toContain('COMPLETED:');
		expect(reopened).not.toContain('PERCENT-COMPLETE:');
	});

	it('creates all-day VTODO with an inclusive DUE property', () => {
		const created = createCalendarObject(
			{
				kind: 'task',
				title: 'All-day task',
				start: Temporal.PlainDate.from('2026-12-07'),
				end: Temporal.PlainDate.from('2026-12-09')
			},
			'new-task'
		);
		expect(created).toContain('DTSTART;VALUE=DATE:20261207');
		expect(created).toContain('DUE;VALUE=DATE:20261208');
	});

	it('escapes descriptive text when creating a CalDAV object', () => {
		const created = createCalendarObject(
			{
				kind: 'event',
				title: 'Title, with; separators',
				location: 'Room, 4; east',
				description: 'First line\nSecond line',
				start: Temporal.ZonedDateTime.from('2026-12-07T09:00Z[UTC]'),
				end: Temporal.ZonedDateTime.from('2026-12-07T10:00Z[UTC]')
			},
			'escaped-text'
		);
		expect(created).toContain('SUMMARY:Title\\, with\\; separators');
		expect(created).toContain('LOCATION:Room\\, 4\\; east');
		expect(created).toContain('DESCRIPTION:First line\\nSecond line');
	});

	it('gives each recurring event occurrence its own start and end', () => {
		const series = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:daily\r\nDTSTART;TZID=America/New_York:20261207T090000\r\nDTEND;TZID=America/New_York:20261207T100000\r\nRRULE:FREQ=DAILY;COUNT=3\r\nSUMMARY:Daily\r\nEND:VEVENT\r\nEND:VCALENDAR`;
		const items = parseCalendarObject(
			series,
			calendar,
			source,
			'https://calendar.example.test/daily.ics',
			null,
			'2026-12-07T00:00:00Z',
			'2026-12-10T00:00:00Z'
		);
		expect(items.map((item) => item.start?.toString())).toEqual([
			'2026-12-07T09:00:00-05:00[America/New_York]',
			'2026-12-08T09:00:00-05:00[America/New_York]',
			'2026-12-09T09:00:00-05:00[America/New_York]'
		]);
		expect(items[2].end?.toString()).toBe(
			'2026-12-09T10:00:00-05:00[America/New_York]'
		);
	});

	it('maps undated tasks and exposes task start and due values', () => {
		const data = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:undated\r\nSUMMARY:Undated\r\nEND:VTODO\r\nBEGIN:VTODO\r\nUID:due\r\nDUE:20261207T110000Z\r\nSUMMARY:Due\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const tasks = parseTaskObject(
			data,
			calendar,
			source,
			'https://calendar.example.test/tasks.ics',
			null,
			{ from: '2026-12-06T00:00:00Z', to: '2026-12-08T00:00:00Z' }
		);
		const undated = tasks.find((item) => item.title === 'Undated');
		expect(undated?.start).toBeNull();
		expect(undated?.end).toBeNull();
		expect(undated?.allDay).toBe(false);
		expect(undated?.task?.timing).toBe('undated');
		const due = tasks.find((item) => item.title === 'Due');
		expect(due?.task?.start).toBeNull();
		expect(due?.task?.due?.toString()).toBe('2026-12-07T11:00:00+00:00[UTC]');
	});

	it('limits recurring task occurrences around the task window', () => {
		const data = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:daily\r\nDTSTART:20261201T090000Z\r\nDUE:20261201T100000Z\r\nRRULE:FREQ=DAILY\r\nSUMMARY:Daily\r\nEND:VTODO\r\nBEGIN:VTODO\r\nUID:daily\r\nRECURRENCE-ID:20261203T090000Z\r\nDTSTART:20261203T090000Z\r\nDUE:20261203T100000Z\r\nSTATUS:COMPLETED\r\nCOMPLETED:20261203T100000Z\r\nSUMMARY:Daily\r\nEND:VTODO\r\nBEGIN:VTODO\r\nUID:done\r\nDTSTART:20261201T090000Z\r\nRRULE:FREQ=DAILY\r\nSTATUS:COMPLETED\r\nSUMMARY:Finished series\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const tasks = parseTaskObject(
			data,
			calendar,
			source,
			'https://calendar.example.test/daily.ics',
			null,
			{ from: '2026-12-06T00:00:00Z', to: '2026-12-08T00:00:00Z' }
		);
		expect(tasks.every((item) => item.title === 'Daily')).toBe(true);
		expect(
			tasks.map((item) => [
				item.start?.toString().slice(0, 10),
				item.task?.status
			])
		).toEqual([
			['2026-12-05', 'NEEDS-ACTION'],
			['2026-12-03', 'COMPLETED'],
			['2026-12-06', 'NEEDS-ACTION'],
			['2026-12-07', 'NEEDS-ACTION'],
			['2026-12-08', 'NEEDS-ACTION']
		]);
		expect(tasks[0].task?.due?.toString()).toBe(
			'2026-12-05T10:00:00+00:00[UTC]'
		);
		expect(tasks[1].recurrence?.isException).toBe(true);

		const weekly = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:weekly\r\nDTSTART;VALUE=DATE:20261102\r\nDUE;VALUE=DATE:20261102\r\nRRULE:FREQ=WEEKLY\r\nSUMMARY:Weekly\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const weeks = parseTaskObject(
			weekly,
			calendar,
			source,
			'https://calendar.example.test/weekly.ics',
			null,
			{ from: '2026-12-06T00:00:00Z', to: '2026-12-08T00:00:00Z' }
		);
		expect(weeks.map((item) => item.start?.toString())).toEqual([
			'2026-11-30',
			'2026-12-07',
			'2026-12-14'
		]);
		expect(weeks[1].task?.due?.toString()).toBe('2026-12-07');
		expect(weeks[1].end?.toString()).toBe('2026-12-08');
	});

	it('collapses search results to one item per series dated by the next or last occurrence', () => {
		const data = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:single\r\nDTSTART:20200101T090000Z\r\nDTEND:20200101T100000Z\r\nSUMMARY:Single\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:ongoing\r\nDTSTART:20261201T090000Z\r\nDTEND:20261201T100000Z\r\nRRULE:FREQ=DAILY\r\nSUMMARY:Ongoing\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:ongoing\r\nRECURRENCE-ID:20261207T090000Z\r\nDTSTART:20261207T140000Z\r\nDTEND:20261207T150000Z\r\nSUMMARY:Ongoing moved\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:ended\r\nDTSTART:20261101T090000Z\r\nDTEND:20261101T100000Z\r\nRRULE:FREQ=WEEKLY;COUNT=3\r\nSUMMARY:Ended\r\nEND:VEVENT\r\nBEGIN:VTODO\r\nUID:undated\r\nSUMMARY:Undated\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const items = parseSearchObject(
			data,
			calendar,
			source,
			'https://calendar.example.test/search.ics',
			null,
			'2026-12-07T12:00:00Z'
		);
		expect(
			items.map((item) => [item.title, item.start?.toString() ?? null])
		).toEqual([
			['Single', '2020-01-01T09:00:00+00:00[UTC]'],
			['Ongoing moved', '2026-12-07T14:00:00+00:00[UTC]'],
			['Ended', '2026-11-15T09:00:00+00:00[UTC]'],
			['Undated', null]
		]);
		expect(items[1].recurrence).toMatchObject({
			recurrenceId: '2026-12-07T09:00:00Z',
			isException: true
		});
		expect(items[1].recurrenceRule).toMatchObject({ frequency: 'daily' });
		expect(items[2].recurrence?.isException).toBe(false);
	});

	it('creates, clears and schedules undated tasks', () => {
		const created = createCalendarObject(
			{ kind: 'task', title: 'Someday', start: null, end: null },
			'someday'
		);
		expect(created).toContain('BEGIN:VTODO');
		expect(created).not.toMatch(/DTSTART|DUE|DURATION/);

		const dated = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:dated\r\nDTSTART:20261207T090000Z\r\nDURATION:PT1H\r\nEND:VTODO\r\nEND:VCALENDAR`;
		const cleared = patchCalendarObject(dated, 'dated', {
			scope: 'series',
			start: null,
			end: null
		});
		expect(cleared).not.toMatch(/DTSTART|DUE|DURATION/);

		const scheduled = patchCalendarObject(created, 'someday', {
			scope: 'series',
			start: '2026-12-08',
			end: '2026-12-09'
		});
		expect(scheduled).toContain('DTSTART;VALUE=DATE:20261208');
		expect(scheduled).toContain('DUE;VALUE=DATE:20261208');

		const recurring = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:r\r\nDTSTART:20261207T090000Z\r\nRRULE:FREQ=DAILY\r\nEND:VTODO\r\nEND:VCALENDAR`;
		expect(() =>
			patchCalendarObject(recurring, 'r', {
				scope: 'series',
				start: null,
				end: null
			})
		).toThrow();
		expect(() =>
			patchCalendarObject(dated, 'dated', { scope: 'series', start: null })
		).toThrow();
	});
});
