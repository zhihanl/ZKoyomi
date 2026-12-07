import { afterEach, describe, expect, it, vi } from 'vitest';
import { google } from 'googleapis';
import { Temporal } from 'temporal-polyfill';
import { encodeItemId } from '#lib/calendar/identity.js';
import {
	createGoogleItem,
	patchGoogleItem,
	setGoogleClientFactoryForTests,
	listGoogleCalendars,
	fetchGoogleItems,
	resetGoogleForTests,
	invalidateGoogle
} from '#lib/server/providers/google.js';
import type { ServerSource } from '#lib/server/sources.js';

const source: ServerSource = {
	id: 'google-test',
	provider: 'google',
	name: 'Test Google',
	accessToken: 'mock-access-token'
};

afterEach(() => resetGoogleForTests());

describe('Google Calendar adapter', () => {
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

	it('patches a single recurring occurrence by provider instance id', async () => {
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
		const mockedApi = {
			calendarList: {
				list: vi.fn().mockResolvedValue({
					data: { items: [{ id: 'primary', accessRole: 'writer' }] }
				})
			},
			events: {
				instances: vi.fn().mockResolvedValue({ data: { items: [current] } }),
				get: vi.fn().mockResolvedValue({ data: current }),
				patch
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
			title: 'Occurrence changed'
		});
		expect(patch).toHaveBeenCalledWith(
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
