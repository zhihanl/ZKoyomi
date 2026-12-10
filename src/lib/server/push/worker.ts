import { Temporal } from 'temporal-polyfill';
import { reminderAnchor, reminderTrigger } from '../../calendar/reminders.js';
import type { Calendar, CalendarItem } from '../../calendar/types.js';
import { deliveryKey, type DeliveryLedger } from './deliveries.js';
import type {
	PushSubscriptionRecord,
	PushSubscriptionRepository
} from './subscriptions.js';
import {
	PushDeliveryError,
	type PushTransport,
	type ReminderNotification
} from './transport.js';
import {
	createLogger,
	describeError,
	elapsed,
	type LogDetails
} from '../log.js';

export const TICK_MS = 60_000;
export const NEAR_WINDOW_MS = 48 * 60 * 60 * 1000;
export const NEAR_REFRESH_MS = 5 * 60 * 1000;
export const FAR_REFRESH_MS = 15 * 60 * 1000;
/** Reminders missed while the server was down are sent only this recently. */
export const STARTUP_GRACE_MS = 10 * 60 * 1000;
/** Items are loaded two days back so sub-day all-day reminders still fire. */
const LOOKBACK_MS = 2 * 24 * 60 * 60 * 1000;
const FAR_MONTHS = 13;

export interface ReminderSnapshot {
	items: CalendarItem[];
	calendars: Calendar[];
}

export interface ReminderWorkerDependencies {
	now?: () => Date;
	subscriptions: Pick<PushSubscriptionRepository, 'list' | 'remove'>;
	ledger: Pick<DeliveryLedger, 'read' | 'commit'>;
	/** Loads events and tasks whose grid placement overlaps the window. */
	load: (
		from: Temporal.Instant,
		to: Temporal.Instant
	) => Promise<ReminderSnapshot>;
	send: PushTransport;
	log?: {
		debug?: (message: string, details?: LogDetails) => void;
		info?: (message: string, details?: LogDetails) => void;
		warn: (message: string, details?: LogDetails) => void;
		error: (message: string, details?: LogDetails) => void;
	};
}

export interface TickResult {
	sent: number;
	skipped: number;
	expired: number;
	failed: number;
}

function anchorInstant(
	item: CalendarItem,
	device: Pick<PushSubscriptionRecord, 'timeZone'>
): Temporal.Instant | null {
	const anchor = reminderAnchor(item);
	if (!anchor) return null;
	return anchor instanceof Temporal.PlainDate
		? anchor.toZonedDateTime(device.timeZone).toInstant()
		: anchor.toInstant();
}

export function formatReminderTime(
	item: CalendarItem,
	device: Pick<PushSubscriptionRecord, 'timeZone'>
): string {
	const anchor = reminderAnchor(item);
	if (!anchor) return '';
	if (anchor instanceof Temporal.PlainDate)
		return new Intl.DateTimeFormat('en-US', {
			weekday: 'short',
			month: 'short',
			day: 'numeric',
			timeZone: 'UTC'
		}).format(new Date(`${anchor.toString()}T12:00:00Z`));
	return new Intl.DateTimeFormat('en-US', {
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
		timeZone: device.timeZone
	})
		.format(new Date(anchor.epochMilliseconds))
		.replace(/\u202f/g, ' ');
}

export function buildReminderNotification(
	item: CalendarItem,
	calendar: Calendar | undefined,
	device: Pick<PushSubscriptionRecord, 'timeZone'>,
	tag: string
): ReminderNotification {
	const anchor = reminderAnchor(item);
	const date =
		anchor instanceof Temporal.PlainDate
			? anchor
			: anchor
				? anchor.withTimeZone(device.timeZone).toPlainDate()
				: null;
	const when = formatReminderTime(item, device);
	const body = [when, calendar?.name].filter(Boolean).join(' · ');
	const label =
		item.kind === 'task' && when ? (item.task?.start ? 'Starts ' : 'Due ') : '';
	return {
		title: item.title || (item.kind === 'task' ? 'Task' : 'Event'),
		body: `${label}${body}`,
		url: date ? `/?date=${date.toString()}` : '/',
		tag
	};
}

function isOpen(item: CalendarItem): boolean {
	return (
		!item.task ||
		(item.task.status !== 'COMPLETED' && item.task.status !== 'CANCELLED')
	);
}

export function createReminderWorker(deps: ReminderWorkerDependencies) {
	const now = deps.now ?? (() => new Date());
	const log = deps.log ?? createLogger('Reminders');
	const debug = log.debug ?? (() => undefined);
	const info = log.info ?? (() => undefined);
	let near: { loadedAt: number; snapshot: ReminderSnapshot } | null = null;
	let far: { loadedAt: number; snapshot: ReminderSnapshot } | null = null;
	let lastTick: Date | null = null;
	let timer: ReturnType<typeof setInterval> | null = null;
	let running: Promise<TickResult> | null = null;

	/** Forces the near window to reload on the next tick, e.g. after a write. */
	function invalidate(): void {
		near = null;
	}

	async function snapshot(current: Date): Promise<ReminderSnapshot> {
		const from = Temporal.Instant.fromEpochMilliseconds(
			current.getTime() - LOOKBACK_MS
		);
		const nearTo = Temporal.Instant.fromEpochMilliseconds(
			current.getTime() + NEAR_WINDOW_MS
		);
		if (!near || current.getTime() - near.loadedAt >= NEAR_REFRESH_MS) {
			const startedAt = Date.now();
			near = {
				loadedAt: current.getTime(),
				snapshot: await deps.load(from, nearTo)
			};
			debug('Reloaded near window', {
				from: from.toString(),
				to: nearTo.toString(),
				items: near.snapshot.items.length,
				duration: elapsed(startedAt)
			});
		}
		if (!far || current.getTime() - far.loadedAt >= FAR_REFRESH_MS) {
			const farTo = from
				.toZonedDateTimeISO('UTC')
				.add({ months: FAR_MONTHS })
				.toInstant();
			const startedAt = Date.now();
			far = {
				loadedAt: current.getTime(),
				snapshot: await deps.load(from, farTo)
			};
			debug('Reloaded far window', {
				from: from.toString(),
				to: farTo.toString(),
				items: far.snapshot.items.length,
				duration: elapsed(startedAt)
			});
		}
		const nearIds = new Set(near.snapshot.items.map((item) => item.id));
		const nearEnd = nearTo.epochMilliseconds;
		const farItems = far.snapshot.items.filter((item) => {
			if (nearIds.has(item.id)) return false;
			const anchor = anchorInstant(item, { timeZone: 'UTC' });
			return anchor !== null && anchor.epochMilliseconds > nearEnd;
		});
		return {
			items: [...near.snapshot.items, ...farItems],
			calendars: near.snapshot.calendars
		};
	}

	async function run(): Promise<TickResult> {
		const current = now();
		const startedAt = Date.now();
		const result: TickResult = { sent: 0, skipped: 0, expired: 0, failed: 0 };
		const devices = await deps.subscriptions.list();
		if (!devices.length) {
			debug('Tick skipped: no registered devices');
			lastTick = current;
			return result;
		}
		const ledger = await deps.ledger.read();
		const since = Math.max(
			lastTick?.getTime() ??
				(ledger.lastTick ? Date.parse(ledger.lastTick) : -Infinity),
			current.getTime() - STARTUP_GRACE_MS
		);
		const { items, calendars } = await snapshot(current);
		const sent: string[] = [];
		const expired = new Set<string>();
		for (const device of devices) {
			for (const item of items) {
				if (!isOpen(item) || device.mutedCalendarIds?.includes(item.calendarId))
					continue;
				for (const reminder of item.reminders ?? []) {
					if (reminder.method !== 'popup') continue;
					const trigger = reminderTrigger(item, reminder.minutes, device);
					if (!trigger) continue;
					const at = trigger.epochMilliseconds;
					if (at <= since || at > current.getTime()) continue;
					const key = deliveryKey({
						itemId: item.id,
						recurrenceId: item.recurrence?.recurrenceId ?? null,
						trigger: trigger.toString(),
						endpoint: device.endpoint
					});
					if (ledger.deliveries[key] || expired.has(device.endpoint)) {
						result.skipped += 1;
						continue;
					}
					const calendar = calendars.find(
						(entry) => entry.id === item.calendarId
					);
					try {
						await deps.send(
							device,
							buildReminderNotification(item, calendar, device, key)
						);
						sent.push(key);
						result.sent += 1;
						info('Sent reminder', {
							item: item.id,
							kind: item.kind,
							trigger: trigger.toString(),
							host: new URL(device.endpoint).host
						});
					} catch (error) {
						const host = new URL(device.endpoint).host;
						if (error instanceof PushDeliveryError && error.expired) {
							expired.add(device.endpoint);
							result.expired += 1;
							log.warn('Removing expired registration', { host });
						} else {
							result.failed += 1;
							log.warn('Delivery failed', { host, ...describeError(error) });
						}
					}
				}
			}
		}
		for (const endpoint of expired) await deps.subscriptions.remove(endpoint);
		await deps.ledger.commit(sent, current);
		lastTick = current;
		debug('Tick finished', {
			devices: devices.length,
			items: items.length,
			...result,
			duration: elapsed(startedAt)
		});
		return result;
	}

	function tick(): Promise<TickResult> {
		if (running) return running;
		running = run().finally(() => {
			running = null;
		});
		return running;
	}

	function start(): void {
		if (timer) return;
		info('Worker started', { tickMs: TICK_MS });
		void tick().catch((error: unknown) => {
			log.error('Initial scan failed', describeError(error));
		});
		timer = setInterval(() => {
			void tick().catch((error: unknown) => {
				log.error('Scan failed', describeError(error));
			});
		}, TICK_MS);
		timer.unref?.();
	}

	function stop(): void {
		if (timer) {
			clearInterval(timer);
			info('Worker stopped');
		}
		timer = null;
	}

	return { tick, start, stop, invalidate };
}

export type ReminderWorker = ReturnType<typeof createReminderWorker>;
