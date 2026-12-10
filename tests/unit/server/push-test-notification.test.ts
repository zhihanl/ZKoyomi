import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '#lib/server/errors.js';
import { PushDeliveryError } from '#lib/server/push/transport.js';

const mocks = vi.hoisted(() => ({
	send: vi.fn(),
	list: vi.fn(),
	remove: vi.fn()
}));
vi.mock('#lib/server/push/transport.js', async (original) => ({
	...(await original<typeof import('#lib/server/push/transport.js')>()),
	createWebPushTransport: () => mocks.send
}));
vi.mock('#lib/server/push/subscriptions.js', async (original) => ({
	...(await original<typeof import('#lib/server/push/subscriptions.js')>()),
	pushSubscriptionRepository: { list: mocks.list, remove: mocks.remove }
}));
vi.mock('#lib/server/push/keys.js', () => ({
	vapidKeyRepository: { load: vi.fn() }
}));
vi.mock('#lib/server/calendar-service.js', () => ({
	getCalendarList: vi.fn(),
	getItems: vi.fn(),
	onItemWrite: vi.fn(() => () => undefined)
}));

const device = {
	endpoint: 'https://web.push.apple.com/QOZ1secret',
	keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
	timeZone: 'America/Denver',
	allDayReminderTime: '08:00',
	createdAt: '2026-12-08T12:00:00.000Z',
	lastSeenAt: '2026-12-08T12:00:00.000Z'
};

const spyWarn = () => vi.spyOn(console, 'warn').mockImplementation(() => {});
let warn: ReturnType<typeof spyWarn>;
beforeEach(() => {
	vi.resetAllMocks();
	mocks.list.mockResolvedValue([device]);
	mocks.remove.mockResolvedValue(true);
	warn = spyWarn();
});
afterEach(() => {
	warn.mockRestore();
});

describe('sendTestNotification', () => {
	it('delivers sample notifications even when calendars are muted', async () => {
		const { sendTestNotification } = await import('#lib/server/push/index.js');
		mocks.list.mockResolvedValue([{ ...device, mutedCalendarIds: ['cal'] }]);
		mocks.send.mockResolvedValue(undefined);
		await sendTestNotification(device.endpoint);
		expect(mocks.send).toHaveBeenCalledOnce();
		expect(mocks.send.mock.calls[0][0].mutedCalendarIds).toEqual(['cal']);
	});

	it("relays the push service's status and reason without the endpoint", async () => {
		const { sendTestNotification } = await import('#lib/server/push/index.js');
		mocks.send.mockRejectedValue(
			new PushDeliveryError(
				'Push service responded with 403 (BadJwtToken)',
				403,
				'BadJwtToken'
			)
		);
		const error = await sendTestNotification(device.endpoint).catch((e) => e);
		expect(error).toBeInstanceOf(HttpError);
		expect(error.status).toBe(502);
		expect(error.message).toBe('Push service responded with 403 (BadJwtToken)');
		expect(mocks.remove).not.toHaveBeenCalled();
		const line = warn.mock.calls.map((call) => String(call[0])).join('\n');
		expect(line).toContain('Test notification failed');
		expect(line).toContain('host=web.push.apple.com');
		expect(line).toContain('403 (BadJwtToken)');
		expect(line).not.toContain('QOZ1secret');
		expect(line).not.toContain(device.keys.auth);
	});

	it('removes a registration the push service reports as gone', async () => {
		const { sendTestNotification } = await import('#lib/server/push/index.js');
		mocks.send.mockRejectedValue(
			new PushDeliveryError('Push service responded with 410', 410)
		);
		const error = await sendTestNotification(device.endpoint).catch((e) => e);
		expect(error.status).toBe(410);
		expect(mocks.remove).toHaveBeenCalledWith(device.endpoint);
	});
});
