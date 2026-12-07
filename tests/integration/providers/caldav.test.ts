import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { DAVClient, type DAVCalendar } from 'tsdav';
import { Temporal } from 'temporal-polyfill';
import {
	createCaldavItem,
	deleteCaldavItem,
	fetchCaldavItems,
	listCaldavCalendars,
	patchCaldavItem,
	testCaldavConnection
} from '#lib/server/providers/caldav.js';
import type { Calendar } from '#lib/calendar/types.js';
import type { ServerSource } from '#lib/server/sources.js';

const enabled = Boolean(process.env.CALDAV_URL);
const source: ServerSource = {
	id: 'radicale-integration',
	provider: 'caldav',
	name: 'Radicale integration',
	url: process.env.CALDAV_URL ?? 'http://localhost:5232/',
	username: 'dev',
	password: 'dev',
	authMethod: 'Basic',
	calendars: [
		{ name: 'Events', url: 'events/', components: ['VEVENT'] },
		{ name: 'Tasks', url: 'tasks/', components: ['VTODO'] }
	]
};

let events: Calendar;
let client: DAVClient;

describe.skipIf(!enabled)('Radicale CalDAV integration', () => {
	beforeAll(async () => {
		const calendars = await listCaldavCalendars(source);
		events = calendars.find((calendar) => calendar.name === 'Events')!;
		client = new DAVClient({
			serverUrl: source.url!,
			credentials: { username: 'dev', password: 'dev' },
			authMethod: 'Basic'
		});
		client.authHeaders = {
			authorization: `Basic ${Buffer.from('dev:dev').toString('base64')}`
		};
		client.account = {
			accountType: 'caldav',
			serverUrl: source.url!,
			credentials: { username: 'dev', password: 'dev' }
		};
	});

	it('lists VEVENT/VTODO calendars and reads seeded occurrences/tasks', async () => {
		const calendars = await listCaldavCalendars(source);
		expect(
			calendars.find((calendar) => calendar.name === 'Events')?.supports
		).toEqual({
			events: true,
			tasks: false
		});

		expect(
			calendars.find((calendar) => calendar.name === 'Tasks')?.supports
		).toEqual({
			events: false,
			tasks: true
		});
		const now = Temporal.Now.instant();
		const items = await Promise.all(
			calendars.map((calendar) =>
				fetchCaldavItems(
					source,
					calendar,
					now.subtract({ hours: 48 }).toString(),
					now.add({ hours: 336 }).toString()
				)
			)
		);
		expect(items.flat().some((item) => item.kind === 'event')).toBe(true);
		expect(items.flat().some((item) => item.kind === 'task')).toBe(true);
	});

	it('tests a draft without changing remote calendars', async () => {
		await expect(testCaldavConnection(source)).resolves.toBeUndefined();
		const calendars = await listCaldavCalendars(source);
		expect(calendars.map((calendar) => calendar.name)).toEqual(
			expect.arrayContaining(['Events', 'Tasks'])
		);
	});

	it('conditionally edits a CalDAV object without dropping DESCRIPTION', async () => {
		const remote: DAVCalendar = {
			url: new URL('events/', source.url).toString(),
			components: ['VEVENT']
		};
		const uid = randomUUID();
		const filename = `${uid}.ics`;
		const start = Temporal.Now.instant().add({ hours: 48 });
		const end = start.add({ hours: 1 });
		const stamp = (value: Temporal.Instant) =>
			value
				.toString({ smallestUnit: 'second' })
				.replaceAll('-', '')
				.replaceAll(':', '');
		const original = [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'PRODID:-//ZKoyomi//Integration//EN',
			'BEGIN:VEVENT',
			`UID:${uid}`,
			`DTSTAMP:${stamp(Temporal.Now.instant())}`,
			`DTSTART:${stamp(start)}`,
			`DTEND:${stamp(end)}`,
			'SUMMARY:Original',
			'DESCRIPTION:Preserve this private detail',
			'END:VEVENT',
			'END:VCALENDAR',
			''
		].join('\r\n');
		const created = await client.createCalendarObject({
			calendar: remote,
			filename,
			iCalString: original
		});
		expect(created.ok).toBe(true);
		const href = new URL(filename, remote.url).toString();
		try {
			const [item] = await fetchCaldavItems(
				source,
				events,
				start.subtract({ hours: 24 }).toString(),
				end.add({ hours: 24 }).toString()
			).then((items) =>
				items.filter((candidate) => candidate.title === 'Original')
			);
			expect(item).toBeDefined();
			const concurrentWrite = await client.updateObject({
				url: href,
				data: original.replace('SUMMARY:Original', 'SUMMARY:External edit')
			});
			expect(concurrentWrite.ok).toBe(true);
			await expect(
				patchCaldavItem(source, item.id, {
					scope: 'series',
					etag: item.etag,
					title: 'Stale update'
				})
			).rejects.toMatchObject({ status: 409, conflict: true });
			const [latest] = await client.fetchCalendarObjects({
				calendar: remote,
				objectUrls: [href],
				useMultiGet: true
			});
			const updated = await patchCaldavItem(source, item.id, {
				scope: 'series',
				etag: latest.etag ?? null,
				title: 'Updated'
			});
			expect(updated.title).toBe('Updated');
			const [stored] = await client.fetchCalendarObjects({
				calendar: remote,
				objectUrls: [href],
				useMultiGet: true
			});
			expect(String(stored.data)).toContain(
				'DESCRIPTION:Preserve this private detail'
			);
			await deleteCaldavItem(source, updated.id, updated.etag);
		} finally {
			try {
				const [remaining] = await client.fetchCalendarObjects({
					calendar: remote,
					objectUrls: [href],
					useMultiGet: true
				});
				if (remaining) {
					await client.deleteObject({
						url: href,
						etag: remaining.etag
					});
				}
			} catch {
				// The integration item is best-effort cleaned up after assertions.
			}
		}
	});

	it('returns newly created events scheduled more than a day in the past', async () => {
		const start = Temporal.Now.zonedDateTimeISO('UTC')
			.subtract({ days: 3 })
			.with({ millisecond: 0, microsecond: 0, nanosecond: 0 });
		const end = start.add({ hours: 2 });
		const item = await createCaldavItem(source, events.id, {
			kind: 'event',
			title: 'Past integration event',
			start,
			end,
			allDay: false
		});
		try {
			expect(item.title).toBe('Past integration event');
			expect(item.start.toString()).toBe(start.toString());
		} finally {
			await deleteCaldavItem(source, item.id, item.etag);
		}
	});

	it('creates and completes/reopens a provider VTODO', async () => {
		const calendars = await listCaldavCalendars(source);
		const tasks = calendars.find((calendar) => calendar.name === 'Tasks')!;
		const start = Temporal.Now.zonedDateTimeISO('UTC').add({ hours: 48 });
		const end = start.add({ hours: 1 });
		const item = await createCaldavItem(source, tasks.id, {
			kind: 'task',
			title: 'Integration task',
			start,
			end,
			allDay: false
		});
		try {
			expect(item.kind).toBe('task');
			expect(item.task?.timing).toBe('start-due');
			const completed = await patchCaldavItem(source, item.id, {
				scope: 'series',
				etag: item.etag,
				status: 'COMPLETED'
			});
			expect(completed.task?.status).toBe('COMPLETED');
			expect(completed.task?.completedAt).not.toBeNull();
			const reopened = await patchCaldavItem(source, item.id, {
				scope: 'series',
				etag: completed.etag,
				status: 'NEEDS-ACTION'
			});
			expect(reopened.task?.status).toBe('NEEDS-ACTION');
			expect(reopened.task?.completedAt).toBeNull();
			await deleteCaldavItem(source, item.id, reopened.etag);
		} finally {
			const locator = (await import('#lib/calendar/identity.js')).decodeItemId(
				item.id
			);
			if (typeof locator.objectRef !== 'string') {
				try {
					const object = await client.fetchCalendarObjects({
						calendar: {
							url: new URL('tasks/', source.url).toString(),
							components: ['VTODO']
						},
						objectUrls: [locator.objectRef.href],
						useMultiGet: true
					});
					if (object[0]) {
						await client.deleteObject({
							url: object[0].url,
							etag: object[0].etag
						});
					}
				} catch {
					// The integration task is best-effort cleaned up on assertion failure.
				}
			}
		}
	});
});
