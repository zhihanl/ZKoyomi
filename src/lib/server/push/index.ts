import { Temporal } from 'temporal-polyfill';
import { getCalendarList, getItems, onItemWrite } from '../calendar-service.js';
import { deliveryLedger } from './deliveries.js';
import { vapidKeyRepository } from './keys.js';
import { pushSubscriptionRepository } from './subscriptions.js';
import { HttpError } from '../errors.js';
import { createLogger, describeError } from '../log.js';
import { PushDeliveryError, createWebPushTransport } from './transport.js';
import { createReminderWorker, type ReminderWorker } from './worker.js';

const transport = createWebPushTransport(() => vapidKeyRepository.load());

const log = createLogger('Reminders');

let worker: ReminderWorker | null = null;
let unsubscribe: (() => void) | null = null;

function buildWorker(): ReminderWorker {
	return createReminderWorker({
		subscriptions: pushSubscriptionRepository,
		ledger: deliveryLedger,
		load: async (from: Temporal.Instant, to: Temporal.Instant) => {
			const [items, { calendars }] = await Promise.all([
				getItems(from.toString(), to.toString()),
				getCalendarList()
			]);
			return { items, calendars };
		},
		send: transport
	});
}

export function startReminderWorker(): void {
	if (worker) return;
	worker = buildWorker();
	unsubscribe = onItemWrite(() => worker?.invalidate());
	worker.start();
}

export function stopReminderWorker(): void {
	worker?.stop();
	unsubscribe?.();
	worker = null;
	unsubscribe = null;
}

/** Lets a registration change schedule a prompt rescan. */
export function rescanReminders(): Promise<unknown> {
	return worker?.tick() ?? Promise.resolve();
}

/** Pushes a sample reminder to one registered device, dropping it if the push service says it is gone. */
export async function sendTestNotification(endpoint: string): Promise<void> {
	const device = (await pushSubscriptionRepository.list()).find(
		(entry) => entry.endpoint === endpoint
	);
	if (!device)
		throw new HttpError(
			404,
			'This device is not registered for reminder notifications'
		);
	const when = new Intl.DateTimeFormat('en-US', {
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
		timeZone: device.timeZone
	})
		.format(new Date())
		.replace(/\u202f/g, ' ');
	const host = new URL(endpoint).host;
	try {
		await transport(device, {
			title: 'Test reminder',
			body: `${when} · Reminder notifications are working on this device`,
			url: '/',
			tag: `test|${Date.now()}`
		});
		log.info('Sent test notification', { host });
	} catch (error) {
		log.warn('Test notification failed', { host, ...describeError(error) });
		if (error instanceof PushDeliveryError && error.expired) {
			await pushSubscriptionRepository.remove(endpoint);
			throw new HttpError(
				410,
				'The push service no longer accepts this device. Enable notifications again.'
			);
		}
		throw new HttpError(
			502,
			error instanceof Error ? error.message : 'Push delivery failed'
		);
	}
}
