import { afterEach, describe, expect, it, vi } from 'vitest';
import { google, type calendar_v3 } from 'googleapis';
import { Temporal } from 'temporal-polyfill';
import { encodeItemId } from '#lib/calendar/identity.js';
import {
	createGoogleItem,
	patchGoogleItem,
	setGoogleClientFactoryForTests,
	listGoogleCalendars,
	fetchGoogleItems,
	listGoogleSyncEvents,
	googleSyncCalendarIdentity,
	writeGoogleSyncEvent,
	resetGoogleForTests,
	invalidateGoogle,
	deleteGoogleItem,
	fetchGoogleItemSource,
	searchGoogleItems
} from '#lib/server/providers/google/index.js';
import type { ServerSource } from '#lib/server/sources.js';

const source: ServerSource = {
	id: 'google-test',
	provider: 'google',
	name: 'Test Google',
	accessToken: 'mock-access-token'
};

afterEach(() => resetGoogleForTests());

describe('Google Calendar adapter', () => {
	it('creates mirrored events with markers and falls back to updating an existing ID', async () => {
		const insert = vi
			.fn()
			.mockResolvedValueOnce({ data: {} })
			.mockRejectedValueOnce({ code: 409 });
		const patch = vi.fn().mockResolvedValue({ data: {} });
		const api = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: {
						items: [{ id: 'calendar@example.test', accessRole: 'owner' }]
					}
				})
			},
			events: { insert, patch }
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => api);
		const [calendar] = await listGoogleCalendars(source);
		const write = {
			action: 'create' as const,
			id: 'abcdef123',
			markers: { calendar: 'identity', uid: 'task', occurrence: '' },
			fields: {
				summary: '⬜ Task',
				description: 'Managed',
				location: '',
				start: { date: '2026-12-07' },
				end: { date: '2026-12-08' },
				reminders: {
					useDefault: false,
					overrides: [{ method: 'popup', minutes: 1440 }]
				}
			}
		};
		await writeGoogleSyncEvent(source, calendar.id, write);
		expect(insert.mock.calls[0][0]).toMatchObject({
			calendarId: 'calendar@example.test',
			sendUpdates: 'none',
			requestBody: {
				id: 'abcdef123',
				summary: '⬜ Task',
				status: 'confirmed',
				start: { date: '2026-12-07', dateTime: null, timeZone: null },
				reminders: {
					useDefault: false,
					overrides: [{ method: 'popup', minutes: 1440 }]
				},
				extendedProperties: {
					private: {
						zkoyomiTaskCalendar: 'identity',
						zkoyomiTaskUid: 'task',
						zkoyomiOccurrence: ''
					}
				}
			}
		});
		await writeGoogleSyncEvent(source, calendar.id, write);
		expect(patch).toHaveBeenCalledTimes(1);
		expect(patch.mock.calls[0][0]).toMatchObject({
			eventId: 'abcdef123',
			requestBody: { status: 'confirmed' }
		});
		expect(patch.mock.calls[0][0].requestBody).not.toHaveProperty('id');
	});

	it('recreates a purged event on update, ignores missing deletions, and rejects invalid IDs', async () => {
		const insert = vi.fn().mockResolvedValue({ data: {} });
		const patch = vi.fn().mockRejectedValueOnce({ code: 404 });
		const remove = vi
			.fn()
			.mockRejectedValueOnce({ code: 410 })
			.mockRejectedValueOnce({ code: 500 });
		const api = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: {
						items: [{ id: 'calendar@example.test', accessRole: 'writer' }]
					}
				})
			},
			events: { insert, patch, delete: remove }
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => api);
		const [calendar] = await listGoogleCalendars(source);
		await writeGoogleSyncEvent(source, calendar.id, {
			action: 'update',
			id: 'abcdef123',
			markers: { calendar: 'identity', uid: 'task', occurrence: '' },
			fields: {
				summary: '✅ Task',
				description: 'Managed',
				location: '',
				start: { dateTime: '2026-12-07T09:00:00', timeZone: 'UTC' },
				end: { dateTime: '2026-12-07T10:00:00', timeZone: 'UTC' },
				reminders: { useDefault: false, overrides: [] }
			}
		});
		expect(insert.mock.calls[0][0].requestBody).toMatchObject({
			id: 'abcdef123',
			start: { date: null, dateTime: '2026-12-07T09:00:00', timeZone: 'UTC' },
			reminders: { useDefault: false, overrides: [] }
		});
		await expect(
			writeGoogleSyncEvent(source, calendar.id, {
				action: 'delete',
				id: 'abcdef123'
			})
		).resolves.toBeUndefined();
		await expect(
			writeGoogleSyncEvent(source, calendar.id, {
				action: 'delete',
				id: 'abcdef123'
			})
		).rejects.toBeDefined();
		await expect(
			writeGoogleSyncEvent(source, calendar.id, { action: 'delete', id: 'X' })
		).rejects.toMatchObject({ status: 400 });
	});

	it('discovers calendars across all pages and rejects pagination loops', async () => {
		const list = vi
			.fn()
			.mockResolvedValueOnce({
				data: {
					items: [{ id: 'first', accessRole: 'owner' }],
					nextPageToken: 'next'
				}
			})
			.mockResolvedValueOnce({
				data: { items: [{ id: 'second', accessRole: 'writer' }] }
			});
		const api = { calendarList: { list } } as unknown as ReturnType<
			typeof google.calendar
		>;
		setGoogleClientFactoryForTests(() => api);
		const calendars = await listGoogleCalendars(source);
		expect(
			calendars.map((calendar) =>
				googleSyncCalendarIdentity(source, calendar.id)
			)
		).toEqual(['first', 'second']);
		expect(list).toHaveBeenNthCalledWith(2, { pageToken: 'next' });
		list
			.mockResolvedValueOnce({ data: { nextPageToken: 'loop' } })
			.mockResolvedValueOnce({ data: { nextPageToken: 'loop' } });
		await expect(listGoogleCalendars(source)).rejects.toMatchObject({
			status: 502
		});
	});

	it('only exposes verified writable Google sync identities', async () => {
		const api = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: {
						items: [
							{ id: 'calendar@example.test', accessRole: 'owner' },
							{ id: 'unknown' },
							{ id: 'primary', accessRole: 'writer' }
						]
					}
				})
			}
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => api);
		const [writable, unknown, primary] = await listGoogleCalendars(source);
		expect(googleSyncCalendarIdentity(source, writable.id)).toBe(
			'calendar@example.test'
		);
		expect(() => googleSyncCalendarIdentity(source, unknown.id)).toThrow(
			'not writable'
		);
		expect(() => googleSyncCalendarIdentity(source, primary.id)).toThrow(
			'identity could not be verified'
		);
	});

	it('loads every marked Google sync page including tombstones', async () => {
		const list = vi
			.fn()
			.mockResolvedValueOnce({
				data: {
					items: [
						{ id: 'master', recurrence: ['RRULE:FREQ=DAILY'] },
						{ id: 'exception', recurringEventId: 'master' }
					],
					nextPageToken: 'next'
				}
			})
			.mockResolvedValueOnce({
				data: {
					items: [{ id: 'deleted', status: 'cancelled' }],
					nextSyncToken: 'checkpoint'
				}
			});
		const api = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: {
						items: [{ id: 'calendar@example.test', accessRole: 'writer' }]
					}
				})
			},
			events: { list }
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => api);
		const [calendar] = await listGoogleCalendars(source);
		const events = await listGoogleSyncEvents(source, calendar.id, 'identity');
		expect(events.map((event) => event.id)).toEqual([
			'master',
			'exception',
			'deleted'
		]);
		expect(list).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({
				singleEvents: false,
				showDeleted: true,
				privateExtendedProperty: ['zkoyomiTaskCalendar=identity'],
				pageToken: undefined
			})
		);
		expect(list).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({ pageToken: 'next' })
		);
		expect(list.mock.calls[0][0]).not.toHaveProperty('syncToken');
	});

	it('rejects a partial or looping Google sync listing instead of returning it', async () => {
		const list = vi
			.fn()
			.mockResolvedValueOnce({
				data: { items: [{ id: 'first' }], nextPageToken: 'next' }
			})
			.mockRejectedValueOnce(new Error('page failed'));
		const api = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: {
						items: [{ id: 'calendar@example.test', accessRole: 'writer' }]
					}
				})
			},
			events: { list }
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => api);
		const [calendar] = await listGoogleCalendars(source);
		await expect(
			listGoogleSyncEvents(source, calendar.id, 'identity')
		).rejects.toThrow('Unable to load Google sync data');
		list
			.mockResolvedValueOnce({ data: { nextPageToken: 'loop' } })
			.mockResolvedValueOnce({ data: { nextPageToken: 'loop' } });
		await expect(
			listGoogleSyncEvents(source, calendar.id, 'identity')
		).rejects.toThrow('Google sync listing repeated a page');
	});

	it('accepts a complete empty snapshot but rejects missing completion markers and read-only calendars', async () => {
		const list = vi
			.fn()
			.mockResolvedValueOnce({ data: { nextSyncToken: 'checkpoint' } })
			.mockResolvedValueOnce({ data: {} });
		const api = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: {
						items: [
							{ id: 'writable', accessRole: 'writer' },
							{ id: 'readonly', accessRole: 'reader' },
							{ id: 'unknown' }
						]
					}
				})
			},
			events: { list }
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => api);
		const [writable, readOnly, unknown] = await listGoogleCalendars(source);
		await expect(
			listGoogleSyncEvents(source, writable.id, 'identity')
		).resolves.toEqual([]);
		await expect(
			listGoogleSyncEvents(source, writable.id, 'identity')
		).rejects.toThrow('Google sync listing is incomplete');
		await expect(
			listGoogleSyncEvents(source, readOnly.id, 'identity')
		).rejects.toMatchObject({ status: 403 });
		await expect(
			listGoogleSyncEvents(source, unknown.id, 'identity')
		).rejects.toMatchObject({ status: 403 });
		expect(list).toHaveBeenCalledTimes(2);
	});

	it('retries a failed sync listing from the first page', async () => {
		const list = vi
			.fn()
			.mockRejectedValueOnce({ code: 410 })
			.mockResolvedValueOnce({
				data: { items: [{ id: 'existing' }], nextSyncToken: 'new-token' }
			});
		const api = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: {
						items: [{ id: 'calendar@example.test', accessRole: 'writer' }]
					}
				})
			},
			events: { list }
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => api);
		const [calendar] = await listGoogleCalendars(source);
		await expect(
			listGoogleSyncEvents(source, calendar.id, 'identity')
		).rejects.toThrow('Unable to load Google sync data');
		await expect(
			listGoogleSyncEvents(source, calendar.id, 'identity')
		).resolves.toMatchObject([{ id: 'existing' }]);
		expect(list.mock.calls[1][0]).not.toHaveProperty('syncToken');
	});

	it('serializes custom recurrence on Google creation and series edits', async () => {
		const backend = recurringGoogle();
		const calendar = (await listGoogleCalendars(source))[0];
		const start = Temporal.ZonedDateTime.from(
			'2026-03-07T09:00:00-05:00[America/New_York]'
		);
		await createGoogleItem(source, calendar.id, {
			kind: 'event',
			title: 'Custom Google',
			start,
			end: start.add({ hours: 1 }),
			recurrenceRule: { frequency: 'daily', until: '2026-03-09' }
		});
		expect(backend.insert.mock.calls[0][0].requestBody.recurrence[0]).toContain(
			'UNTIL=20260310T035959Z'
		);
		const id = encodeItemId({
			calendarId: calendar.id,
			objectRef: 'series',
			recurrenceId: '2026-12-09'
		});
		await patchGoogleItem(source, id, {
			scope: 'series',
			etag: '"instance-v1"',
			seriesEtag: '"master-v1"',
			confirmRecurrenceChange: true,
			recurrenceRule: {
				frequency: 'weekly',
				interval: 2,
				byDay: ['MO', 'WE', 'FR'],
				count: 10
			}
		});
		const recurrence = backend.patch.mock.calls[0][0].requestBody.recurrence[0];
		expect(recurrence).toContain('FREQ=WEEKLY');
		expect(recurrence).toContain('BYDAY=MO,WE,FR');
		expect(recurrence).toContain('INTERVAL=2');
		expect(recurrence).toContain('COUNT=10');
	});
	it('returns the stored event JSON for a series or one of its instances', async () => {
		const backend = recurringGoogle();
		const calendar = (await listGoogleCalendars(source))[0];
		const master = await fetchGoogleItemSource(
			source,
			encodeItemId({
				calendarId: calendar.id,
				objectRef: 'series',
				recurrenceId: null
			})
		);
		expect(master).toMatchObject({
			provider: 'google',
			contentType: 'application/json',
			etag: '"master-v1"'
		});
		expect(JSON.parse(master.data)).toEqual(backend.master);
		const instance = await fetchGoogleItemSource(
			source,
			encodeItemId({
				calendarId: calendar.id,
				objectRef: 'series',
				recurrenceId: '2026-12-09'
			})
		);
		expect(JSON.parse(instance.data)).toEqual(backend.instance);
		backend.get.mockRejectedValueOnce({ code: 404 });
		await expect(
			fetchGoogleItemSource(
				source,
				encodeItemId({
					calendarId: calendar.id,
					objectRef: 'gone',
					recurrenceId: null
				})
			)
		).rejects.toMatchObject({ status: 404 });
	});
	function recurringGoogle() {
		const master: calendar_v3.Schema$Event = {
			id: 'series',
			etag: '"master-v1"',
			recurrence: ['RRULE:FREQ=DAILY;COUNT=5', 'EXDATE;VALUE=DATE:20261208'],
			start: { date: '2026-12-07' },
			end: { date: '2026-12-08' },
			organizer: { self: true }
		};
		const instance: calendar_v3.Schema$Event = {
			id: 'instance',
			recurringEventId: 'series',
			etag: '"instance-v1"',
			originalStartTime: { date: '2026-12-09' },
			start: { date: '2026-12-09' },
			end: { date: '2026-12-10' },
			organizer: { self: true }
		};
		const get = vi
			.fn()
			.mockImplementation(async (params: { eventId: string }) => ({
				data: params.eventId === 'series' ? master : instance
			}));
		const list = vi.fn().mockResolvedValue({ data: { items: [instance] } });
		const patch = vi
			.fn()
			.mockImplementation(
				async (params: { requestBody: Record<string, unknown> }) => ({
					data: { ...master, ...params.requestBody }
				})
			);
		const remove = vi.fn().mockResolvedValue({ data: {} });
		const insert = vi
			.fn()
			.mockImplementation(
				async (params: { requestBody: calendar_v3.Schema$Event }) => ({
					data: { ...params.requestBody, etag: '"copy-v1"' }
				})
			);
		const api = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: { items: [{ id: 'primary', accessRole: 'writer' }] }
				})
			},
			events: {
				get,
				list,
				patch,
				insert,
				delete: remove,
				instances: vi.fn().mockResolvedValue({ data: { items: [instance] } })
			}
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => api);
		return { master, instance, get, list, patch, remove, insert };
	}

	it('converts an all-day series to timed events from a later occurrence without shifting its first date', async () => {
		const backend = recurringGoogle();
		const calendar = (await listGoogleCalendars(source))[0];
		const id = encodeItemId({
			calendarId: calendar.id,
			objectRef: 'series',
			recurrenceId: '2026-12-09'
		});
		await patchGoogleItem(source, id, {
			scope: 'series',
			etag: '"instance-v1"',
			seriesEtag: '"master-v1"',
			start: '2026-12-09T09:00:00-05:00[America/New_York]',
			end: '2026-12-09T09:30:00-05:00[America/New_York]'
		});
		expect(backend.patch.mock.calls[0][0].requestBody).toMatchObject({
			start: { dateTime: '2026-12-07T14:00:00Z', timeZone: 'America/New_York' },
			end: { dateTime: '2026-12-07T14:30:00Z', timeZone: 'America/New_York' },
			recurrence: [
				'RRULE:FREQ=DAILY;COUNT=5',
				'EXDATE;TZID=America/New_York:20261208T090000'
			]
		});
		expect(backend.insert).not.toHaveBeenCalled();
	});

	it('detaches a moved occurrence with its properties and later edits only the independent event', async () => {
		const backend = recurringGoogle();
		Object.assign(backend.instance, {
			summary: 'Original',
			description: 'Keep details',
			start: { date: '2026-12-10' },
			end: { date: '2026-12-11' },
			attendees: [{ email: 'guest@example.test' }],
			extendedProperties: { private: { preserved: 'yes' } }
		});
		const calendar = (await listGoogleCalendars(source))[0];
		const id = encodeItemId({
			calendarId: calendar.id,
			objectRef: 'series',
			recurrenceId: '2026-12-09'
		});
		const detached = await patchGoogleItem(source, id, {
			scope: 'occurrence',
			etag: '"instance-v1"',
			seriesEtag: '"master-v1"',
			title: 'Independent'
		});
		expect(detached.recurrence).toBeNull();
		expect(detached.recurrenceRule).toBeNull();
		expect(detached.start?.toString()).toBe('2026-12-10');
		const body = backend.insert.mock.calls[0][0].requestBody;
		expect(body).toMatchObject({
			summary: 'Independent',
			description: 'Keep details',
			attendees: backend.instance.attendees,
			extendedProperties: backend.instance.extendedProperties
		});
		expect(body).not.toHaveProperty('recurringEventId');
		expect(body).not.toHaveProperty('originalStartTime');
		expect(body).not.toHaveProperty('recurrence');
		expect(backend.remove).toHaveBeenCalledWith(
			expect.objectContaining({ eventId: 'instance' }),
			{ headers: { 'If-Match': '"instance-v1"' } }
		);
		expect(backend.patch).not.toHaveBeenCalled();
		backend.get.mockResolvedValue({
			data: { ...body, etag: '"copy-v1"', organizer: { self: true } }
		});
		await patchGoogleItem(source, detached.id, {
			scope: 'series',
			etag: '"copy-v1"',
			title: 'Second independent edit'
		});
		expect(backend.patch.mock.calls[0][0]).toMatchObject({
			eventId: body.id,
			requestBody: { summary: 'Second independent edit' }
		});
		expect(backend.insert).toHaveBeenCalledTimes(1);
	});

	it('rejects stale detachment before copying and cleans up a copy if instance exclusion conflicts', async () => {
		const backend = recurringGoogle();
		const calendar = (await listGoogleCalendars(source))[0];
		const id = encodeItemId({
			calendarId: calendar.id,
			objectRef: 'series',
			recurrenceId: '2026-12-09'
		});
		await expect(
			patchGoogleItem(source, id, {
				scope: 'occurrence',
				etag: '"instance-v1"',
				seriesEtag: '"old-master"',
				title: 'Independent'
			})
		).rejects.toMatchObject({ status: 409 });
		expect(backend.insert).not.toHaveBeenCalled();
		backend.remove.mockRejectedValueOnce({ code: 412 });
		await expect(
			patchGoogleItem(source, id, {
				scope: 'occurrence',
				etag: '"instance-v1"',
				seriesEtag: '"master-v1"',
				title: 'Independent'
			})
		).rejects.toMatchObject({ status: 409 });
		expect(backend.remove.mock.calls[1]).toEqual([
			expect.objectContaining({
				eventId: backend.insert.mock.calls[0][0].requestBody.id
			}),
			{ headers: { 'If-Match': '"copy-v1"' } }
		]);
		backend.remove
			.mockRejectedValueOnce({ code: 412 })
			.mockRejectedValueOnce({ code: 500 });
		await expect(
			patchGoogleItem(source, id, {
				scope: 'occurrence',
				etag: '"instance-v1"',
				seriesEtag: '"master-v1"',
				title: 'Independent'
			})
		).rejects.toThrow('independent copy could not be removed');
		const cleanupCount = backend.remove.mock.calls.length;
		backend.insert.mockRejectedValueOnce(new Error('Connection interrupted'));
		await expect(
			patchGoogleItem(source, id, {
				scope: 'occurrence',
				etag: '"instance-v1"',
				seriesEtag: '"master-v1"',
				title: 'Independent'
			})
		).rejects.toThrow('Creating the independent copy could not be confirmed');
		expect(backend.remove).toHaveBeenCalledTimes(cleanupCount);
	});

	it('moves a timed moved exception relative to the master across DST and resizes duration', async () => {
		const backend = recurringGoogle();
		Object.assign(backend.master, {
			recurrence: ['RRULE:FREQ=DAILY;COUNT=5'],
			start: {
				dateTime: '2026-03-07T09:00:00-05:00',
				timeZone: 'America/New_York'
			},
			end: {
				dateTime: '2026-03-07T10:00:00-05:00',
				timeZone: 'America/New_York'
			}
		});
		Object.assign(backend.instance, {
			originalStartTime: { dateTime: '2026-03-09T09:00:00-04:00' },
			start: {
				dateTime: '2026-03-10T11:00:00-04:00',
				timeZone: 'America/New_York'
			},
			end: {
				dateTime: '2026-03-10T12:00:00-04:00',
				timeZone: 'America/New_York'
			}
		});
		const calendar = (await listGoogleCalendars(source))[0];
		const id = encodeItemId({
			calendarId: calendar.id,
			objectRef: 'series',
			recurrenceId: '2026-03-09T09:00:00-04:00'
		});
		await patchGoogleItem(source, id, {
			scope: 'series',
			etag: '"instance-v1"',
			seriesEtag: '"master-v1"',
			start: '2026-03-10T12:00:00-04:00[America/New_York]',
			end: '2026-03-10T14:00:00-04:00[America/New_York]'
		});
		expect(backend.patch.mock.calls[0][0].requestBody).toMatchObject({
			start: { dateTime: '2026-03-07T15:00:00Z', timeZone: 'America/New_York' },
			end: { dateTime: '2026-03-07T17:00:00Z', timeZone: 'America/New_York' }
		});
	});

	it('truncates a timed series at its original position and reconciles paginated moved exceptions', async () => {
		const backend = recurringGoogle();
		Object.assign(backend.master, {
			recurrence: ['RRULE:FREQ=DAILY;COUNT=5'],
			start: {
				dateTime: '2026-03-07T09:00:00-05:00',
				timeZone: 'America/New_York'
			},
			end: {
				dateTime: '2026-03-07T10:00:00-05:00',
				timeZone: 'America/New_York'
			}
		});
		Object.assign(backend.instance, {
			originalStartTime: { dateTime: '2026-03-09T09:00:00-04:00' },
			start: {
				dateTime: '2026-03-06T11:00:00-05:00',
				timeZone: 'America/New_York'
			},
			end: {
				dateTime: '2026-03-06T12:00:00-05:00',
				timeZone: 'America/New_York'
			}
		});
		const earlier = {
			...backend.instance,
			id: 'earlier',
			originalStartTime: { dateTime: '2026-03-08T09:00:00-04:00' }
		};
		backend.list
			.mockResolvedValueOnce({
				data: { items: [earlier], nextPageToken: 'next' }
			})
			.mockResolvedValueOnce({ data: { items: [backend.instance] } });
		const calendar = (await listGoogleCalendars(source))[0];
		const id = encodeItemId({
			calendarId: calendar.id,
			objectRef: 'series',
			recurrenceId: '2026-03-09T09:00:00-04:00'
		});
		await deleteGoogleItem(source, id, '"instance-v1"', {
			scope: 'future',
			seriesEtag: '"master-v1"'
		});
		expect(backend.patch.mock.calls[0][0].requestBody).toEqual({
			recurrence: ['RRULE:FREQ=DAILY;COUNT=2']
		});
		expect(backend.list.mock.calls[1][0]).toMatchObject({ pageToken: 'next' });
		expect(backend.remove).toHaveBeenCalledTimes(1);
		expect(backend.remove).toHaveBeenCalledWith(
			expect.objectContaining({ eventId: 'instance' }),
			{ headers: { 'If-Match': '"instance-v1"' } }
		);
	});

	it.each(['occurrence', 'series', 'future'] as const)(
		'rejects stale %s deletion without writing',
		async (scope) => {
			const backend = recurringGoogle();
			const calendar = (await listGoogleCalendars(source))[0];
			const id = encodeItemId({
				calendarId: calendar.id,
				objectRef: 'series',
				recurrenceId: '2026-12-09'
			});
			await expect(
				deleteGoogleItem(
					source,
					id,
					scope === 'occurrence' ? '"stale"' : '"instance-v1"',
					{ scope, seriesEtag: '"stale"' }
				)
			).rejects.toMatchObject({ conflict: true });
			expect(backend.patch).not.toHaveBeenCalled();
			expect(backend.remove).not.toHaveBeenCalled();
		}
	);

	it('binds destructive consent to the loaded master and reports a later 412', async () => {
		const backend = recurringGoogle();
		const calendar = (await listGoogleCalendars(source))[0];
		const id = encodeItemId({
			calendarId: calendar.id,
			objectRef: 'series',
			recurrenceId: '2026-12-09'
		});
		const patch = {
			scope: 'series' as const,
			etag: '"instance-v1"',
			seriesEtag: '"master-v1"',
			recurrenceRule: null
		};
		await expect(patchGoogleItem(source, id, patch)).rejects.toMatchObject({
			affectedOccurrences: expect.arrayContaining(['2026-12-09'])
		});
		expect(backend.patch).not.toHaveBeenCalled();
		backend.master.etag = '"master-v2"';
		await expect(
			patchGoogleItem(source, id, { ...patch, confirmRecurrenceChange: true })
		).rejects.toMatchObject({ conflict: true });
		await expect(
			patchGoogleItem(source, id, { ...patch, seriesEtag: '"master-v2"' })
		).rejects.toMatchObject({ affectedOccurrences: expect.any(Array) });
		backend.patch.mockRejectedValueOnce({ code: 412 });
		await expect(
			patchGoogleItem(source, id, {
				...patch,
				seriesEtag: '"master-v2"',
				confirmRecurrenceChange: true
			})
		).rejects.toMatchObject({ conflict: true });
		expect(backend.remove).not.toHaveBeenCalled();
	});

	it('reports partial future cleanup failure and allows retry using fresh provider versions', async () => {
		const backend = recurringGoogle();
		const calendar = (await listGoogleCalendars(source))[0];
		const id = encodeItemId({
			calendarId: calendar.id,
			objectRef: 'series',
			recurrenceId: '2026-12-09'
		});
		backend.remove.mockRejectedValueOnce({ code: 412 });
		await expect(
			deleteGoogleItem(source, id, '"instance-v1"', {
				scope: 'future',
				seriesEtag: '"master-v1"'
			})
		).rejects.toThrow('series was changed');
		backend.master.etag = '"master-v2"';
		backend.master.recurrence = ['RRULE:FREQ=DAILY;COUNT=2'];
		await deleteGoogleItem(source, id, '"instance-v1"', {
			scope: 'future',
			seriesEtag: '"master-v2"'
		});
		expect(backend.remove).toHaveBeenCalledTimes(2);
		expect(backend.patch.mock.calls[1][1]).toEqual({
			headers: { 'If-Match': '"master-v2"' }
		});
	});

	it('loads master recurrence and versions for expanded instances without clearing custom data', async () => {
		const backend = recurringGoogle();
		const calendar = (await listGoogleCalendars(source))[0];
		const [item] = await fetchGoogleItems(
			source,
			calendar,
			'2026-12-07T00:00:00Z',
			'2026-12-12T00:00:00Z'
		);
		expect(item.seriesEtag).toBe('"master-v1"');
		expect(item.recurrenceRule?.custom).toContain('EXDATE');
		await patchGoogleItem(source, item.id, {
			scope: 'series',
			etag: item.etag,
			seriesEtag: item.seriesEtag,
			title: 'Changed'
		});
		expect(backend.patch).toHaveBeenCalledWith(
			expect.objectContaining({
				eventId: 'series',
				requestBody: { summary: 'Changed' }
			}),
			{ headers: { 'If-Match': '"master-v1"' } }
		);
	});

	it('moves/resizes a later Google occurrence relative to the master and rejects stale master edits', async () => {
		const backend = recurringGoogle();
		const calendar = (await listGoogleCalendars(source))[0];
		const id = encodeItemId({
			calendarId: calendar.id,
			objectRef: 'series',
			recurrenceId: '2026-12-09'
		});
		await patchGoogleItem(source, id, {
			scope: 'series',
			etag: '"instance-v1"',
			seriesEtag: '"master-v1"',
			start: '2026-12-10',
			end: '2026-12-12'
		});
		expect(backend.patch).toHaveBeenCalledWith(
			expect.objectContaining({
				requestBody: {
					start: { date: '2026-12-08' },
					end: { date: '2026-12-10' },
					recurrence: ['RRULE:FREQ=DAILY;COUNT=5', 'EXDATE;VALUE=DATE:20261209']
				}
			}),
			expect.anything()
		);
		backend.master.etag = '"master-v2"';
		await expect(
			patchGoogleItem(source, id, {
				scope: 'series',
				etag: '"instance-v1"',
				seriesEtag: '"master-v1"',
				title: 'Stale'
			})
		).rejects.toMatchObject({ conflict: true });
		expect(backend.patch).toHaveBeenCalledTimes(1);
	});

	it.each(['occurrence', 'series', 'future'] as const)(
		'deletes Google %s with the correct target and version',
		async (scope) => {
			const backend = recurringGoogle();
			const calendar = (await listGoogleCalendars(source))[0];
			const id = encodeItemId({
				calendarId: calendar.id,
				objectRef: 'series',
				recurrenceId: '2026-12-09'
			});
			backend.list.mockResolvedValue({ data: { items: [] } });
			await deleteGoogleItem(source, id, '"instance-v1"', {
				scope,
				seriesEtag: '"master-v1"'
			});
			if (scope === 'future') {
				expect(backend.patch).toHaveBeenCalledWith(
					expect.objectContaining({
						eventId: 'series',
						requestBody: {
							recurrence: [
								'RRULE:FREQ=DAILY;COUNT=2',
								'EXDATE;VALUE=DATE:20261208'
							]
						}
					}),
					{ headers: { 'If-Match': '"master-v1"' } }
				);
				expect(backend.remove).not.toHaveBeenCalled();
			} else
				expect(backend.remove).toHaveBeenCalledWith(
					expect.objectContaining({
						eventId: scope === 'series' ? 'series' : 'instance'
					}),
					{
						headers: {
							'If-Match': scope === 'series' ? '"master-v1"' : '"instance-v1"'
						}
					}
				);
		}
	);
	it('does not restore calendar references from an invalidated in-flight discovery', async () => {
		let resolve!: (value: {
			data: { items: { id: string; summary: string; accessRole: string }[] };
		}) => void;
		const list = vi
			.fn()
			.mockImplementationOnce(
				() =>
					new Promise((done) => {
						resolve = done;
					})
			)
			.mockResolvedValue({ data: { items: [] } });
		const api = google.calendar({ version: 'v3' });
		vi.spyOn(api.calendarList, 'list').mockImplementation(list);
		setGoogleClientFactoryForTests(() => api);
		const pending = listGoogleCalendars(source);
		await vi.waitFor(() => expect(list).toHaveBeenCalledTimes(1));
		invalidateGoogle();
		resolve({
			data: {
				items: [{ id: 'removed', summary: 'Removed', accessRole: 'writer' }]
			}
		});
		const [stale] = await pending;
		await expect(
			fetchGoogleItems(
				source,
				stale,
				'2026-12-07T00:00:00Z',
				'2026-12-08T00:00:00Z'
			)
		).rejects.toThrow(/not found/);
		expect(list).toHaveBeenCalledTimes(2);
	});
	it('lists calendars and fetches single expanded events while dropping cancelled instances', async () => {
		const list = vi.fn().mockResolvedValue({
			data: {
				items: [
					{
						id: 'primary',
						summary: 'Primary',
						backgroundColor: '#112233',
						accessRole: 'writer',
						selected: true
					}
				]
			}
		});
		const eventsList = vi.fn().mockResolvedValue({
			data: {
				items: [
					{
						id: 'event-1',
						summary: 'Visible',
						location: 'Boardroom',
						description: 'Agenda',
						transparency: 'transparent',
						visibility: 'private',
						start: { dateTime: '2026-12-07T09:00:00-07:00' },
						end: { dateTime: '2026-12-07T10:00:00-07:00' },
						etag: '"v1"',
						organizer: { self: true }
					},
					{ id: 'cancelled', status: 'cancelled' }
				]
			}
		});
		const mockedApi = {
			calendarList: { list },
			events: { list: eventsList }
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => mockedApi);
		const calendars = await listGoogleCalendars(source);
		const items = await fetchGoogleItems(
			source,
			calendars[0],
			'2026-12-07T00:00:00Z',
			'2026-12-08T00:00:00Z'
		);
		expect(calendars[0].supports).toEqual({ events: true, tasks: false });
		expect(calendars[0].capabilities).toMatchObject({
			location: 'read-write',
			description: 'read-write',
			timeZone: 'read-write',
			recurrence: 'read-write',
			reminders: 'read-write',
			availability: 'read-write',
			visibility: 'read-write',
			participants: 'read-write',
			participantNotifications: 'controllable'
		});
		expect(items).toHaveLength(1);
		expect(items[0].title).toBe('Visible');
		expect(items[0].location).toBe('Boardroom');
		expect(items[0].description).toBe('Agenda');
		expect(items[0].availability).toBe('free');
		expect(items[0].visibility).toBe('private');
		expect(items[0].readOnly).toBe(false);
		expect(eventsList).toHaveBeenCalledWith(
			expect.objectContaining({ singleEvents: true, showDeleted: true })
		);
	});

	it('searches titles and collapses series to their next or last instance', async () => {
		const list = vi.fn().mockResolvedValue({
			data: {
				items: [{ id: 'primary', summary: 'Primary', accessRole: 'writer' }]
			}
		});
		const eventsList = vi
			.fn()
			.mockResolvedValueOnce({
				data: {
					items: [
						{
							id: 'single',
							summary: 'Dental checkup',
							start: { dateTime: '2020-01-01T09:00:00Z' },
							end: { dateTime: '2020-01-01T10:00:00Z' }
						},
						{
							id: 'ongoing',
							summary: 'Dental floss',
							recurrence: ['RRULE:FREQ=DAILY'],
							etag: '"master"',
							start: { dateTime: '2026-12-01T09:00:00Z' },
							end: { dateTime: '2026-12-01T10:00:00Z' }
						},
						{
							id: 'ended',
							summary: 'Dental course',
							recurrence: ['RRULE:FREQ=WEEKLY;COUNT=2'],
							start: { dateTime: '2026-11-01T09:00:00Z' },
							end: { dateTime: '2026-11-01T10:00:00Z' }
						},
						{ id: 'gone', status: 'cancelled' }
					],
					nextPageToken: 'page-2'
				}
			})
			.mockResolvedValueOnce({ data: { items: [] } });
		const instance = (id: string, recurringEventId: string, start: string) => ({
			id,
			recurringEventId,
			summary:
				recurringEventId === 'ongoing' ? 'Dental floss' : 'Dental course',
			originalStartTime: { dateTime: start },
			start: { dateTime: start },
			end: { dateTime: start.replace('T09', 'T10') }
		});
		const instances = vi.fn().mockImplementation(({ eventId, timeMin }) => {
			if (eventId === 'ongoing')
				return Promise.resolve({
					data: {
						items: [instance('ongoing_1', 'ongoing', '2026-12-08T09:00:00Z')]
					}
				});
			if (timeMin) return Promise.resolve({ data: { items: [] } });
			return Promise.resolve({
				data: {
					items: [
						instance('ended_1', 'ended', '2026-11-01T09:00:00Z'),
						instance('ended_2', 'ended', '2026-11-08T09:00:00Z')
					]
				}
			});
		});
		setGoogleClientFactoryForTests(
			() =>
				({
					calendarList: { list },
					events: { list: eventsList, instances }
				}) as unknown as ReturnType<typeof google.calendar>
		);
		const [calendar] = await listGoogleCalendars(source);
		const items = await searchGoogleItems(
			source,
			calendar,
			'dental',
			'2026-12-07T12:00:00Z'
		);
		expect(items.map((item) => [item.title, item.start?.toString()])).toEqual([
			['Dental checkup', '2020-01-01T09:00:00+00:00[UTC]'],
			['Dental floss', '2026-12-08T09:00:00+00:00[UTC]'],
			['Dental course', '2026-11-08T09:00:00+00:00[UTC]']
		]);
		expect(items[1].recurrence?.seriesId).toBeDefined();
		expect(items[1].seriesEtag).toBe('"master"');
		expect(items[1].recurrenceRule).toMatchObject({ frequency: 'daily' });
		expect(eventsList).toHaveBeenCalledTimes(2);
		expect(eventsList).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({ q: 'dental', singleEvents: false })
		);
		expect(eventsList).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({ pageToken: 'page-2' })
		);
		expect(instances).toHaveBeenCalledWith(
			expect.objectContaining({
				eventId: 'ongoing',
				timeMin: '2026-12-07T12:00:00Z',
				maxResults: 1
			})
		);
		expect(instances).toHaveBeenCalledWith(
			expect.objectContaining({
				eventId: 'ended',
				timeMax: '2026-12-07T12:00:00Z'
			})
		);
	});

	it('marks reader calendars read-only', async () => {
		const list = vi.fn().mockResolvedValue({
			data: {
				items: [{ id: 'shared', summary: 'Shared', accessRole: 'reader' }]
			}
		});
		setGoogleClientFactoryForTests(
			() =>
				({
					calendarList: { list }
				}) as unknown as ReturnType<typeof google.calendar>
		);
		const calendar = (await listGoogleCalendars(source))[0];
		expect(calendar.readOnly).toBe(true);
		const id = encodeItemId({
			calendarId: calendar.id,
			objectRef: 'event-1',
			recurrenceId: null
		});
		await expect(
			patchGoogleItem(source, id, {
				scope: 'series',
				etag: null,
				title: 'Nope'
			})
		).rejects.toMatchObject({ status: 403 });
	});

	it('records the signed-in attendee response on an invitation it cannot edit', async () => {
		const current = {
			id: 'invite',
			summary: 'Team offsite',
			start: { dateTime: '2026-12-07T09:00:00-07:00' },
			end: { dateTime: '2026-12-07T10:00:00-07:00' },
			etag: '"v1"',
			organizer: { email: 'boss@example.test' },
			attendees: [
				{
					email: 'boss@example.test',
					organizer: true,
					responseStatus: 'accepted'
				},
				{ email: 'me@example.test', self: true, responseStatus: 'needsAction' },
				{
					email: 'peer@example.test',
					optional: true,
					responseStatus: 'declined'
				}
			]
		};
		const patch = vi.fn().mockImplementation(({ requestBody }) => ({
			data: { ...current, ...requestBody, etag: '"v2"' }
		}));
		const mockedApi = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: {
						items: [{ id: 'primary', summary: 'Primary', accessRole: 'owner' }]
					}
				})
			},
			events: { get: vi.fn().mockResolvedValue({ data: current }), patch }
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => mockedApi);
		const calendar = (await listGoogleCalendars(source))[0];
		const id = encodeItemId({
			calendarId: calendar.id,
			objectRef: 'invite',
			recurrenceId: null
		});
		// Other edits on someone else's event stay forbidden.
		await expect(
			patchGoogleItem(source, id, { scope: 'series', etag: '"v1"', title: 'X' })
		).rejects.toMatchObject({ status: 403 });
		const saved = await patchGoogleItem(source, id, {
			scope: 'series',
			etag: '"v1"',
			responseStatus: 'accepted'
		});
		expect(patch).toHaveBeenCalledWith(
			{
				calendarId: 'primary',
				eventId: 'invite',
				sendUpdates: 'all',
				requestBody: {
					attendees: [
						current.attendees[0],
						{ ...current.attendees[1], responseStatus: 'accepted' },
						current.attendees[2]
					]
				}
			},
			{ headers: { 'If-Match': '"v1"' } }
		);
		expect(saved.readOnly).toBe(true);
		expect(saved.participants).toEqual([
			{
				email: 'boss@example.test',
				optional: false,
				responseStatus: 'accepted'
			},
			{
				email: 'me@example.test',
				optional: false,
				responseStatus: 'accepted',
				self: true
			},
			{
				email: 'peer@example.test',
				optional: true,
				responseStatus: 'declined'
			}
		]);
		// Without a self attendee there is nothing to respond to.
		mockedApi.events.get = vi.fn().mockResolvedValue({
			data: { ...current, attendees: [current.attendees[0]] }
		}) as never;
		await expect(
			patchGoogleItem(source, id, {
				scope: 'series',
				etag: '"v1"',
				responseStatus: 'declined'
			})
		).rejects.toMatchObject({ status: 400 });
	});

	it('conditionally patches a whole series by shifting both endpoints', async () => {
		const current = {
			id: 'series',
			summary: 'Before',
			start: { dateTime: '2026-12-07T09:00:00-07:00' },
			end: { dateTime: '2026-12-07T10:00:00-07:00' },
			etag: '"v1"',
			organizer: { self: true }
		};
		const patch = vi.fn().mockResolvedValue({
			data: {
				...current,
				start: { dateTime: '2026-12-07T10:00:00-07:00' },
				end: { dateTime: '2026-12-07T11:00:00-07:00' },
				transparency: 'transparent',
				visibility: 'private'
			}
		});
		const mockedApi = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: {
						items: [{ id: 'primary', summary: 'Primary', accessRole: 'writer' }]
					}
				})
			},
			events: {
				get: vi.fn().mockResolvedValue({ data: current }),
				patch
			}
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => mockedApi);
		const calendar = (await listGoogleCalendars(source))[0];
		const id = encodeItemId({
			calendarId: calendar.id,
			objectRef: 'series',
			recurrenceId: null
		});
		await patchGoogleItem(source, id, {
			scope: 'series',
			etag: '"v1"',
			start: '2026-12-07T10:00:00-07:00[America/Edmonton]',
			location: null,
			description: 'Revised agenda',
			availability: 'free',
			visibility: 'private'
		});
		expect(patch).toHaveBeenCalledWith(
			expect.objectContaining({
				calendarId: 'primary',
				eventId: 'series',
				sendUpdates: 'none',
				requestBody: {
					start: {
						dateTime: '2026-12-07T17:00:00Z',
						timeZone: 'America/Edmonton'
					},
					end: { dateTime: '2026-12-07T18:00:00.000Z' },
					location: '',
					description: 'Revised agenda',
					transparency: 'transparent',
					visibility: 'private'
				}
			}),
			{ headers: { 'If-Match': '"v1"' } }
		);
	});

	it('detaches a timed recurring occurrence by provider instance id', async () => {
		const recurrenceId = '2026-12-07T09:00:00-07:00';
		const current = {
			id: 'instance',
			recurringEventId: 'series',
			originalStartTime: { dateTime: recurrenceId },
			start: { dateTime: recurrenceId },
			end: { dateTime: '2026-12-07T10:00:00-07:00' },
			etag: '"v2"',
			organizer: { self: true }
		};
		const patch = vi.fn().mockResolvedValue({
			data: { ...current, summary: 'Occurrence changed' }
		});
		const insert = vi
			.fn()
			.mockImplementation(
				async (params: { requestBody: calendar_v3.Schema$Event }) => ({
					data: {
						...params.requestBody,
						etag: '"copy-v1"',
						organizer: { self: true }
					}
				})
			);
		const remove = vi.fn().mockResolvedValue({ data: {} });
		const mockedApi = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: { items: [{ id: 'primary', accessRole: 'writer' }] }
				})
			},
			events: {
				instances: vi.fn().mockResolvedValue({ data: { items: [current] } }),
				get: vi.fn().mockResolvedValue({ data: current }),
				patch,
				insert,
				delete: remove
			}
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => mockedApi);
		const calendar = (await listGoogleCalendars(source))[0];
		const id = encodeItemId({
			calendarId: calendar.id,
			objectRef: 'series',
			recurrenceId
		});
		await patchGoogleItem(source, id, {
			scope: 'occurrence',
			etag: '"v2"',
			seriesEtag: '"v2"',
			title: 'Occurrence changed'
		});
		expect(patch).not.toHaveBeenCalled();
		expect(insert.mock.calls[0][0].requestBody).toMatchObject({
			summary: 'Occurrence changed',
			start: current.start,
			end: current.end
		});
		expect(remove).toHaveBeenCalledWith(
			expect.objectContaining({ eventId: 'instance' }),
			{ headers: { 'If-Match': '"v2"' } }
		);
	});

	it('preserves instants across time-zone changes and leaves all-day dates unchanged', async () => {
		const timed = {
			id: 'zoned',
			summary: 'DST event',
			start: {
				dateTime: '2026-03-08T09:30:00Z',
				timeZone: 'America/Los_Angeles'
			},
			end: {
				dateTime: '2026-03-08T10:30:00Z',
				timeZone: 'America/Los_Angeles'
			},
			etag: '"zone-v1"',
			organizer: { self: true }
		};
		const patch = vi.fn().mockResolvedValue({ data: timed });
		const allDayPatch = vi.fn().mockResolvedValue({
			data: {
				id: 'all-day',
				summary: 'Date',
				start: { date: '2026-03-08' },
				end: { date: '2026-03-09' },
				etag: '"date-v1"',
				organizer: { self: true }
			}
		});
		const mockedApi = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: { items: [{ id: 'primary', accessRole: 'writer' }] }
				})
			},
			events: {
				get: vi
					.fn()
					.mockResolvedValueOnce({ data: timed })
					.mockResolvedValueOnce({
						data: {
							id: 'all-day',
							start: { date: '2026-03-08' },
							end: { date: '2026-03-09' },
							etag: '"date-v1"',
							organizer: { self: true }
						}
					}),
				patch: vi
					.fn()
					.mockImplementation((request, options) =>
						request.eventId === 'zoned'
							? patch(request, options)
							: allDayPatch(request, options)
					)
			}
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => mockedApi);
		const calendar = (await listGoogleCalendars(source))[0];
		await patchGoogleItem(
			source,
			encodeItemId({
				calendarId: calendar.id,
				objectRef: 'zoned',
				recurrenceId: null
			}),
			{ scope: 'series', etag: '"zone-v1"', timeZone: 'America/New_York' }
		);
		expect(patch).toHaveBeenCalledWith(
			expect.objectContaining({
				requestBody: {
					start: {
						dateTime: '2026-03-08T09:30:00Z',
						timeZone: 'America/New_York'
					},
					end: {
						dateTime: '2026-03-08T10:30:00Z',
						timeZone: 'America/New_York'
					}
				}
			}),
			{ headers: { 'If-Match': '"zone-v1"' } }
		);

		await patchGoogleItem(
			source,
			encodeItemId({
				calendarId: calendar.id,
				objectRef: 'all-day',
				recurrenceId: null
			}),
			{
				scope: 'series',
				etag: '"date-v1"',
				start: '2026-03-08',
				end: '2026-03-09',
				timeZone: 'America/New_York'
			}
		);
		expect(allDayPatch).toHaveBeenCalledWith(
			expect.objectContaining({
				requestBody: {
					start: { date: '2026-03-08' },
					end: { date: '2026-03-09' }
				}
			}),
			{ headers: { 'If-Match': '"date-v1"' } }
		);
	});

	it('maps Google precondition failures to conflicts', async () => {
		const current = {
			id: 'conflict',
			start: { dateTime: '2026-12-07T09:00:00Z' },
			end: { dateTime: '2026-12-07T10:00:00Z' },
			etag: '"old"',
			organizer: { self: true }
		};
		const mockedApi = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: { items: [{ id: 'primary', accessRole: 'writer' }] }
				})
			},
			events: {
				get: vi.fn().mockResolvedValue({ data: current }),
				patch: vi.fn().mockRejectedValue({ code: 412 })
			}
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => mockedApi);
		const calendar = (await listGoogleCalendars(source))[0];
		await expect(
			patchGoogleItem(
				source,
				encodeItemId({
					calendarId: calendar.id,
					objectRef: 'conflict',
					recurrenceId: null
				}),
				{ scope: 'series', etag: '"old"', title: 'Stale' }
			)
		).rejects.toMatchObject({ status: 409, conflict: true });
	});

	it('creates Google timed and all-day events from drafts', async () => {
		const insert = vi.fn().mockResolvedValue({
			data: {
				id: 'new-event',
				summary: 'All day',
				start: { date: '2026-12-07' },
				end: { date: '2026-12-08' },
				transparency: 'transparent',
				visibility: 'private',
				etag: '"new"',
				organizer: { self: true }
			}
		});
		setGoogleClientFactoryForTests(
			() =>
				({
					calendarList: {
						list: vi.fn().mockResolvedValue({
							data: {
								items: [{ id: 'primary', accessRole: 'writer' }]
							}
						})
					},
					events: { insert }
				}) as unknown as ReturnType<typeof google.calendar>
		);
		const calendar = (await listGoogleCalendars(source))[0];
		const item = await createGoogleItem(source, calendar.id, {
			kind: 'event',
			title: 'All day',
			location: 'Boardroom',
			description: 'Agenda',
			availability: 'free',
			visibility: 'private',
			start: Temporal.PlainDate.from('2026-12-07'),
			end: Temporal.PlainDate.from('2026-12-08')
		});
		expect(item.allDay).toBe(true);
		expect(insert).toHaveBeenCalledWith(
			expect.objectContaining({
				requestBody: expect.objectContaining({
					start: { date: '2026-12-07' },
					end: { date: '2026-12-08' },
					location: 'Boardroom',
					description: 'Agenda',
					transparency: 'transparent',
					visibility: 'private'
				})
			})
		);
	});

	it('uses a stored Google sync token for incremental refreshes', async () => {
		const initialEvent = {
			id: 'synced',
			summary: 'Before',
			start: { dateTime: '2026-12-07T09:00:00Z' },
			end: { dateTime: '2026-12-07T10:00:00Z' },
			organizer: { self: true }
		};
		const eventsList = vi
			.fn()
			.mockResolvedValueOnce({
				data: { items: [initialEvent], nextSyncToken: 'sync-1' }
			})
			.mockResolvedValueOnce({
				data: {
					items: [{ ...initialEvent, summary: 'After' }],
					nextSyncToken: 'sync-2'
				}
			});
		const mockedApi = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: { items: [{ id: 'primary', accessRole: 'writer' }] }
				})
			},
			events: { list: eventsList }
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => mockedApi);
		const calendar = (await listGoogleCalendars(source))[0];
		const from = '2026-12-07T00:00:00Z';
		const to = '2026-12-08T00:00:00Z';
		await fetchGoogleItems(source, calendar, from, to);
		const refreshed = await fetchGoogleItems(source, calendar, from, to);
		expect(refreshed[0].title).toBe('After');
		expect(eventsList.mock.calls[1][0]).toMatchObject({
			syncToken: 'sync-1',
			singleEvents: true
		});
		expect(eventsList.mock.calls[1][0]).not.toHaveProperty('timeMin');
	});

	it('does not reuse a sync token issued for a different window', async () => {
		const thisWeek = {
			id: 'this-week',
			summary: 'This week',
			start: { dateTime: '2026-12-07T09:00:00Z' },
			end: { dateTime: '2026-12-07T10:00:00Z' },
			organizer: { self: true }
		};
		const nextWeek = {
			id: 'next-week',
			summary: 'Next week',
			start: { dateTime: '2026-12-14T09:00:00Z' },
			end: { dateTime: '2026-12-14T10:00:00Z' },
			organizer: { self: true }
		};
		const eventsList = vi
			.fn()
			.mockResolvedValueOnce({
				data: { items: [thisWeek], nextSyncToken: 'near-1' }
			})
			.mockResolvedValueOnce({
				data: { items: [nextWeek], nextSyncToken: 'far-1' }
			})
			.mockResolvedValueOnce({ data: { items: [], nextSyncToken: 'near-2' } });
		const mockedApi = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: { items: [{ id: 'primary', accessRole: 'writer' }] }
				})
			},
			events: { list: eventsList }
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => mockedApi);
		const calendar = (await listGoogleCalendars(source))[0];
		const near = ['2026-12-07T00:00:00Z', '2026-12-09T00:00:00Z'] as const;
		const far = ['2026-12-14T00:00:00Z', '2026-12-21T00:00:00Z'] as const;
		await fetchGoogleItems(source, calendar, ...near);
		const farItems = await fetchGoogleItems(source, calendar, ...far);
		expect(farItems.map((item) => item.title)).toEqual(['Next week']);
		expect(eventsList.mock.calls[1][0]).toMatchObject({
			timeMin: far[0],
			timeMax: far[1]
		});
		expect(eventsList.mock.calls[1][0]).not.toHaveProperty('syncToken');
		const nearAgain = await fetchGoogleItems(source, calendar, ...near);
		expect(nearAgain.map((item) => item.title)).toEqual(['This week']);
		expect(eventsList.mock.calls[2][0]).toMatchObject({ syncToken: 'near-1' });
	});

	it('follows event pages and keeps the sync token from the last page', async () => {
		const first = {
			id: 'first',
			summary: 'First page',
			start: { dateTime: '2026-12-07T09:00:00Z' },
			end: { dateTime: '2026-12-07T10:00:00Z' },
			organizer: { self: true }
		};
		const second = {
			id: 'second',
			summary: 'Second page',
			start: { dateTime: '2026-12-07T11:00:00Z' },
			end: { dateTime: '2026-12-07T12:00:00Z' },
			organizer: { self: true }
		};
		const eventsList = vi
			.fn()
			.mockResolvedValueOnce({
				data: { items: [first], nextPageToken: 'page-2' }
			})
			.mockResolvedValueOnce({
				data: { items: [second], nextSyncToken: 'sync-1' }
			})
			.mockResolvedValueOnce({ data: { items: [], nextSyncToken: 'sync-2' } });
		const mockedApi = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: { items: [{ id: 'primary', accessRole: 'writer' }] }
				})
			},
			events: { list: eventsList }
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => mockedApi);
		const calendar = (await listGoogleCalendars(source))[0];
		const from = '2026-12-07T00:00:00Z';
		const to = '2026-12-08T00:00:00Z';
		const items = await fetchGoogleItems(source, calendar, from, to);
		expect(items.map((item) => item.title).sort()).toEqual([
			'First page',
			'Second page'
		]);
		expect(eventsList.mock.calls[1][0]).toMatchObject({
			pageToken: 'page-2',
			timeMin: from
		});
		const refreshed = await fetchGoogleItems(source, calendar, from, to);
		expect(refreshed).toHaveLength(2);
		expect(eventsList.mock.calls[2][0]).toMatchObject({ syncToken: 'sync-1' });
	});

	it('keeps instances whose recurring master is gone instead of failing the range', async () => {
		const orphan = {
			id: 'gone_20261207T090000Z',
			recurringEventId: 'gone',
			originalStartTime: { dateTime: '2026-12-07T09:00:00Z' },
			summary: 'Orphaned instance',
			start: { dateTime: '2026-12-07T09:00:00Z' },
			end: { dateTime: '2026-12-07T10:00:00Z' },
			organizer: { self: true }
		};
		const standalone = {
			id: 'standalone',
			summary: 'Standalone',
			start: { dateTime: '2026-12-07T11:00:00Z' },
			end: { dateTime: '2026-12-07T12:00:00Z' },
			organizer: { self: true }
		};
		const get = vi.fn().mockRejectedValue({ code: 404 });
		const mockedApi = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: { items: [{ id: 'primary', accessRole: 'writer' }] }
				})
			},
			events: {
				list: vi.fn().mockResolvedValue({
					data: { items: [orphan, standalone], nextSyncToken: 'sync-1' }
				}),
				get
			}
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => mockedApi);
		const calendar = (await listGoogleCalendars(source))[0];
		const items = await fetchGoogleItems(
			source,
			calendar,
			'2026-12-07T00:00:00Z',
			'2026-12-08T00:00:00Z'
		);
		expect(items.map((item) => item.title).sort()).toEqual([
			'Orphaned instance',
			'Standalone'
		]);
		const orphaned = items.find((item) => item.title === 'Orphaned instance')!;
		expect(orphaned.recurrence?.seriesId).toBeDefined();
		expect(orphaned.recurrenceRule).toBeNull();
		expect(get).toHaveBeenCalledWith({
			calendarId: 'primary',
			eventId: 'gone'
		});
	});

	it('still surfaces unexpected errors while loading a recurring master', async () => {
		const instance = {
			id: 'series_20261207T090000Z',
			recurringEventId: 'series',
			originalStartTime: { dateTime: '2026-12-07T09:00:00Z' },
			summary: 'Instance',
			start: { dateTime: '2026-12-07T09:00:00Z' },
			end: { dateTime: '2026-12-07T10:00:00Z' },
			organizer: { self: true }
		};
		const mockedApi = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: { items: [{ id: 'primary', accessRole: 'writer' }] }
				})
			},
			events: {
				list: vi.fn().mockResolvedValue({
					data: { items: [instance], nextSyncToken: 'sync-1' }
				}),
				get: vi.fn().mockRejectedValue({ code: 500 })
			}
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => mockedApi);
		const calendar = (await listGoogleCalendars(source))[0];
		await expect(
			fetchGoogleItems(
				source,
				calendar,
				'2026-12-07T00:00:00Z',
				'2026-12-08T00:00:00Z'
			)
		).rejects.toMatchObject({ status: 502 });
	});

	it('moves an event to another calendar in the same source', async () => {
		const current = {
			id: 'move-me',
			start: { dateTime: '2026-12-07T09:00:00Z' },
			end: { dateTime: '2026-12-07T10:00:00Z' },
			etag: '"move-v1"',
			organizer: { self: true }
		};
		const move = vi.fn().mockResolvedValue({ data: current });
		const get = vi
			.fn()
			.mockResolvedValueOnce({ data: current })
			.mockResolvedValueOnce({ data: current });
		const mockedApi = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: {
						items: [
							{ id: 'primary', summary: 'Primary', accessRole: 'writer' },
							{ id: 'secondary', summary: 'Secondary', accessRole: 'writer' }
						]
					}
				})
			},
			events: { get, move }
		} as unknown as ReturnType<typeof google.calendar>;
		setGoogleClientFactoryForTests(() => mockedApi);
		const calendars = await listGoogleCalendars(source);
		const id = encodeItemId({
			calendarId: calendars[0].id,
			objectRef: 'move-me',
			recurrenceId: null
		});
		const moved = await patchGoogleItem(
			source,
			id,
			{
				scope: 'series',
				etag: '"move-v1"',
				calendarId: calendars[1].id
			},
			calendars[1]
		);
		expect(move).toHaveBeenCalledWith(
			{
				calendarId: 'primary',
				eventId: 'move-me',
				destination: 'secondary',
				sendUpdates: 'none'
			},
			{ headers: { 'If-Match': '"move-v1"' } }
		);
		expect(moved.calendarId).toBe(calendars[1].id);
	});
});
