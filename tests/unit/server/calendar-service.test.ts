import { afterEach, describe, expect, it, vi } from 'vitest';
import { DAVClient } from 'tsdav';
import { Temporal } from 'temporal-polyfill';
import { google } from 'googleapis';
import { encodeItemId } from '#lib/calendar/identity.js';
import {
	clearCalendarCachesForTests,
	getCalendarList,
	getCompletedTasks,
	getTasks,
	parseCompletedTaskQuery,
	patchItem
} from '#lib/server/calendar-service.js';
import { invalidateCaldav } from '#lib/server/providers/caldav.js';
import {
	resetGoogleForTests,
	setGoogleClientFactoryForTests
} from '#lib/server/providers/google.js';
import {
	resetSourcesForTests,
	setSourcesForTests,
	type ServerSource
} from '#lib/server/sources.js';

const source1: ServerSource = {
	id: 'one',
	provider: 'google',
	name: 'One',
	accessToken: 'token-one'
};
const source2: ServerSource = {
	id: 'two',
	provider: 'google',
	name: 'Two',
	accessToken: 'token-two'
};

afterEach(() => {
	vi.restoreAllMocks();
	invalidateCaldav();
	clearCalendarCachesForTests();
	resetGoogleForTests();
	resetSourcesForTests();
});

describe('same-source calendar patch validation', () => {
	it('rejects moving an item into a calendar belonging to another source', async () => {
		setSourcesForTests([source1, source2]);
		setGoogleClientFactoryForTests((source) => {
			const list = vi.fn().mockResolvedValue({
				data: {
					items: [
						{
							id: `${source.id}-calendar`,
							summary: `${source.name} calendar`,
							accessRole: 'writer'
						}
					]
				}
			});
			return {
				calendarList: { list }
			} as unknown as ReturnType<typeof google.calendar>;
		});
		const { calendars } = await getCalendarList();
		const itemId = encodeItemId({
			calendarId: calendars[0].id,
			objectRef: 'event-1',
			recurrenceId: null
		});
		await expect(
			patchItem(itemId, {
				scope: 'series',
				etag: null,
				calendarId: calendars[1].id
			})
		).rejects.toThrow('same source');
	});

	it('rejects unknown item locators as a client error', async () => {
		setSourcesForTests([source1]);
		await expect(
			patchItem('not-an-item-id', { scope: 'series', etag: null })
		).rejects.toThrow('Invalid item id');
	});
});

describe('task snapshot and completed history', () => {
	const now = Temporal.Instant.from('2026-12-07T12:00:00Z');
	const caldav: ServerSource = {
		id: 'dav',
		provider: 'caldav',
		name: 'DAV',
		url: 'https://calendar.example/',
		calendars: [
			{ name: 'Tasks', url: 'tasks/', components: ['VTODO'] },
			{ name: 'Events', url: 'events/', components: ['VEVENT'] }
		]
	};
	const todo = (uid: string, lines: string) =>
		`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:${uid}\r\nSUMMARY:${uid}\r\n${lines}END:VTODO\r\nEND:VCALENDAR`;
	const done = (uid: string, completed: string, extra = '') =>
		todo(uid, `STATUS:COMPLETED\r\nCOMPLETED:${completed}\r\n${extra}`);

	function mockCaldav(objects: string[]) {
		vi.spyOn(DAVClient.prototype, 'propfind').mockResolvedValue([
			{ props: { getctag: '1' } }
		] as unknown as Awaited<ReturnType<DAVClient['propfind']>>);
		return vi
			.spyOn(DAVClient.prototype, 'fetchCalendarObjects')
			.mockImplementation(async ({ calendar }) =>
				calendar.url.endsWith('/tasks/')
					? objects.map((data, index) => ({
							url: `${calendar.url}${index}.ics`,
							etag: `"${index}"`,
							data
						}))
					: []
			);
	}

	it('returns open tasks with recent or in-window completions and skips Google', async () => {
		setSourcesForTests([caldav, source1]);
		const googleList = vi.fn().mockResolvedValue({
			data: { items: [{ id: 'g', summary: 'Google', accessRole: 'writer' }] }
		});
		setGoogleClientFactoryForTests(
			() =>
				({ calendarList: { list: googleList } }) as unknown as ReturnType<
					typeof google.calendar
				>
		);
		const fetchObjects = mockCaldav([
			todo('open', ''),
			done('recent', '20261201T090000Z'),
			done('old', '20261001T090000Z'),
			done('old-today', '20261001T090000Z', 'DUE;VALUE=DATE:20261207\r\n')
		]);
		const tasks = await getTasks(now);
		expect(tasks.map((task) => task.title).sort()).toEqual([
			'old-today',
			'open',
			'recent'
		]);
		expect(googleList).toHaveBeenCalled();
		expect(
			fetchObjects.mock.calls.every(([options]) =>
				options.calendar.url.endsWith('/tasks/')
			)
		).toBe(true);
	});

	it('pages completed history newest first with a stable cursor', async () => {
		setSourcesForTests([caldav]);
		mockCaldav([
			done('a', '20261205T090000Z'),
			done('b', '20261205T090000Z'),
			done('c', '20261101T090000Z'),
			todo('d', 'STATUS:COMPLETED\r\n'),
			todo('open', '')
		]);
		const { calendars } = await getCalendarList();
		const tasksCalendar = calendars.find((entry) => entry.name === 'Tasks')!;
		const first = await getCompletedTasks(
			parseCompletedTaskQuery(
				new URLSearchParams({
					calendarId: tasksCalendar.id,
					before: now.toString(),
					limit: '2'
				})
			),
			now
		);
		expect(first.map((task) => task.title)).toEqual(['b', 'a']);
		const last = first[1];
		const rest = await getCompletedTasks(
			{
				calendarId: tasksCalendar.id,
				before: last.task!.completedAt!,
				beforeId: last.id,
				limit: 2
			},
			now
		);
		expect(rest.map((task) => task.title)).toEqual(['c', 'd']);
		const end = await getCompletedTasks(
			{
				calendarId: tasksCalendar.id,
				before: Temporal.Instant.fromEpochMilliseconds(0),
				beforeId: rest[1].id,
				limit: 2
			},
			now
		);
		expect(end).toEqual([]);
		await expect(
			getCompletedTasks(
				{
					calendarId: 'missing',
					before: now,
					beforeId: null,
					limit: 2
				},
				now
			)
		).rejects.toThrow('Calendar not found');
		const events = calendars.find((entry) => entry.name === 'Events')!;
		await expect(
			getCompletedTasks(
				{ calendarId: events.id, before: now, beforeId: null, limit: 2 },
				now
			)
		).rejects.toThrow('Task list not found');
	});

	it('validates completed history parameters', () => {
		const parse = (params: Record<string, string>) =>
			parseCompletedTaskQuery(new URLSearchParams(params));
		expect(() => parse({ before: now.toString() })).toThrow('calendarId');
		expect(() => parse({ calendarId: 'c' })).toThrow('before');
		expect(() => parse({ calendarId: 'c', before: 'nope' })).toThrow('instant');
		for (const limit of ['0', '201', '1.5', 'x'])
			expect(() =>
				parse({ calendarId: 'c', before: now.toString(), limit })
			).toThrow('limit');
		expect(parse({ calendarId: 'c', before: now.toString() }).limit).toBe(50);
	});
});
