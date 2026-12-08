import { DAVClient } from 'tsdav';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	fetchCaldavTasks,
	invalidateCaldav,
	listCaldavCalendars,
	testCaldavConnection,
	patchCaldavItem
} from '#lib/server/providers/caldav.js';
import type { ServerSource } from '#lib/server/sources.js';
import { encodeItemId } from '#lib/calendar/identity.js';

afterEach(() => {
	vi.restoreAllMocks();
	invalidateCaldav();
});

describe('CalDAV occurrence detachment', () => {
	it.each(['event', 'task'] as const)(
		'uses conditional exclusion and cleanup for %s detachment, and reports uncertain writes without deleting the copy',
		async (kind) => {
			const source: ServerSource = {
				id: 'detach-unit',
				provider: 'caldav',
				name: 'Calendar',
				url: 'https://calendar.example/',
				calendars: [
					{
						name: 'Calendar',
						url: 'calendar/',
						components: ['VEVENT', 'VTODO']
					},
					{ name: 'Other', url: 'other/', components: ['VTODO'] }
				]
			};
			vi.spyOn(DAVClient.prototype, 'propfind').mockResolvedValue([
				{ props: { privileges: 'write-content' } }
			] as unknown as Awaited<ReturnType<DAVClient['propfind']>>);
			const href = 'https://calendar.example/calendar/series.ics';
			vi.spyOn(DAVClient.prototype, 'fetchCalendarObjects').mockResolvedValue([
				{
					url: href,
					etag: '"source-v1"',
					data: [
						'BEGIN:VCALENDAR',
						'VERSION:2.0',
						kind === 'event' ? 'BEGIN:VEVENT' : 'BEGIN:VTODO',
						'UID:series',
						'DTSTART:20261207T090000Z',
						kind === 'event'
							? 'DTEND:20261207T100000Z'
							: 'DUE:20261207T100000Z',
						'RRULE:FREQ=DAILY;COUNT=4',
						kind === 'event' ? 'END:VEVENT' : 'END:VTODO',
						'END:VCALENDAR',
						''
					].join('\r\n')
				}
			]);
			const create = vi
				.spyOn(DAVClient.prototype, 'createCalendarObject')
				.mockResolvedValue(
					new Response(null, { status: 201, headers: { etag: '"copy-v1"' } })
				);
			const update = vi
				.spyOn(DAVClient.prototype, 'updateObject')
				.mockResolvedValue(new Response(null, { status: 412 }));
			const remove = vi
				.spyOn(DAVClient.prototype, 'deleteObject')
				.mockResolvedValue(new Response(null, { status: 204 }));
			const [calendar, target] = await listCaldavCalendars(source);
			const id = encodeItemId({
				calendarId: calendar.id,
				objectRef: { href, uid: 'series' },
				recurrenceId: '2026-12-08T09:00:00Z'
			});
			const patch = {
				scope: 'occurrence' as const,
				etag: '"source-v1"',
				...(kind === 'task'
					? { status: 'COMPLETED' as const }
					: { title: 'Independent' })
			};
			if (kind === 'event') {
				await expect(
					patchCaldavItem(
						source,
						id,
						{ ...patch, calendarId: target.id },
						target
					)
				).rejects.toMatchObject({ status: 400 });
				expect(create).not.toHaveBeenCalled();
			}
			const detach = (value = patch) =>
				patchCaldavItem(
					source,
					id,
					value,
					kind === 'task' ? target : undefined
				);
			await expect(detach({ ...patch, etag: '"stale"' })).rejects.toMatchObject(
				{ status: 409 }
			);
			expect(create).not.toHaveBeenCalled();
			await expect(detach()).rejects.toMatchObject({
				status: 409
			});
			expect(update.mock.calls[0][0]).toMatchObject({
				url: href,
				etag: '"source-v1"',
				headers: { 'If-Match': '"source-v1"' }
			});
			expect(remove.mock.calls[0][0]).toMatchObject({
				url: new URL(
					create.mock.calls[0][0].filename!,
					kind === 'task'
						? 'https://calendar.example/other/'
						: 'https://calendar.example/calendar/'
				).toString(),
				etag: '"copy-v1"'
			});
			expect(create.mock.calls[0][0].calendar.url).toBe(
				kind === 'task'
					? 'https://calendar.example/other/'
					: 'https://calendar.example/calendar/'
			);
			if (kind === 'task')
				expect(create.mock.calls[0][0].iCalString).toContain(
					'STATUS:COMPLETED'
				);
			remove.mockResolvedValueOnce(new Response(null, { status: 500 }));
			await expect(detach()).rejects.toThrow(
				'independent copy could not be removed'
			);
			const cleanupCount = remove.mock.calls.length;
			update.mockRejectedValueOnce(new Error('Connection interrupted'));
			await expect(detach()).rejects.toThrow(
				'excluding the original occurrence could not be confirmed'
			);
			expect(remove).toHaveBeenCalledTimes(cleanupCount);
			update.mockResolvedValueOnce(new Response(null, { status: 503 }));
			await expect(detach()).rejects.toThrow(
				'excluding the original occurrence could not be confirmed'
			);
			expect(remove).toHaveBeenCalledTimes(cleanupCount);
			create.mockRejectedValueOnce(new Error('Connection interrupted'));
			await expect(detach()).rejects.toThrow(
				'Creating the independent copy could not be confirmed'
			);
			expect(remove).toHaveBeenCalledTimes(cleanupCount);
		}
	);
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
