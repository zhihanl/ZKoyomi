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
import { parseCalendarObject } from '#lib/server/ical/parse.js';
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
			recurring.find((item) => item.recurrence?.isException)?.start.toString()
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
		expect(dateTask?.start.toString()).toBe('2026-12-07');
		expect(dateTask?.end.toString()).toBe('2026-12-10');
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
});
