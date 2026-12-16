import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { calendar_v3 } from 'googleapis';
import { HttpError } from '#lib/server/errors.js';
import { MANAGED_EVENT_NOTE } from '#lib/server/task-sync/fields.js';
import { mirroredEventId } from '#lib/server/task-sync/mirror.js';
import type {
	SyncConnection,
	SyncOperationalState
} from '#lib/server/task-sync/repository.js';
import {
	resetTaskSyncRunnerForTests,
	syncTaskConnection
} from '#lib/server/task-sync/sync-connection.js';

const mocks = vi.hoisted(() => ({
	read: vi.fn(),
	updateState: vi.fn(),
	resolveSyncSelection: vi.fn(),
	getSources: vi.fn(),
	fetchCaldavSyncSnapshot: vi.fn(),
	listGoogleSyncEvents: vi.fn(),
	writeGoogleSyncEvent: vi.fn(),
	invalidate: vi.fn()
}));
vi.mock('#lib/server/task-sync/repository.js', async (importOriginal) => ({
	...(await importOriginal<
		typeof import('#lib/server/task-sync/repository.js')
	>()),
	taskSyncRepository: { read: mocks.read },
	updateConnectionState: mocks.updateState
}));
vi.mock('#lib/server/task-sync/selection.js', () => ({
	resolveSyncSelection: mocks.resolveSyncSelection
}));
vi.mock('#lib/server/sources.js', () => ({
	getSources: mocks.getSources,
	getSourceGeneration: () => 1
}));
vi.mock('#lib/server/cache.js', () => ({
	providerCache: { invalidate: mocks.invalidate }
}));
vi.mock('#lib/server/providers/caldav/index.js', () => ({
	fetchCaldavSyncSnapshot: mocks.fetchCaldavSyncSnapshot
}));
vi.mock('#lib/server/providers/google/index.js', () => ({
	GOOGLE_SYNC_MARKERS: {
		calendar: 'zkoyomiTaskCalendar',
		uid: 'zkoyomiTaskUid',
		occurrence: 'zkoyomiOccurrence'
	},
	listGoogleSyncEvents: mocks.listGoogleSyncEvents,
	writeGoogleSyncEvent: mocks.writeGoogleSyncEvent
}));

type GoogleEvent = calendar_v3.Schema$Event;

const identity = 'a'.repeat(64);
const now = Date.parse('2026-05-01T00:00:00Z');
const connection: SyncConnection = {
	id: 'connection',
	taskCalendarId: 'caldav:tasks:YQ',
	googleCalendarId: 'google:events:Yg',
	taskCalendarIdentity: identity,
	googleCalendarIdentity: 'b'.repeat(64),
	state: { lastSuccessfulSync: null, lastError: null, issues: [] }
};

function task(uid: string, ...lines: string[]) {
	return {
		url: `https://calendar.example/tasks/${uid}.ics`,
		etag: `"${uid}"`,
		data: [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'BEGIN:VTODO',
			`UID:${uid}`,
			...lines,
			'END:VTODO',
			'END:VCALENDAR',
			''
		].join('\r\n')
	};
}

let google: Map<string, GoogleEvent>;
let state: SyncOperationalState;

function eventFor(uid: string): GoogleEvent | undefined {
	return google.get(mirroredEventId(identity, uid, ''));
}

let warn: ReturnType<typeof vi.spyOn>;

const RECONCILE_MINUTES = 15;

beforeEach(() => {
	vi.resetAllMocks();
	resetTaskSyncRunnerForTests();
	warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
	vi.spyOn(console, 'info').mockImplementation(() => undefined);
	google = new Map();
	state = structuredClone(connection.state);
	mocks.read.mockResolvedValue({
		configuration: {
			connections: [structuredClone(connection)],
			reconcileMinutes: RECONCILE_MINUTES
		}
	});
	mocks.updateState.mockImplementation(
		async (
			_repository: unknown,
			_id: string,
			update: (value: SyncOperationalState) => SyncOperationalState
		) => {
			state = update(state);
			return true;
		}
	);
	mocks.resolveSyncSelection.mockResolvedValue({
		taskCalendarIdentity: connection.taskCalendarIdentity,
		googleCalendarIdentity: connection.googleCalendarIdentity
	});
	mocks.getSources.mockResolvedValue([
		{ id: 'tasks', provider: 'caldav', displayTimeZone: 'UTC' },
		{ id: 'events', provider: 'google' }
	]);
	mocks.listGoogleSyncEvents.mockImplementation(async () => [
		...google.values()
	]);
	mocks.writeGoogleSyncEvent.mockImplementation(
		async (
			_source: unknown,
			_calendar: string,
			write:
				| { action: 'delete'; id: string }
				| {
						action: 'create' | 'update';
						id: string;
						markers: { calendar: string; uid: string; occurrence: string };
						fields: GoogleEvent;
				  }
		) => {
			const current = google.get(write.id) ?? { id: write.id };
			if (write.action === 'delete') {
				google.set(write.id, { ...current, status: 'cancelled' });
				return;
			}
			google.set(write.id, {
				...current,
				...write.fields,
				status: 'confirmed',
				extendedProperties: {
					private: {
						zkoyomiTaskCalendar: write.markers.calendar,
						zkoyomiTaskUid: write.markers.uid,
						zkoyomiOccurrence: write.markers.occurrence
					}
				}
			});
		}
	);
});

describe('one-way task mirror runner', () => {
	it('creates prefixed events, reports undated tasks, and is idempotent', async () => {
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task(
				'dated',
				'SUMMARY:Report',
				'DESCRIPTION:Draft',
				'STATUS:IN-PROCESS',
				'DUE;VALUE=DATE:20260601'
			),
			task('undated', 'SUMMARY:Someday')
		]);
		await syncTaskConnection('connection', now);
		expect(eventFor('dated')).toMatchObject({
			summary: '🔄 Report',
			description: `Draft\n\n${MANAGED_EVENT_NOTE}`,
			start: { date: '2026-06-01' },
			end: { date: '2026-06-02' },
			status: 'confirmed'
		});
		expect(eventFor('undated')).toBeUndefined();
		expect(state).toMatchObject({
			lastSuccessfulSync: new Date(now).toISOString(),
			lastError: null,
			issues: [
				{
					type: 'undated',
					taskIds: ['undated'],
					details: [
						{
							taskId: 'undated',
							title: 'Someday',
							reason: 'Task has neither a start nor a due date',
							url: 'https://calendar.example/tasks/undated.ics',
							status: 'NEEDS-ACTION',
							start: 'none',
							due: 'none',
							duration: 'none'
						}
					]
				}
			]
		});
		expect(mocks.invalidate).toHaveBeenCalledTimes(1);
		// Each unsynced task is logged once, when it first appears, with the
		// values that locate it.
		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn.mock.calls[0][0]).toMatch(
			/^\d{4}-\d{2}-\d{2}T[\d:.]+Z WARN {2}\[TaskSync\] caldav:tasks:YQ → google:events:Yg: Task has no schedule: "Someday" \(undated\) — Task has neither a start nor a due date status=NEEDS-ACTION start=none due=none duration=none url=https:\/\/calendar.example\/tasks\/undated.ics$/
		);

		mocks.writeGoogleSyncEvent.mockClear();
		mocks.read.mockResolvedValue({
			configuration: {
				connections: [{ ...structuredClone(connection), state }]
			}
		});
		await syncTaskConnection('connection', now);
		expect(mocks.writeGoogleSyncEvent).not.toHaveBeenCalled();
		expect(warn).toHaveBeenCalledTimes(1);
	});

	it('overwrites Google edits and restores deleted mirrored events', async () => {
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task('edited', 'SUMMARY:Edited', 'DTSTART:20260601T090000Z'),
			task('deleted', 'SUMMARY:Deleted', 'DUE;VALUE=DATE:20260602')
		]);
		await syncTaskConnection('connection', now);
		const edited = eventFor('edited')!;
		google.set(edited.id!, {
			...edited,
			summary: '✅ Edited',
			start: { dateTime: '2026-06-01T15:00:00Z' },
			end: { dateTime: '2026-06-01T16:00:00Z' },
			colorId: '7',
			reminders: {
				useDefault: false,
				overrides: [{ method: 'popup', minutes: 5 }]
			}
		});
		const deleted = eventFor('deleted')!;
		google.set(deleted.id!, { ...deleted, status: 'cancelled' });

		// CalDAV is unchanged, so Google is only re-read once the interval passes.
		await syncTaskConnection('connection', now + 60_000);
		expect(eventFor('edited')!.summary).toBe('✅ Edited');
		await syncTaskConnection('connection', now + RECONCILE_MINUTES * 60_000);
		expect(eventFor('edited')).toMatchObject({
			summary: '⬜ Edited',
			start: { dateTime: '2026-06-01T09:00:00+00:00' },
			end: { dateTime: '2026-06-01T09:30:00+00:00' },
			colorId: '7',
			reminders: { useDefault: false, overrides: [] }
		});
		expect(eventFor('deleted')).toMatchObject({
			status: 'confirmed',
			summary: '⬜ Deleted'
		});
	});

	it('skips Google while CalDAV is unchanged and reconciles on change, interval, or request', async () => {
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task('steady', 'SUMMARY:Steady', 'DUE;VALUE=DATE:20260601')
		]);
		await syncTaskConnection('connection', now);
		expect(mocks.listGoogleSyncEvents).toHaveBeenCalledTimes(1);
		expect(mocks.resolveSyncSelection).toHaveBeenCalledTimes(1);
		const firstSync = state.lastSuccessfulSync;

		// Unchanged CalDAV within the interval: no Google traffic, still a success.
		await syncTaskConnection('connection', now + 60_000);
		await syncTaskConnection('connection', now + 120_000);
		expect(mocks.listGoogleSyncEvents).toHaveBeenCalledTimes(1);
		expect(mocks.writeGoogleSyncEvent).toHaveBeenCalledTimes(1);
		expect(mocks.resolveSyncSelection).toHaveBeenCalledTimes(1);
		expect(state.lastSuccessfulSync).not.toBe(firstSync);
		expect(state.lastError).toBeNull();

		// A manual run always reconciles.
		await syncTaskConnection('connection', now + 180_000, { full: true });
		expect(mocks.listGoogleSyncEvents).toHaveBeenCalledTimes(2);

		// The interval elapsing reconciles.
		await syncTaskConnection(
			'connection',
			now + 180_000 + RECONCILE_MINUTES * 60_000
		);
		expect(mocks.listGoogleSyncEvents).toHaveBeenCalledTimes(3);

		// A CalDAV change reconciles immediately and writes only that event.
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task('steady', 'SUMMARY:Steady again', 'DUE;VALUE=DATE:20260601')
		]);
		await syncTaskConnection('connection', now + 240_000);
		expect(mocks.listGoogleSyncEvents).toHaveBeenCalledTimes(4);
		expect(mocks.writeGoogleSyncEvent).toHaveBeenCalledTimes(2);
		expect(eventFor('steady')!.summary).toBe('⬜ Steady again');
		expect(mocks.resolveSyncSelection).toHaveBeenCalledTimes(1);
	});

	it('honours the configured reconciliation interval', async () => {
		mocks.read.mockResolvedValue({
			configuration: {
				connections: [structuredClone(connection)],
				reconcileMinutes: 2
			}
		});
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task('steady', 'SUMMARY:Steady', 'DUE;VALUE=DATE:20260601')
		]);
		await syncTaskConnection('connection', now);
		await syncTaskConnection('connection', now + 60_000);
		expect(mocks.listGoogleSyncEvents).toHaveBeenCalledTimes(1);
		await syncTaskConnection('connection', now + 120_000);
		expect(mocks.listGoogleSyncEvents).toHaveBeenCalledTimes(2);
	});

	it('deletes the Google event of a cancelled task instead of marking it', async () => {
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task('plan', 'SUMMARY:Plan', 'DUE;VALUE=DATE:20260601')
		]);
		await syncTaskConnection('connection', now);
		expect(eventFor('plan')?.status).toBe('confirmed');
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task(
				'plan',
				'SUMMARY:Plan',
				'DUE;VALUE=DATE:20260601',
				'STATUS:CANCELLED'
			)
		]);
		await syncTaskConnection('connection', now + 60_000);
		expect(eventFor('plan')?.status).toBe('cancelled');
		expect(state.issues).toEqual([]);
		// Reopening the task recreates its event.
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task(
				'plan',
				'SUMMARY:Plan',
				'DUE;VALUE=DATE:20260601',
				'STATUS:NEEDS-ACTION'
			)
		]);
		await syncTaskConnection('connection', now + 120_000);
		expect(eventFor('plan')).toMatchObject({
			status: 'confirmed',
			summary: '⬜ Plan'
		});
	});

	it('mirrors task reminders and updates events when they change', async () => {
		const alarm = (trigger: string) =>
			`BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:${trigger}\r\nDESCRIPTION:Ping\r\nEND:VALARM`;
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task(
				'reminded',
				'SUMMARY:Reminded',
				'DTSTART:20260601T090000Z',
				'DUE:20260601T100000Z',
				alarm('-PT30M')
			)
		]);
		await syncTaskConnection('connection', now);
		expect(eventFor('reminded')?.reminders).toEqual({
			useDefault: false,
			overrides: [{ method: 'popup', minutes: 30 }]
		});

		mocks.writeGoogleSyncEvent.mockClear();
		await syncTaskConnection('connection', now);
		expect(mocks.writeGoogleSyncEvent).not.toHaveBeenCalled();

		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task(
				'reminded',
				'SUMMARY:Reminded',
				'DTSTART:20260601T090000Z',
				'DUE:20260601T100000Z',
				alarm('-PT30M'),
				alarm('-P1D')
			)
		]);
		await syncTaskConnection('connection', now);
		expect(mocks.writeGoogleSyncEvent).toHaveBeenCalledTimes(1);
		expect(mocks.writeGoogleSyncEvent.mock.calls[0][2]).toMatchObject({
			action: 'update',
			fields: {
				summary: '⬜ Reminded',
				reminders: {
					useDefault: false,
					overrides: [
						{ method: 'popup', minutes: 30 },
						{ method: 'popup', minutes: 1440 }
					]
				}
			}
		});
	});

	it('deletes events for removed tasks but ignores copied markers', async () => {
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task('kept', 'DUE;VALUE=DATE:20260601'),
			task('removed', 'DUE;VALUE=DATE:20260601')
		]);
		await syncTaskConnection('connection', now);
		const copy = { ...eventFor('removed')!, id: 'copiedevent' };
		google.set('copiedevent', copy);
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task('kept', 'DUE;VALUE=DATE:20260601')
		]);

		await syncTaskConnection('connection', now);
		expect(eventFor('removed')?.status).toBe('cancelled');
		expect(eventFor('kept')?.status).toBe('confirmed');
		expect(google.get('copiedevent')).toEqual(copy);
	});

	it('keeps events for missing tasks when a resource cannot be parsed', async () => {
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task('missing', 'DUE;VALUE=DATE:20260601')
		]);
		await syncTaskConnection('connection', now);
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			{ url: 'https://calendar.example/tasks/broken.ics', data: 'BROKEN' }
		]);

		await syncTaskConnection('connection', now);
		expect(eventFor('missing')?.status).toBe('confirmed');
		expect(state.issues).toMatchObject([
			{
				type: 'unsupported',
				taskIds: ['https://calendar.example/tasks/broken.ics']
			}
		]);
	});

	it('writes nothing and records health when Google cannot be listed', async () => {
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task('dated', 'DUE;VALUE=DATE:20260601')
		]);
		mocks.listGoogleSyncEvents.mockRejectedValue(
			new HttpError(502, 'Google sync listing is incomplete')
		);
		await expect(syncTaskConnection('connection', now)).rejects.toThrow(
			'incomplete'
		);
		expect(mocks.writeGoogleSyncEvent).not.toHaveBeenCalled();
		expect(state.lastError).toBe('google-unavailable');
	});

	it('records a failed write and converges without duplicates on retry', async () => {
		mocks.fetchCaldavSyncSnapshot.mockResolvedValue([
			task('first', 'DUE;VALUE=DATE:20260601'),
			task('second', 'DUE;VALUE=DATE:20260602')
		]);
		const write = mocks.writeGoogleSyncEvent.getMockImplementation()!;
		mocks.writeGoogleSyncEvent
			.mockImplementationOnce(write)
			.mockRejectedValueOnce(new HttpError(401, 'Reconnect Google'));
		await expect(syncTaskConnection('connection', now)).rejects.toThrow();
		expect(state.lastError).toBe('google-reconnect');
		expect(mocks.invalidate).toHaveBeenCalledTimes(1);

		await syncTaskConnection('connection', now);
		expect(google.size).toBe(2);
		expect(state.lastError).toBeNull();
	});
});
