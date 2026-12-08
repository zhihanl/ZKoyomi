import { DAVClient } from 'tsdav';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	fetchCaldavTasks,
	invalidateCaldav,
	listCaldavCalendars,
	testCaldavConnection
} from '#lib/server/providers/caldav.js';
import type { ServerSource } from '#lib/server/sources.js';

afterEach(() => {
	vi.restoreAllMocks();
	invalidateCaldav();
});
describe('CalDAV draft testing', () => {
	it('bounds discovery and redacts authentication failures', async () => {
		const login = vi
			.spyOn(DAVClient.prototype, 'login')
			.mockRejectedValue(
				new Error('Authentication failed for private-password')
			);
		await expect(
			testCaldavConnection({
				id: 'draft',
				provider: 'caldav',
				name: 'Draft',
				url: 'https://calendar.example/',
				password: 'private-password'
			})
		).rejects.toThrow(
			'CalDAV connection test failed. Check the URL, authentication, and server availability.'
		);
		expect(login).toHaveBeenCalledTimes(1);
	});
});

describe('CalDAV task fetching', () => {
	const source: ServerSource = {
		id: 'tasks-unit',
		provider: 'caldav',
		name: 'Tasks',
		url: 'https://calendar.example/',
		calendars: [{ name: 'Tasks', url: 'tasks/', components: ['VTODO'] }]
	};
	const window = {
		from: '2026-12-06T00:00:00Z',
		to: '2026-12-10T00:00:00Z'
	};
	const todo = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:a\r\nSUMMARY:Someday\r\nEND:VTODO\r\nEND:VCALENDAR`;

	it('caches tasks per collection version and window', async () => {
		let ctag = '1';
		vi.spyOn(DAVClient.prototype, 'propfind').mockImplementation(
			async () =>
				[{ props: { getctag: ctag } }] as unknown as Awaited<
					ReturnType<DAVClient['propfind']>
				>
		);
		const fetchObjects = vi
			.spyOn(DAVClient.prototype, 'fetchCalendarObjects')
			.mockResolvedValue([
				{ url: 'https://calendar.example/tasks/a.ics', etag: '"1"', data: todo }
			]);
		const [calendar] = await listCaldavCalendars(source);
		const first = await fetchCaldavTasks(source, calendar, window);
		expect(first.map((item) => item.title)).toEqual(['Someday']);
		await fetchCaldavTasks(source, calendar, window);
		expect(fetchObjects).toHaveBeenCalledTimes(1);

		await fetchCaldavTasks(source, calendar, {
			...window,
			to: '2026-12-11T00:00:00Z'
		});
		expect(fetchObjects).toHaveBeenCalledTimes(2);

		ctag = '2';
		await fetchCaldavTasks(source, calendar, {
			...window,
			to: '2026-12-11T00:00:00Z'
		});
		expect(fetchObjects).toHaveBeenCalledTimes(3);
	});
});
