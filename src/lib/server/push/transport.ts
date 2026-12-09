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
		readonly statusCode: number | null,
		/** The push service's short explanation, such as Apple's `BadJwtToken`. */
		readonly reason: string | null = null
	) {
		super(message);
		this.name = 'PushDeliveryError';
	}
	/** The push service no longer knows this subscription. */
	get expired(): boolean {
		return this.statusCode === 404 || this.statusCode === 410;
	}
}

const MAX_REASON_LENGTH = 120;

/** Reduces a push service response body to a short, log-safe reason. */
export function pushFailureReason(body: unknown): string | null {
	if (typeof body !== 'string') return null;
	const text = body.trim();
	if (!text) return null;
	try {
		const parsed: unknown = JSON.parse(text);
		if (parsed && typeof parsed === 'object') {
			const record = parsed as { reason?: unknown; message?: unknown };
			const candidate =
				typeof record.reason === 'string'
					? record.reason
					: typeof record.message === 'string'
						? record.message
						: null;
			return candidate?.trim()
				? candidate.trim().slice(0, MAX_REASON_LENGTH)
				: null;
		}
	} catch {
		// Not JSON; fall through to the plain-text case.
	}
	if (/[\r\n]/.test(text) || text.length > MAX_REASON_LENGTH) return null;
	return text;
}

export function describePushFailure(
	status: number | null,
	reason: string | null
): string {
	if (status === null) return 'Push delivery failed';
	return reason
		? `Push service responded with ${status} (${reason})`
		: `Push service responded with ${status}`;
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
			const failure = error instanceof webPush.WebPushError ? error : null;
			const status = failure?.statusCode ?? null;
			const reason = failure ? pushFailureReason(failure.body) : null;
			throw new PushDeliveryError(
				describePushFailure(status, reason),
				status,
				reason
			);
		}
	};
}
