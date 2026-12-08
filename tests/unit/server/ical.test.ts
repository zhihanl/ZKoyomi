import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Temporal } from 'temporal-polyfill';
import type { Calendar } from '#lib/calendar/types.js';
import {
	deleteCalendarOccurrence,
	patchCalendarObject,
	createCalendarObject
} from '#lib/server/ical/write.js';
import {
	parseCalendarObject,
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
