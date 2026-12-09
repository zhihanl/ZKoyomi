import { beforeEach, describe, expect, it, vi } from 'vitest';
import webPush from 'web-push';
import {
	PushDeliveryError,
	createWebPushTransport,
	pushFailureReason
} from '#lib/server/push/transport.js';

const mocks = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('web-push', async (original) => {
	const actual = (await original()) as Record<string, unknown>;
	const defaults = (actual.default ?? actual) as object;
	return {
		...actual,
		default: { ...defaults, sendNotification: mocks.send }
	};
});

const subscription = {
	endpoint: 'https://web.push.apple.com/abc',
	keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }
};
const payload = { title: 't', body: 'b', url: '/', tag: 'tag' };
const keys = {
	publicKey: 'P'.repeat(87),
	privateKey: 'K'.repeat(43),
	subject: 'https://calendar.example.test'
};

function webPushError(status: number, body: string) {
	return new webPush.WebPushError(
		'Received unexpected response code',
		status,
		{},
		body,
		subscription.endpoint
	);
}

beforeEach(() => {
	mocks.send.mockReset();
});

describe('web push transport', () => {
	it('signs with the resolved subject', async () => {
		mocks.send.mockResolvedValue({ statusCode: 201 });
		await createWebPushTransport(async () => keys)(subscription, payload);
		expect(mocks.send).toHaveBeenCalledWith(
			subscription,
			JSON.stringify(payload),
			expect.objectContaining({
				vapidDetails: expect.objectContaining({
					subject: 'https://calendar.example.test'
				})
			})
		);
	});

	it("includes the push service's reason in a rejected delivery", async () => {
		mocks.send.mockRejectedValue(webPushError(403, '{"reason":"BadJwtToken"}'));
		const transport = createWebPushTransport(async () => keys);
		const error = await transport(subscription, payload).catch((e) => e);
		expect(error).toBeInstanceOf(PushDeliveryError);
		expect(error.message).toBe('Push service responded with 403 (BadJwtToken)');
		expect(error.statusCode).toBe(403);
		expect(error.reason).toBe('BadJwtToken');
		expect(error.expired).toBe(false);
	});

	it('still reports gone subscriptions as expired', async () => {
		mocks.send.mockRejectedValue(webPushError(410, ''));
		const transport = createWebPushTransport(async () => keys);
		const error = await transport(subscription, payload).catch((e) => e);
		expect(error.message).toBe('Push service responded with 410');
		expect(error.reason).toBeNull();
		expect(error.expired).toBe(true);
	});

	it('keeps a generic message for non-HTTP failures', async () => {
		mocks.send.mockRejectedValue(new Error('socket hang up'));
		const transport = createWebPushTransport(async () => keys);
		const error = await transport(subscription, payload).catch((e) => e);
		expect(error.message).toBe('Push delivery failed');
		expect(error.statusCode).toBeNull();
		expect(error.expired).toBe(false);
	});
});

describe('pushFailureReason', () => {
	it('extracts a short reason from JSON or a single-line body', () => {
		expect(pushFailureReason('{"reason":"VapidPkHashMismatch"}')).toBe(
			'VapidPkHashMismatch'
		);
		expect(pushFailureReason('{"message":"invalid token"}')).toBe(
			'invalid token'
		);
		expect(pushFailureReason('Forbidden')).toBe('Forbidden');
		expect(pushFailureReason('')).toBeNull();
		expect(pushFailureReason('{"other":1}')).toBeNull();
		expect(pushFailureReason('<html>\n<body>')).toBeNull();
		expect(pushFailureReason('x'.repeat(500))).toBeNull();
		expect(pushFailureReason(undefined)).toBeNull();
	});
});
