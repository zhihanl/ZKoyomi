import { DAVClient } from 'tsdav';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	fetchCaldavItems,
	fetchCaldavItemSource,
	fetchCaldavTasks,
	fetchCaldavSyncSnapshot,
	invalidateCaldav,
	listCaldavCalendars,
	testCaldavConnection,
	patchCaldavItem
} from '#lib/server/providers/caldav/index.js';
import type { ServerSource } from '#lib/server/sources.js';
import { encodeItemId } from '#lib/calendar/identity.js';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	invalidateCaldav();
});

describe('CalDAV sync snapshots', () => {
	const source: ServerSource = {
		id: 'sync-unit',
		provider: 'caldav',
		name: 'Sync calendar',
		url: 'https://calendar.example/',
		calendars: [{ name: 'Tasks', url: 'tasks/', components: ['VTODO'] }]
	};
	const task = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'BEGIN:VTODO',
		'UID:task',
		'SUMMARY:Task',
		'RRULE:FREQ=DAILY',
		'END:VTODO',
		'END:VCALENDAR',
		''
	].join('\r\n');
	const response = {
		ok: true,
		status: 200,
		statusText: 'OK',
		props: { getctag: 'version-1', privileges: 'write-content' }
	};

	it('loads unexpanded tasks including non-ics resource names', async () => {
		vi.spyOn(DAVClient.prototype, 'propfind').mockResolvedValue([response]);
		const report = vi
			.spyOn(DAVClient.prototype, 'davRequest')
			.mockResolvedValue([
				{
					ok: true,
					status: 200,
					statusText: 'OK',
					href: '/tasks/task',
					props: { getetag: { _cdata: '"v1"' }, calendarData: task },
					raw: { multistatus: { response: {} } }
				}
			]);
		const [calendar] = await listCaldavCalendars(source);
		const objects = await fetchCaldavSyncSnapshot(source, calendar.id);
		expect(objects).toHaveLength(1);
		expect(objects[0].data).toBe(task);
		expect(objects[0].url).toBe('https://calendar.example/tasks/task');
		expect(report.mock.calls[0][0].init.method).toBe('REPORT');
	});

	it('rejects changed or missing collections instead of returning a partial snapshot', async () => {
		const propfind = vi
			.spyOn(DAVClient.prototype, 'propfind')
			.mockResolvedValue([response]);
		vi.spyOn(DAVClient.prototype, 'davRequest').mockResolvedValue([
			{ ok: true, status: 207, statusText: 'OK', raw: { multistatus: {} } }
		]);
		const [calendar] = await listCaldavCalendars(source);
		propfind
			.mockResolvedValueOnce([response])
			.mockResolvedValueOnce([
				{ ...response, props: { getctag: 'version-2' } }
			]);
		await expect(
			fetchCaldavSyncSnapshot(source, calendar.id)
		).rejects.toMatchObject({ status: 409 });
		propfind.mockResolvedValueOnce([{ ...response, ok: false, status: 404 }]);
		await expect(fetchCaldavSyncSnapshot(source, calendar.id)).rejects.toThrow(
			'Unable to verify CalDAV sync calendar'
		);
	});

	it('rejects incomplete task resources', async () => {
		vi.spyOn(DAVClient.prototype, 'propfind').mockResolvedValue([response]);
		vi.spyOn(DAVClient.prototype, 'davRequest').mockResolvedValue([
			{
				ok: true,
				status: 200,
				statusText: 'OK',
				href: '/tasks/task',
				props: { calendarData: task },
				raw: { multistatus: { response: {} } }
			}
		]);
		const [calendar] = await listCaldavCalendars(source);
		await expect(fetchCaldavSyncSnapshot(source, calendar.id)).rejects.toThrow(
			'CalDAV sync listing is incomplete'
		);
	});

	it('rejects item URLs containing queries before persisting a sync snapshot', async () => {
		vi.spyOn(DAVClient.prototype, 'propfind').mockResolvedValue([response]);
		vi.spyOn(DAVClient.prototype, 'davRequest').mockResolvedValue([
			{
				ok: true,
				status: 200,
				statusText: 'OK',
				href: '/tasks/task.ics?token=secret',
				props: { getetag: { _cdata: '"v1"' }, calendarData: task },
				raw: { multistatus: { response: {} } }
			}
		]);
		const [calendar] = await listCaldavCalendars(source);
		await expect(fetchCaldavSyncSnapshot(source, calendar.id)).rejects.toThrow(
			'CalDAV sync listing has invalid item URLs'
		);
	});

	it('rejects failed REPORT requests rather than treating them as empty', async () => {
		vi.spyOn(DAVClient.prototype, 'propfind').mockResolvedValue([response]);
		vi.spyOn(DAVClient.prototype, 'davRequest').mockResolvedValue([
			{
				ok: false,
				status: 404,
				statusText: 'Not Found',
				raw: { multistatus: { response: {} } }
			}
		]);
		const [calendar] = await listCaldavCalendars(source);
		await expect(fetchCaldavSyncSnapshot(source, calendar.id)).rejects.toThrow(
			'CalDAV sync listing is incomplete'
		);
	});
});

describe('CalDAV calendar discovery', () => {
	const source: ServerSource = {
		id: 'discovery-unit',
		provider: 'caldav',
		name: 'Discovery',
		url: 'https://calendar.example/',
		username: 'user',
		password: 'private-password',
		authMethod: 'Basic'
	};

	it('discovers an account before fetching calendars for a new connection', async () => {
		const login = vi.spyOn(DAVClient.prototype, 'login').mockResolvedValue();
		const fetch = vi
			.spyOn(DAVClient.prototype, 'fetchCalendars')
			.mockResolvedValue([]);

		await expect(listCaldavCalendars(source)).resolves.toEqual([]);
		expect(login).toHaveBeenCalledWith({
			loadCollections: false,
			loadObjects: false
		});
		expect(fetch).toHaveBeenCalledWith({
			projectedProps: expect.any(Object)
		});
	});

	it('tests and lists a new connection using CalDAV principal and home discovery', async () => {
		const responses: Record<string, string> = {
			'/': '<d:current-user-principal><d:href>/principal/</d:href></d:current-user-principal>',
			'/principal/':
				'<c:calendar-home-set><d:href>/home/</d:href></c:calendar-home-set>',
			'/home/':
				'<d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>Work</d:displayname>',
			'/calendar/':
				'<d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:current-user-privilege-set><d:privilege><d:write/></d:privilege></d:current-user-privilege-set>'
		};
		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: string | URL | Request) => {
				const path = new URL(input instanceof Request ? input.url : input)
					.pathname;
				if (path === '/.well-known/caldav')
					return new Response(null, { status: 404 });
				const props = responses[path];
				if (!props) return new Response(null, { status: 404 });
				const href = path === '/home/' ? '/calendar/' : path;
				return new Response(
					`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:response><d:href>${href}</d:href><d:propstat><d:prop>${props}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`,
					{ status: 207, headers: { 'content-type': 'application/xml' } }
				);
			})
		);
		await testCaldavConnection(source);
		await expect(listCaldavCalendars(source)).resolves.toMatchObject([
			{ name: 'Work', sourceId: source.id }
		]);
	});

	it('logs safe diagnostics in production and retries a failed discovery', async () => {
		vi.stubEnv('NODE_ENV', 'production');
		vi.stubEnv('LOG_LEVEL', 'debug');
		const log = vi.spyOn(console, 'debug').mockImplementation(() => {});
		const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
		const login = vi
			.spyOn(DAVClient.prototype, 'login')
			.mockRejectedValueOnce(
				new Error('Invalid credentials: private-password and private-url')
			)
			.mockResolvedValueOnce();
		vi.spyOn(DAVClient.prototype, 'fetchCalendars').mockResolvedValue([]);

		await expect(listCaldavCalendars(source)).rejects.toThrow(
			'Unable to list CalDAV calendars for Discovery'
		);
		expect(errorLog).toHaveBeenCalledTimes(1);
		expect(errorLog.mock.calls[0][0]).toMatch(
			/^\d{4}-\d{2}-\d{2}T[\d:.]+Z ERROR \[CalDAV\] Calendar discovery failed source=discovery-unit reason="authentication rejected" duration=\d+ms$/
		);
		expect(JSON.stringify(errorLog.mock.calls)).not.toContain(
			'private-password'
		);
		expect(JSON.stringify(errorLog.mock.calls)).not.toContain('private-url');
		await expect(listCaldavCalendars(source)).resolves.toEqual([]);
		expect(login).toHaveBeenCalledTimes(2);
		expect(
			log.mock.calls.some(([line]) =>
				/ DEBUG \[CalDAV\] Discovered calendars source=discovery-unit calendars=0 duration=\d+ms$/.test(
					String(line)
				)
			)
		).toBe(true);
	});

	it('suppresses debug messages, but not errors, when log level is info', async () => {
		vi.stubEnv('LOG_LEVEL', 'info');
		const log = vi.spyOn(console, 'debug').mockImplementation(() => {});
		const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(DAVClient.prototype, 'login').mockRejectedValue(
			new Error('cannot find homeUrl')
		);

		await expect(listCaldavCalendars(source)).rejects.toThrow();
		expect(log).not.toHaveBeenCalled();
		expect(errorLog).toHaveBeenCalledTimes(1);
		expect(errorLog.mock.calls[0][0]).toMatch(
			/^\d{4}-\d{2}-\d{2}T[\d:.]+Z ERROR \[CalDAV\] Calendar discovery failed source=discovery-unit reason="calendar home discovery failed" duration=\d+ms$/
		);
	});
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

	it('caches tasks per collection version and re-parses cached objects for a new window', async () => {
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

		const widened = await fetchCaldavTasks(source, calendar, {
			...window,
			to: '2026-12-11T00:00:00Z'
		});
		expect(widened.map((item) => item.title)).toEqual(['Someday']);
		expect(fetchObjects).toHaveBeenCalledTimes(1);

		ctag = '2';
		await fetchCaldavTasks(source, calendar, {
			...window,
			to: '2026-12-11T00:00:00Z'
		});
		expect(fetchObjects).toHaveBeenCalledTimes(2);
	});
});

describe('CalDAV range fetching', () => {
	const source: ServerSource = {
		id: 'range-unit',
		provider: 'caldav',
		name: 'Calendar',
		url: 'https://calendar.example/',
		calendars: [
			{ name: 'Calendar', url: 'calendar/', components: ['VEVENT', 'VTODO'] }
		]
	};
	const from = '2026-12-06T00:00:00Z';
	const to = '2026-12-13T00:00:00Z';
	const recurringTask = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'BEGIN:VTODO',
		'UID:weekly',
		'SUMMARY:Weekly report',
		'DTSTART:20261102T090000Z',
		'DUE:20261102T100000Z',
		'RRULE:FREQ=WEEKLY',
		'END:VTODO',
		'END:VCALENDAR',
		''
	].join('\r\n');
	const event = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'BEGIN:VEVENT',
		'UID:meeting',
		'SUMMARY:Meeting',
		'DTSTART:20261208T090000Z',
		'DTEND:20261208T100000Z',
		'END:VEVENT',
		'END:VCALENDAR',
		''
	].join('\r\n');

	function innerFilter(
		params: Parameters<DAVClient['fetchCalendarObjects']>[0]
	) {
		const root = params.filters?.[0] as {
			'comp-filter': {
				'comp-filter': {
					_attributes: { name: string };
					'time-range'?: unknown;
				};
			};
		};
		const component = root['comp-filter']['comp-filter'];
		return {
			name: component._attributes.name,
			timeRange: Boolean(component['time-range'])
		};
	}

	it('returns recurring task occurrences from servers that only time-range match the task master', async () => {
		vi.spyOn(DAVClient.prototype, 'propfind').mockResolvedValue([
			{ props: { getctag: '1', privileges: 'write-content' } }
		] as unknown as Awaited<ReturnType<DAVClient['propfind']>>);
		const fetchObjects = vi
			.spyOn(DAVClient.prototype, 'fetchCalendarObjects')
			.mockImplementation(async (params) => {
				const filter = innerFilter(params);
				if (filter.name === 'VEVENT') {
					return [
						{
							url: 'https://calendar.example/calendar/meeting.ics',
							etag: '"e1"',
							data: event
						}
					];
				}
				// sabre/dav tests only the master DTSTART/DUE of a VTODO, never RRULE.
				if (filter.timeRange) return [];
				return [
					{
						url: 'https://calendar.example/calendar/weekly.ics',
						etag: '"t1"',
						data: recurringTask
					}
				];
			});
		const [calendar] = await listCaldavCalendars(source);
		const items = await fetchCaldavItems(source, calendar, from, to);
		expect(
			items.map((item) => [item.kind, item.title, item.start?.toString()])
		).toEqual([
			['event', 'Meeting', '2026-12-08T09:00:00+00:00[UTC]'],
			['task', 'Weekly report', '2026-12-07T09:00:00+00:00[UTC]']
		]);
		const calls = fetchObjects.mock.calls.map(([params]) =>
			innerFilter(params)
		);
		expect(calls).toEqual([
			{ name: 'VEVENT', timeRange: true },
			{ name: 'VTODO', timeRange: false }
		]);

		const tasks = await fetchCaldavTasks(source, calendar, { from, to });
		expect(tasks.map((item) => item.title)).toContain('Weekly report');
		expect(fetchObjects).toHaveBeenCalledTimes(2);
	});
});

describe('CalDAV item source', () => {
	const source: ServerSource = {
		id: 'source-unit',
		provider: 'caldav',
		name: 'Calendar',
		url: 'https://calendar.example/',
		calendars: [{ name: 'Tasks', url: 'tasks/', components: ['VTODO'] }]
	};
	const data =
		'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTODO\r\nUID:weekly\r\nRRULE:FREQ=WEEKLY\r\nEND:VTODO\r\nEND:VCALENDAR\r\n';

	it('returns the whole stored object for an occurrence and 404 for a missing one', async () => {
		vi.spyOn(DAVClient.prototype, 'propfind').mockResolvedValue([
			{ props: { privileges: 'write-content' } }
		] as unknown as Awaited<ReturnType<DAVClient['propfind']>>);
		const href = 'https://calendar.example/tasks/weekly.ics';
		const fetchObjects = vi
			.spyOn(DAVClient.prototype, 'fetchCalendarObjects')
			.mockImplementation(async (params) =>
				params.objectUrls?.[0] === href
					? [{ url: href, etag: '"v7"', data }]
					: []
			);
		const [calendar] = await listCaldavCalendars(source);
		const result = await fetchCaldavItemSource(
			source,
			encodeItemId({
				calendarId: calendar.id,
				objectRef: { href, uid: 'weekly' },
				recurrenceId: '2026-12-14T09:00:00Z'
			})
		);
		expect(result).toEqual({
			provider: 'caldav',
			contentType: 'text/calendar',
			href,
			etag: '"v7"',
			data
		});
		expect(fetchObjects).toHaveBeenCalledWith(
			expect.objectContaining({ objectUrls: [href], useMultiGet: true })
		);
		await expect(
			fetchCaldavItemSource(
				source,
				encodeItemId({
					calendarId: calendar.id,
					objectRef: { href: `${href}x`, uid: 'gone' },
					recurrenceId: null
				})
			)
		).rejects.toMatchObject({ status: 404 });
	});
});
