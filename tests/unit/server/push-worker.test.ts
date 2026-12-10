import { describe, expect, it, vi } from 'vitest';
import { Temporal } from 'temporal-polyfill';
import type { Calendar, CalendarItem } from '#lib/calendar/types.js';
import {
	STARTUP_GRACE_MS,
	buildReminderNotification,
	createReminderWorker,
	type ReminderSnapshot
} from '#lib/server/push/worker.js';
import {
	PushDeliveryError,
	type PushTransport
} from '#lib/server/push/transport.js';
import type { PushSubscriptionRecord } from '#lib/server/push/subscriptions.js';

const calendar: Calendar = {
	id: 'cal',
	sourceId: 'source',
	name: 'Work',
	color: '#123456',
	readOnly: false,
	supports: { events: true, tasks: true },
	visible: true
};

function device(
	endpoint: string,
	timeZone = 'America/Denver',
	allDayReminderTime = '08:00'
): PushSubscriptionRecord {
	return {
		endpoint,
		keys: { p256dh: 'p', auth: 'a' },
		timeZone,
		allDayReminderTime,
		createdAt: '2026-12-01T00:00:00Z',
		lastSeenAt: '2026-12-01T00:00:00Z'
	};
}

function event(
	id: string,
	start: string,
	minutes: number,
	extra: Partial<CalendarItem> = {}
): CalendarItem {
	const startValue = Temporal.ZonedDateTime.from(start);
	return {
		id,
		calendarId: 'cal',
		kind: 'event',
		title: id,
		allDay: false,
		start: startValue,
		end: startValue.add({ hours: 1 }),
		readOnly: false,
		etag: null,
		recurrence: null,
		task: null,
		reminders: [{ method: 'popup', minutes }],
		...extra
	};
}

function allDayTask(
	id: string,
	due: string,
	minutes: number,
	status: 'NEEDS-ACTION' | 'COMPLETED' = 'NEEDS-ACTION'
): CalendarItem {
	const date = Temporal.PlainDate.from(due);
	return {
		id,
		calendarId: 'cal',
		kind: 'task',
		title: id,
		allDay: true,
		start: date,
		end: date.add({ days: 1 }),
		readOnly: false,
		etag: null,
		recurrence: null,
		task: { status, completedAt: null, timing: 'date', start: null, due: date },
		reminders: [{ method: 'popup', minutes }]
	};
}

function harness(options: {
	items: CalendarItem[];
	devices: PushSubscriptionRecord[];
	ledger?: { lastTick: string | null; deliveries: Record<string, string> };
	send?: ReturnType<typeof vi.fn<PushTransport>>;
}) {
	let now = new Date('2026-12-11T20:30:30Z');
	const ledger = {
		version: 1 as const,
		lastTick: options.ledger?.lastTick ?? null,
		deliveries: { ...(options.ledger?.deliveries ?? {}) }
	};
	const devices = [...options.devices];
	const send =
		options.send ?? vi.fn<PushTransport>().mockResolvedValue(undefined);
	const load = vi.fn(async (): Promise<ReminderSnapshot> => ({
		items: options.items,
		calendars: [calendar]
	}));
	const worker = createReminderWorker({
		now: () => now,
		subscriptions: {
			list: async () => devices,
			remove: async (endpoint) => {
				const index = devices.findIndex((entry) => entry.endpoint === endpoint);
				if (index === -1) return false;
				devices.splice(index, 1);
				return true;
			}
		},
		ledger: {
			read: async () => ({ ...ledger, deliveries: { ...ledger.deliveries } }),
			commit: async (keys, tick) => {
				for (const key of keys) ledger.deliveries[key] = tick.toISOString();
				ledger.lastTick = tick.toISOString();
			}
		},
		load,
		send,
		log: { warn: vi.fn(), error: vi.fn() }
	});
	return {
		worker,
		send,
		load,
		ledger,
		devices,
		advance(ms: number) {
			now = new Date(now.getTime() + ms);
		}
	};
}

describe('reminder worker', () => {
	it('applies current device exclusions to cached events and tasks and resumes only future triggers', async () => {
		const first = device('https://push.test/a', 'UTC', '20:31');
		const second = device('https://push.test/b', 'UTC', '20:31');
		const { worker, send, load, advance } = harness({
			items: [
				event('muted-event', '2026-12-11T20:31[UTC]', 0),
				allDayTask('muted-task', '2026-12-11', 0),
				event('other-calendar', '2026-12-11T20:31[UTC]', 0, {
					calendarId: 'other'
				}),
				event('future', '2026-12-11T20:32[UTC]', 0)
			],
			devices: [first, second]
		});
		await worker.tick();
		expect(send).not.toHaveBeenCalled();
		first.mutedCalendarIds = ['cal'];
		advance(60_000);
		expect((await worker.tick()).sent).toBe(4);
		expect(load).toHaveBeenCalledTimes(2);
		expect(
			send.mock.calls.map(([registration, notification]) => [
				registration.endpoint,
				notification.title
			])
		).toEqual([
			[first.endpoint, 'other-calendar'],
			[second.endpoint, 'muted-event'],
			[second.endpoint, 'muted-task'],
			[second.endpoint, 'other-calendar']
		]);
		first.mutedCalendarIds = [];
		advance(60_000);
		expect((await worker.tick()).sent).toBe(2);
		expect(send.mock.calls.slice(4).map(([, value]) => value.title)).toEqual([
			'future',
			'future'
		]);
		expect(load).toHaveBeenCalledTimes(2);
	});

	it('honors stored exclusions on the first scan after restart', async () => {
		const registration = {
			...device('https://push.test/a'),
			mutedCalendarIds: ['cal']
		};
		const { worker, send } = harness({
			items: [event('due', '2026-12-11T14:00[America/Denver]', 30)],
			devices: [registration]
		});
		expect((await worker.tick()).sent).toBe(0);
		expect(send).not.toHaveBeenCalled();
	});

	it('sends due triggers once per device and skips excluded entries', async () => {
		const items = [
			event('due', '2026-12-11T14:00[America/Denver]', 30),
			event('later', '2026-12-11T15:00[America/Denver]', 30),
			event('email', '2026-12-11T14:00[America/Denver]', 30, {
				reminders: [{ method: 'email', minutes: 30 }]
			}),
			allDayTask('done', '2026-12-11', 10, 'COMPLETED')
		];
		const { worker, send, ledger } = harness({
			items,
			devices: [device('https://push.test/a'), device('https://push.test/b')],
			ledger: { lastTick: '2026-12-11T20:29:30Z', deliveries: {} }
		});
		const result = await worker.tick();
		expect(result).toMatchObject({
			sent: 2,
			skipped: 0,
			expired: 0,
			failed: 0
		});
		expect(send).toHaveBeenCalledTimes(2);
		expect(send.mock.calls[0][1]).toMatchObject({
			title: 'due',
			body: 'Fri, Dec 11, 2:00 PM · Work',
			url: '/?date=2026-12-11'
		});
		expect(Object.keys(ledger.deliveries)).toHaveLength(2);
		const again = await worker.tick();
		expect(again.sent).toBe(0);
		expect(send).toHaveBeenCalledTimes(2);
	});

	it('triggers timed tasks from their start, or their due time when there is no start', async () => {
		const start = Temporal.ZonedDateTime.from(
			'2026-12-11T14:00[America/Denver]'
		);
		const due = start.add({ hours: 1 });
		const timedTask = (
			id: string,
			fields: {
				start: Temporal.ZonedDateTime | null;
				due: Temporal.ZonedDateTime;
			},
			minutes: number
		): CalendarItem =>
			event(
				id,
				(fields.start ?? fields.due.subtract({ minutes: 30 })).toString(),
				minutes,
				{
					kind: 'task',
					end: fields.due,
					task: {
						status: 'NEEDS-ACTION',
						completedAt: null,
						timing: fields.start ? 'start-due' : 'due-only',
						start: fields.start,
						due: fields.due
					}
				}
			);
		const items = [
			timedTask('from-start', { start, due }, 30),
			timedTask('from-due', { start: null, due: start }, 30),
			// Counted from the due time this would fire now; from the start it already passed.
			timedTask('earlier', { start, due }, 90)
		];
		const { worker, send } = harness({
			items,
			devices: [device('https://push.test/a')],
			ledger: { lastTick: '2026-12-11T20:29:30Z', deliveries: {} }
		});
		const result = await worker.tick();
		expect(result.sent).toBe(2);
		expect(send.mock.calls.map((call) => call[1])).toMatchObject([
			{ title: 'from-start', body: 'Starts Fri, Dec 11, 2:00 PM · Work' },
			{ title: 'from-due', body: 'Due Fri, Dec 11, 2:00 PM · Work' }
		]);
	});

	it('fires all-day reminders at each device time and day', async () => {
		const items = [
			allDayTask('chore', '2026-12-11', 30),
			allDayTask('ahead', '2026-12-12', 1440)
		];
		const { worker, send } = harness({
			items,
			devices: [
				device('https://push.test/denver', 'America/Denver', '13:30'),
				device('https://push.test/tokyo', 'Asia/Tokyo', '08:00')
			],
			ledger: { lastTick: '2026-12-11T20:29:30Z', deliveries: {} }
		});
		// 20:30Z is 13:30 in Denver on Dec 11: both the same-day and day-before reminders fire there.
		const result = await worker.tick();
		expect(result.sent).toBe(2);
		expect(send.mock.calls.map((call) => call[0].endpoint)).toEqual([
			'https://push.test/denver',
			'https://push.test/denver'
		]);
		expect(send.mock.calls[0][1].body).toBe('Due Fri, Dec 11 · Work');
	});

	it('limits catch-up after a restart to the grace period and honors the ledger', async () => {
		const items = [
			event('old', '2026-12-11T20:00[UTC]', 0),
			event('recent', '2026-12-11T20:25[UTC]', 0),
			event('sent', '2026-12-11T20:28[UTC]', 0)
		];
		const { worker, send } = harness({
			items,
			devices: [device('https://push.test/a')],
			ledger: {
				lastTick: '2026-12-11T19:00:00Z',
				deliveries: {
					[`sent||2026-12-11T20:28:00Z|https://push.test/a`]:
						'2026-12-11T20:28:10Z'
				}
			}
		});
		expect(STARTUP_GRACE_MS).toBe(10 * 60 * 1000);
		const result = await worker.tick();
		expect(result).toMatchObject({ sent: 1, skipped: 1 });
		expect(send).toHaveBeenCalledTimes(1);
		expect(send.mock.calls[0][1].title).toBe('recent');
	});

	it('removes expired registrations and keeps others on transient failures', async () => {
		const items = [event('due', '2026-12-11T14:00[America/Denver]', 30)];
		const send = vi.fn<PushTransport>(async (subscription) => {
			if (subscription.endpoint.endsWith('gone'))
				throw new PushDeliveryError('gone', 410);
			if (subscription.endpoint.endsWith('flaky'))
				throw new PushDeliveryError('busy', 503);
		});
		const { worker, devices, ledger } = harness({
			items,
			devices: [
				device('https://push.test/gone'),
				device('https://push.test/flaky'),
				device('https://push.test/ok')
			],
			ledger: { lastTick: '2026-12-11T20:29:30Z', deliveries: {} },
			send
		});
		const result = await worker.tick();
		expect(result).toMatchObject({ sent: 1, expired: 1, failed: 1 });
		expect(devices.map((entry) => entry.endpoint)).toEqual([
			'https://push.test/flaky',
			'https://push.test/ok'
		]);
		expect(Object.keys(ledger.deliveries)).toHaveLength(1);
	});

	it('does not load provider data when no device is registered', async () => {
		const { worker, load, send } = harness({
			items: [event('due', '2026-12-11T14:00[America/Denver]', 30)],
			devices: []
		});
		await worker.tick();
		expect(load).not.toHaveBeenCalled();
		expect(send).not.toHaveBeenCalled();
	});

	it('reloads the near window after writes and reuses it otherwise', async () => {
		const { worker, load, advance } = harness({
			items: [],
			devices: [device('https://push.test/a')]
		});
		await worker.tick();
		expect(load).toHaveBeenCalledTimes(2);
		advance(60_000);
		await worker.tick();
		expect(load).toHaveBeenCalledTimes(2);
		worker.invalidate();
		advance(60_000);
		await worker.tick();
		expect(load).toHaveBeenCalledTimes(3);
	});

	it('builds payloads with device-zone times and the entry date', () => {
		const payload = buildReminderNotification(
			event('Standup', '2026-12-11T23:30[UTC]', 10),
			calendar,
			{ timeZone: 'Asia/Tokyo' },
			'key'
		);
		expect(payload).toEqual({
			title: 'Standup',
			body: 'Sat, Dec 12, 8:30 AM · Work',
			url: '/?date=2026-12-12',
			tag: 'key'
		});
	});
});
