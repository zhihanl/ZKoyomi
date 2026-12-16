import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { DAVClient, type DAVCalendar } from 'tsdav';
import { Temporal } from 'temporal-polyfill';
import ICAL from 'ical.js';
import { decodeItemId } from '#lib/calendar/identity.js';
import {
	createCaldavItem,
	deleteCaldavItem,
	fetchCaldavItems,
	fetchCaldavTasks,
	fetchCaldavSyncSnapshot,
	listCaldavCalendars,
	patchCaldavItem,
	searchCaldavItems,
	testCaldavConnection
} from '#lib/server/providers/caldav/index.js';
import type { Calendar, CalendarItem } from '#lib/calendar/types.js';
import type { ServerSource } from '#lib/server/sources.js';
import { patchCalendarObject } from '#lib/server/ical/write.js';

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
		{ name: 'Calendar', url: 'calendar/', components: ['VEVENT', 'VTODO'] }
	]
};

let events: Calendar;
let client: DAVClient;

async function importCompletedOverride(item: CalendarItem): Promise<void> {
	const locator = decodeItemId(item.id);
	const reference = locator.objectRef;
	if (typeof reference === 'string')
		throw new Error('Expected a CalDAV object reference');
	const [object] = await client.fetchCalendarObjects({
		calendar: { url: new URL('calendar/', source.url).toString() },
		objectUrls: [reference.href],
		useMultiGet: true
	});
	const response = await client.updateObject({
		url: object.url,
		etag: object.etag,
		data: patchCalendarObject(
			String(object.data),
			reference.uid,
			{ scope: 'occurrence', status: 'COMPLETED' },
			locator.recurrenceId
		)
	});
	expect(response.ok).toBe(true);
}

describe.skipIf(!enabled)('Radicale CalDAV integration', () => {
	beforeAll(async () => {
		const calendars = await listCaldavCalendars(source);
		events = calendars.find((calendar) => calendar.name === 'Calendar')!;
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

	it('sync-snapshot loads a consistent Radicale task collection', async () => {
		const created = await createCaldavItem(source, events.id, {
			kind: 'task',
			title: `Sync snapshot ${randomUUID()}`
		});
		try {
			const locator = decodeItemId(created.id);
			if (typeof locator.objectRef === 'string')
				throw new Error('Expected a CalDAV object reference');
			const snapshot = await fetchCaldavSyncSnapshot(source, events.id);
			expect(snapshot).toContainEqual(
				expect.objectContaining({
					url: locator.objectRef.href,
					etag: expect.any(String),
					data: expect.stringContaining(created.title)
				})
			);
		} finally {
			await deleteCaldavItem(source, created.id, created.etag);
		}
	});

	it.each(['event', 'task'] as const)(
		'detaches a %s into an independent resource and isolates later edits and deletion',
		async (kind) => {
			const title = `Detach ${randomUUID()}`;
			const start = Temporal.Now.zonedDateTimeISO('America/New_York')
				.add({ days: 2 })
				.with({
					hour: 9,
					minute: 0,
					second: 0,
					millisecond: 0,
					microsecond: 0,
					nanosecond: 0
				});
			const created = await createCaldavItem(source, events.id, {
				kind,
				title,
				start,
				end: start.add({ hours: 1 }),
				description: 'Preserved details',
				recurrenceRule: { frequency: 'daily' }
			});
			const from = start.subtract({ days: 1 }).toInstant().toString();
			const to = start.add({ days: 4 }).toInstant().toString();
			const read = async () =>
				(await fetchCaldavItems(source, events, from, to)).filter((item) =>
					item.title.startsWith(title)
				);
			let independentId: string | undefined;
			let seriesDeleted = false;
			try {
				let original = await read();
				if (kind === 'task') {
					await importCompletedOverride(original[0]);
					original = await read();
					await importCompletedOverride(original[1]);
					original = await read();
				}
				const selected = original[1];
				await expect(
					patchCaldavItem(source, selected.id, {
						scope: 'occurrence',
						etag: '"stale"',
						title: `${title} independent`
					})
				).rejects.toMatchObject({ status: 409 });
				expect(await read()).toHaveLength(4);
				const independent = await patchCaldavItem(source, selected.id, {
					scope: 'occurrence',
					etag: selected.etag,
					title: `${title} independent`
				});
				independentId = independent.id;
				expect(independent.id).not.toBe(selected.id);
				expect(independent.recurrence).toBeNull();
				expect(independent.recurrenceRule).toBeNull();
				expect(independent.start?.toString()).toBe(selected.start?.toString());
				expect(independent.end?.toString()).toBe(selected.end?.toString());
				expect(independent.description).toBe('Preserved details');
				expect(independent.task?.completedAt?.toString()).toBe(
					selected.task?.completedAt?.toString()
				);
				const remaining = (await read()).filter((item) => item.recurrence);
				expect(remaining.map((item) => item.start?.toString())).toEqual(
					[0, 2, 3].map((day) => start.add({ days: day }).toString())
				);
				if (kind === 'task')
					expect(remaining[0].task?.status).toBe('COMPLETED');
				await patchCaldavItem(source, remaining[0].id, {
					scope: 'series',
					etag: remaining[0].etag,
					title: `${title} series`
				});
				const second = await patchCaldavItem(source, independent.id, {
					scope: 'series',
					etag: independent.etag,
					description: 'Independent second edit'
				});
				expect(second.recurrence).toBeNull();
				const fresh = await read();
				expect(
					fresh
						.filter((item) => item.recurrence)
						.every((item) => item.description === 'Preserved details')
				).toBe(true);
				await deleteCaldavItem(
					source,
					created.id,
					fresh.find((item) => item.recurrence)!.etag,
					{ scope: 'series' }
				);
				seriesDeleted = true;
				const [survivor] = await read();
				expect(survivor.id).toBe(independent.id);
				expect(survivor.description).toBe('Independent second edit');
				expect(await read()).toHaveLength(1);
			} finally {
				if (independentId) await deleteCaldavItem(source, independentId);
				if (!seriesDeleted)
					await deleteCaldavItem(source, created.id, undefined, {
						scope: 'series'
					});
			}
		}
	);

	it('lists one mixed-component calendar and reads seeded events and tasks', async () => {
		const calendars = await listCaldavCalendars(source);
		expect(calendars).toHaveLength(1);
		expect(calendars[0].supports).toEqual({
			events: true,
			tasks: true
		});
		expect(calendars[0].capabilities).toMatchObject({
			location: 'read-write',
			description: 'read-write',
			timeZone: 'read-only',
			recurrence: 'read-write',
			reminders: 'read-write',
			availability: 'unsupported',
			visibility: 'unsupported',
			participants: 'unsupported',
			participantNotifications: 'uncontrolled'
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
		expect(calendars.map((calendar) => calendar.name)).toEqual(['Calendar']);
	});

	it('conditionally edits a CalDAV object without dropping DESCRIPTION', async () => {
		const remote: DAVCalendar = {
			url: new URL('calendar/', source.url).toString(),
			components: ['VEVENT', 'VTODO']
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
			await expect(
				patchCaldavItem(source, item.id, {
					scope: 'series',
					etag: item.etag,
					availability: 'free'
				})
			).rejects.toMatchObject({ status: 400 });
			await expect(
				patchCaldavItem(source, item.id, {
					scope: 'series',
					etag: item.etag,
					visibility: 'private'
				})
			).rejects.toMatchObject({ status: 400 });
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
			expect(item.start?.toString()).toBe(start.toString());
		} finally {
			await deleteCaldavItem(source, item.id, item.etag);
		}
	});

	it('rejects event fields unavailable on CalDAV before writing', async () => {
		const start = Temporal.Now.zonedDateTimeISO('UTC').add({ hours: 48 });
		await expect(
			createCaldavItem(source, events.id, {
				kind: 'event',
				title: 'Unsupported availability',
				start,
				end: start.add({ hours: 1 }),
				allDay: false,
				availability: 'free'
			})
		).rejects.toMatchObject({ status: 400 });
	});

	it('creates and completes/reopens a provider VTODO', async () => {
		const start = Temporal.Now.zonedDateTimeISO('UTC').add({ hours: 48 });
		const end = start.add({ hours: 1 });
		const item = await createCaldavItem(source, events.id, {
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
							url: new URL('calendar/', source.url).toString(),
							components: ['VEVENT', 'VTODO']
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

	it('creates, lists, schedules and clears an undated VTODO', async () => {
		const now = Temporal.Now.zonedDateTimeISO('UTC');
		const window = {
			from: now.subtract({ days: 2 }).toInstant().toString(),
			to: now.add({ days: 4 }).toInstant().toString()
		};
		const item = await createCaldavItem(source, events.id, {
			kind: 'task',
			title: `Undated ${randomUUID()}`,
			start: null,
			end: null,
			allDay: false
		});
		let etag = item.etag;
		try {
			expect(item.start).toBeNull();
			expect(item.task?.timing).toBe('undated');
			const listed = await fetchCaldavTasks(source, events, window);
			expect(listed.some((task) => task.id === item.id)).toBe(true);

			const start = now.add({ days: 1 }).toPlainDate();
			const scheduled = await patchCaldavItem(source, item.id, {
				scope: 'series',
				etag,
				allDay: true,
				start: start.toString(),
				end: start.add({ days: 1 }).toString()
			});
			etag = scheduled.etag;
			expect(scheduled.start?.toString()).toBe(start.toString());
			expect(scheduled.task?.timing).toBe('date');

			const cleared = await patchCaldavItem(source, item.id, {
				scope: 'series',
				etag,
				start: null,
				end: null
			});
			etag = cleared.etag;
			expect(cleared.start).toBeNull();
			expect(cleared.task?.timing).toBe('undated');
		} finally {
			await deleteCaldavItem(source, item.id, etag);
		}
	});

	it('searches SUMMARY case-insensitively across events and tasks without a time range', async () => {
		const token = randomUUID().slice(0, 8);
		const now = Temporal.Now.zonedDateTimeISO('UTC');
		const oldStart = now.subtract({ years: 3 }).round({ smallestUnit: 'hour' });
		const event = await createCaldavItem(source, events.id, {
			kind: 'event',
			title: `Search ${token.toUpperCase()} event`,
			start: oldStart,
			end: oldStart.add({ hours: 1 })
		});
		const task = await createCaldavItem(source, events.id, {
			kind: 'task',
			title: `search ${token} task`,
			start: null,
			end: null,
			allDay: false
		});
		const series = await createCaldavItem(source, events.id, {
			kind: 'event',
			title: `Search ${token} series`,
			start: now.subtract({ days: 3 }).round({ smallestUnit: 'hour' }),
			end: now
				.subtract({ days: 3 })
				.round({ smallestUnit: 'hour' })
				.add({ hours: 1 }),
			recurrenceRule: { frequency: 'daily' }
		});
		try {
			const found = await searchCaldavItems(
				source,
				events,
				token.toLowerCase(),
				now.toInstant().toString()
			);
			const titles = found.map((item) => item.title).sort();
			expect(titles).toEqual(
				[
					`Search ${token.toUpperCase()} event`,
					`Search ${token} series`,
					`search ${token} task`
				].sort()
			);
			const occurrence = found.find((item) => item.title.endsWith('series'));
			expect(occurrence?.recurrence).not.toBeNull();
			expect(
				Temporal.Instant.compare(
					(occurrence!.start as Temporal.ZonedDateTime).toInstant(),
					now.toInstant()
				)
			).toBeGreaterThanOrEqual(0);
			expect(
				found.filter((item) => item.title.endsWith('series'))
			).toHaveLength(1);
			expect(
				await searchCaldavItems(
					source,
					events,
					`${token}-missing`,
					now.toInstant().toString()
				)
			).toEqual([]);
		} finally {
			await deleteCaldavItem(source, event.id, event.etag);
			await deleteCaldavItem(source, task.id, task.etag);
			await deleteCaldavItem(source, series.id, undefined, { scope: 'series' });
		}
	});

	it.each([false, true])(
		'detaches completed tasks (mixed edits: %s), preserves them after series deletion and reopens them independently',
		async (mixed) => {
			const uid = randomUUID();
			const today = Temporal.Now.plainDateISO('UTC');
			const first = today.subtract({ days: 1 }).toString().replaceAll('-', '');
			const objectUrl = new URL(`calendar/${uid}.ics`, source.url).toString();
			await client.createCalendarObject({
				calendar: { url: new URL('calendar/', source.url).toString() },
				filename: `${uid}.ics`,
				iCalString: `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//ZKoyomi//Test//EN\r\nBEGIN:VTODO\r\nUID:${uid}\r\nDTSTAMP:20260101T000000Z\r\nDTSTART;VALUE=DATE:${first}\r\nDUE;VALUE=DATE:${first}\r\nRRULE:FREQ=DAILY\r\nSUMMARY:Recurring ${uid}\r\nEND:VTODO\r\nEND:VCALENDAR\r\n`
			});

			let independentId: string | undefined;
			let seriesDeleted = false;
			try {
				const window = {
					from: today.subtract({ days: 2 }).toString() + 'T00:00:00Z',
					to: today.add({ days: 4 }).toString() + 'T00:00:00Z'
				};
				const occurrences = (await fetchCaldavTasks(source, events, window))
					.filter((task) => task.title === `Recurring ${uid}`)
					.sort((a, b) => String(a.start).localeCompare(String(b.start)));
				expect(occurrences.length).toBeGreaterThan(2);
				const target = occurrences[1];
				const title = `Recurring ${uid}${mixed ? ' completed' : ''}`;
				const start = mixed ? today.add({ days: 1 }) : target.start;
				const end = mixed ? today.add({ days: 3 }) : target.end;
				const completed = await patchCaldavItem(source, target.id, {
					scope: 'occurrence',
					etag: target.etag,
					status: 'COMPLETED',
					...(mixed
						? {
								title,
								start: start?.toString() ?? null,
								end: end?.toString() ?? null,
								description: 'Completed details'
							}
						: {})
				});
				independentId = completed.id;
				expect(completed.task?.status).toBe('COMPLETED');
				expect(completed.id).not.toBe(target.id);
				expect(completed.recurrence).toBeNull();
				expect(completed.recurrenceRule).toBeNull();
				expect(completed.title).toBe(title);
				expect(completed.start?.toString()).toBe(start?.toString());
				expect(completed.end?.toString()).toBe(end?.toString());
				if (mixed) expect(completed.description).toBe('Completed details');
				expect(completed.task?.completedAt).not.toBeNull();

				const [object] = await client.fetchCalendarObjects({
					calendar: { url: new URL('calendar/', source.url).toString() },
					objectUrls: [objectUrl],
					useMultiGet: true
				});
				expect(String(object.data)).toContain('EXDATE');
				expect(String(object.data)).not.toContain('RECURRENCE-ID');
				expect(String(object.data)).not.toContain('STATUS:COMPLETED');

				const after = (await fetchCaldavTasks(source, events, window)).filter(
					(task) => task.title.startsWith(`Recurring ${uid}`)
				);
				expect(
					after.filter((task) => task.task?.status === 'COMPLETED')
				).toHaveLength(1);
				expect(after.some((task) => task.task?.status === 'NEEDS-ACTION')).toBe(
					true
				);
				const remaining = after.filter((task) => task.recurrence);
				expect(remaining).toHaveLength(occurrences.length - 1);
				expect(remaining.some((task) => task.id === target.id)).toBe(false);
				await patchCaldavItem(source, remaining[0].id, {
					scope: 'series',
					etag: remaining[0].etag,
					title: `Future ${uid}`
				});
				const fresh = await fetchCaldavTasks(source, events, window);
				const history = fresh.find((task) => task.id === completed.id)!;
				expect(history.title).toBe(title);
				expect(history.task?.completedAt?.toString()).toBe(
					completed.task?.completedAt?.toString()
				);
				await deleteCaldavItem(
					source,
					remaining[0].id,
					fresh.find(
						(task) =>
							task.recurrence?.seriesId === remaining[0].recurrence?.seriesId
					)!.etag,
					{ scope: 'series' }
				);
				seriesDeleted = true;
				expect(
					(await fetchCaldavTasks(source, events, window)).some(
						(task) =>
							task.id === completed.id && task.task?.status === 'COMPLETED'
					)
				).toBe(true);
				const reopened = await patchCaldavItem(source, history.id, {
					scope: 'series',
					etag: history.etag,
					status: 'NEEDS-ACTION'
				});
				expect(reopened.id).toBe(completed.id);
				expect(reopened.recurrence).toBeNull();
				expect(reopened.recurrenceRule).toBeNull();
				expect(reopened.task?.status).toBe('NEEDS-ACTION');
			} finally {
				if (independentId) await deleteCaldavItem(source, independentId);
				if (!seriesDeleted) {
					const [object] = await client.fetchCalendarObjects({
						calendar: { url: new URL('calendar/', source.url).toString() },
						objectUrls: [objectUrl],
						useMultiGet: true
					});
					if (object)
						await client.deleteObject({ url: object.url, etag: object.etag });
				}
			}
		}
	);

	it.each(['event', 'task'] as const)(
		'round trips %s recurrence edits with history-preserving deletion and conflicts',
		async (kind) => {
			const title = `Repeat ${randomUUID()}`;
			const date = Temporal.Now.plainDateISO('UTC');
			const item = await createCaldavItem(source, events.id, {
				kind,
				title,
				start: date,
				end: date.add({ days: 1 }),
				recurrenceRule: { frequency: 'daily' }
			});
			let etag = item.etag;
			const from = `${date}T00:00:00Z`;
			const to = `${date.add({ days: 16 })}T00:00:00Z`;
			const read = async () =>
				(await fetchCaldavItems(source, events, from, to)).filter(
					(entry) => entry.title === title
				);
			try {
				expect(await read()).toHaveLength(16);
				const weekly = await patchCaldavItem(source, item.id, {
					scope: 'series',
					etag,
					recurrenceRule: { frequency: 'weekly' }
				});
				etag = weekly.etag;
				expect((await read()).map((entry) => String(entry.start))).toEqual([
					String(date),
					String(date.add({ days: 7 })),
					String(date.add({ days: 14 }))
				]);
				await expect(
					patchCaldavItem(source, item.id, {
						scope: 'series',
						etag: '"stale"',
						title: 'Lost'
					})
				).rejects.toMatchObject({ conflict: true });
				if (kind === 'task') {
					await importCompletedOverride(weekly);
					const completed = (await read()).find(
						(entry) => entry.id === weekly.id
					)!;
					etag = completed.etag;
					await expect(
						patchCaldavItem(source, weekly.id, {
							scope: 'series',
							etag,
							recurrenceRule: null
						})
					).rejects.toThrow('Confirm');
					await expect(
						patchCaldavItem(source, weekly.id, {
							scope: 'series',
							etag: null,
							recurrenceRule: null,
							confirmRecurrenceChange: true
						})
					).rejects.toMatchObject({ conflict: true });
					const open = (await read()).find(
						(entry) => entry.task?.status !== 'COMPLETED'
					)!;
					await deleteCaldavItem(source, open.id, open.etag, {
						scope: 'future'
					});
					const tasks = (
						await fetchCaldavTasks(source, events, { from, to })
					).filter((entry) => entry.title === title);
					expect(tasks).toHaveLength(1);
					expect(tasks[0].task?.completedAt?.toString()).toBe(
						completed.task?.completedAt?.toString()
					);
					etag = tasks[0].etag;
				} else {
					const later = (await read())[1];
					await deleteCaldavItem(source, later.id, later.etag, {
						scope: 'future'
					});
					const remaining = await read();
					expect(remaining.map((entry) => String(entry.start))).toEqual([
						String(date)
					]);
					etag = remaining[0].etag;
				}
			} finally {
				await deleteCaldavItem(source, item.id, etag, { scope: 'series' });
			}
		}
	);
	it.each(['event', 'task'] as const)(
		'round trips timed %s repeats, custom preservation and confirmed removal',
		async (kind) => {
			const title = `Timed repeat ${randomUUID()}`;
			const start = Temporal.Now.zonedDateTimeISO('America/New_York')
				.add({ days: 2 })
				.with({
					hour: 9,
					minute: 0,
					second: 0,
					millisecond: 0,
					microsecond: 0,
					nanosecond: 0
				});
			const item = await createCaldavItem(source, events.id, {
				kind,
				title,
				start,
				end: start.add({ hours: 1 }),
				recurrenceRule: { frequency: 'daily' }
			});
			const from = start.subtract({ days: 1 }).toInstant().toString();
			const to = start.add({ days: 4 }).toInstant().toString();
			const read = async () =>
				(await fetchCaldavItems(source, events, from, to)).filter(
					(entry) => entry.title === title
				);
			try {
				const entries = await read();
				expect(entries.map((entry) => entry.start?.toString())).toEqual(
					Array.from({ length: 4 }, (_, day) =>
						start.add({ days: day }).toString()
					)
				);
				const locator = decodeItemId(item.id);
				if (typeof locator.objectRef === 'string')
					throw new Error('Expected CalDAV object');
				const [remote] = await client.fetchCalendarObjects({
					calendar: { url: new URL('calendar/', source.url).toString() },
					objectUrls: [locator.objectRef.href],
					useMultiGet: true
				});
				const imported = new ICAL.Component(ICAL.parse(String(remote.data)));
				imported
					.getFirstSubcomponent(kind === 'event' ? 'vevent' : 'vtodo')!
					.updatePropertyWithValue(
						'rrule',
						ICAL.Recur.fromString('FREQ=DAILY;COUNT=4')
					);
				const customData = imported.toString();
				expect(customData).toContain('RRULE:FREQ=DAILY;COUNT=4');
				expect(
					(
						await client.updateCalendarObject({
							calendarObject: { ...remote, data: customData }
						})
					).ok
				).toBe(true);
				const [written] = await client.fetchCalendarObjects({
					calendar: { url: new URL('calendar/', source.url).toString() },
					objectUrls: [locator.objectRef.href],
					useMultiGet: true
				});
				expect(String(written.data)).toContain('RRULE:FREQ=DAILY;COUNT=4');
				const custom = (await read())[0];
				expect(custom.recurrenceRule?.custom).toContain('COUNT=4');
				await patchCaldavItem(source, custom.id, {
					scope: 'series',
					etag: custom.etag,
					recurrenceRule: custom.recurrenceRule,
					description: 'Unrelated save'
				});
				const preserved = await read();
				expect(preserved).toHaveLength(4);
				expect(preserved[0].recurrenceRule?.custom).toContain('COUNT=4');
				const later = preserved[1];
				const [originalObject] = await client.fetchCalendarObjects({
					calendar: { url: new URL('calendar/', source.url).toString() },
					objectUrls: [locator.objectRef.href],
					useMultiGet: true
				});
				const importedOverride = patchCalendarObject(
					String(originalObject.data),
					locator.objectRef.uid,
					{
						scope: 'occurrence',
						description: 'Preserve override',
						...(kind === 'task' ? { status: 'COMPLETED' as const } : {})
					},
					later.recurrence!.recurrenceId
				);
				expect(
					(
						await client.updateObject({
							url: originalObject.url,
							data: importedOverride,
							etag: originalObject.etag
						})
					).ok
				).toBe(true);
				const override = (await read())[1];
				const weekly = { frequency: 'weekly' as const };
				await expect(
					patchCaldavItem(source, later.id, {
						scope: 'series',
						etag: override.etag,
						recurrenceRule: weekly
					})
				).rejects.toThrow('Confirm');
				expect((await read())[1].description).toBe('Preserve override');
				const replaced = await patchCaldavItem(source, later.id, {
					scope: 'series',
					etag: override.etag,
					recurrenceRule: weekly,
					confirmRecurrenceChange: true
				});
				expect((await read()).map((entry) => entry.start?.toString())).toEqual([
					start.toString()
				]);
				const single = await patchCaldavItem(source, replaced.id, {
					scope: 'series',
					etag: replaced.etag,
					recurrenceRule: null
				});
				expect(single.recurrence).toBeNull();
				expect(await read()).toHaveLength(1);
			} finally {
				const [fresh] = await read();
				await deleteCaldavItem(source, item.id, fresh?.etag, {
					scope: 'series'
				});
			}
		}
	);
});
