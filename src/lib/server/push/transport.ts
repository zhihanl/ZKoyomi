import webPush from 'web-push';
import type { VapidKeys } from './keys.js';
import type { PushSubscriptionRecord } from './subscriptions.js';

export interface ReminderNotification {
	title: string;
	body: string;
	/** App path opened when the notification is activated. */
	url: string;
	tag: string;
}

export class PushDeliveryError extends Error {
	constructor(
		message: string,
		readonly statusCode: number | null
	) {
		super(message);
		this.name = 'PushDeliveryError';
	}
	/** The push service no longer knows this subscription. */
	get expired(): boolean {
		return this.statusCode === 404 || this.statusCode === 410;
	}
}

export type PushTransport = (
	subscription: Pick<PushSubscriptionRecord, 'endpoint' | 'keys'>,
	payload: ReminderNotification
) => Promise<void>;

/** Sends through Web Push with VAPID; errors carry only the status code. */
export function createWebPushTransport(
	keys: () => Promise<VapidKeys>
): PushTransport {
	return async (subscription, payload) => {
		const vapid = await keys();
		try {
			await webPush.sendNotification(
				{ endpoint: subscription.endpoint, keys: subscription.keys },
				JSON.stringify(payload),
				{
					TTL: 10 * 60,
					urgency: 'high',
					vapidDetails: {
						subject: vapid.subject,
						publicKey: vapid.publicKey,
						privateKey: vapid.privateKey
					}
				}
			);
		} catch (error) {
			const status =
				error instanceof webPush.WebPushError ? error.statusCode : null;
			throw new PushDeliveryError(
				status === null
					? 'Push delivery failed'
					: `Push service responded with ${status}`,
				status
			);
		}
	};
}
