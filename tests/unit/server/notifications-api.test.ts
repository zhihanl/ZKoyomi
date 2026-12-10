import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../../../src/routes/api/notifications/key/+server.js';
import {
	DELETE,
	POST
} from '../../../src/routes/api/notifications/subscriptions/+server.js';
import { POST as TEST } from '../../../src/routes/api/notifications/test/+server.js';

const mocks = vi.hoisted(() => ({
	load: vi.fn(),
	upsert: vi.fn(),
	remove: vi.fn(),
	rescan: vi.fn(),
	sendTest: vi.fn()
}));
vi.mock('#lib/server/push/keys.js', () => ({
	vapidKeyRepository: { load: mocks.load }
}));
vi.mock('#lib/server/push/subscriptions.js', async (original) => ({
	...(await original<typeof import('#lib/server/push/subscriptions.js')>()),
	pushSubscriptionRepository: { upsert: mocks.upsert, remove: mocks.remove }
}));
vi.mock('#lib/server/push/index.js', () => ({
	rescanReminders: mocks.rescan,
	sendTestNotification: mocks.sendTest
}));

const registration = {
	endpoint: 'https://push.example.test/send/abc',
	keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
	timeZone: 'America/Denver',
	allDayReminderTime: '08:00'
};

function request(
	method: string,
	body: unknown,
	origin = 'http://localhost:5173'
) {
	return {
		request: new Request(
			'http://localhost:5173/api/notifications/subscriptions',
			{
				method,
				headers: { origin, 'content-type': 'application/json' },
				body: JSON.stringify(body)
			}
		)
	} as Parameters<typeof POST>[0];
}

beforeEach(() => {
	vi.resetAllMocks();
	mocks.load.mockResolvedValue({
		publicKey: 'P'.repeat(87),
		privateKey: 'secret-private-key',
		subject: 'mailto:ops@example.test'
	});
	mocks.rescan.mockResolvedValue(undefined);
});

describe('notification API', () => {
	it('exposes only the public VAPID key', async () => {
		const response = await GET({} as Parameters<typeof GET>[0]);
		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body).toEqual({ publicKey: 'P'.repeat(87) });
		expect(JSON.stringify(body)).not.toContain('secret');
		expect(response.headers.get('Cache-Control')).toBe('no-store');
	});

	it('registers a device and triggers a rescan', async () => {
		mocks.upsert.mockResolvedValue({
			...registration,
			createdAt: '2026-12-08T12:00:00.000Z',
			lastSeenAt: '2026-12-08T12:00:00.000Z'
		});
		const response = await POST(request('POST', registration));
		expect(response.status).toBe(201);
		expect(mocks.upsert).toHaveBeenCalledWith({
			...registration,
			mutedCalendarIds: []
		});
		expect(mocks.rescan).toHaveBeenCalled();
		const body = await response.json();
		expect(body).toMatchObject({ endpoint: registration.endpoint });
		expect(body).not.toHaveProperty('keys');
	});

	it('updates and returns muted calendars without exposing keys', async () => {
		const input = { ...registration, mutedCalendarIds: ['work', 'work'] };
		mocks.upsert.mockImplementation(async (value) => ({
			...value,
			createdAt: '2026-12-08T12:00:00.000Z',
			lastSeenAt: '2026-12-08T12:00:00.000Z'
		}));
		const response = await POST(request('POST', input));
		expect(response.status).toBe(201);
		expect(mocks.upsert).toHaveBeenCalledWith({
			...registration,
			mutedCalendarIds: ['work']
		});
		const body = await response.json();
		expect(body.mutedCalendarIds).toEqual(['work']);
		expect(body).not.toHaveProperty('keys');
		for (const mutedCalendarIds of [null, [''], [false]]) {
			expect(
				(await POST(request('POST', { ...registration, mutedCalendarIds })))
					.status
			).toBe(400);
		}
	});

	it('rejects malformed and cross-origin registrations', async () => {
		const malformed = await POST(
			request('POST', { ...registration, keys: { p256dh: 'x', auth: 'y' } })
		);
		expect(malformed.status).toBe(400);
		const crossOrigin = await POST(
			request('POST', registration, 'https://attacker.example')
		);
		expect(crossOrigin.status).toBe(403);
		expect(mocks.upsert).not.toHaveBeenCalled();
	});

	it('sends a test notification to a registered endpoint', async () => {
		mocks.sendTest.mockResolvedValue(undefined);
		const call = (body: unknown, origin?: string) =>
			TEST(
				request('POST', body, origin) as unknown as Parameters<typeof TEST>[0]
			);
		const response = await call({ endpoint: registration.endpoint });
		expect(response.status).toBe(200);
		expect(mocks.sendTest).toHaveBeenCalledWith(registration.endpoint);
		mocks.sendTest.mockRejectedValue(
			new (await import('#lib/server/errors.js')).HttpError(404, 'missing')
		);
		expect((await call({ endpoint: 'https://x.test/' })).status).toBe(404);
		expect(
			(
				await call(
					{ endpoint: registration.endpoint },
					'https://attacker.example'
				)
			).status
		).toBe(403);
		expect((await call({})).status).toBe(400);
	});

	it('removes a registration by endpoint', async () => {
		mocks.remove.mockResolvedValue(true);
		const response = await DELETE(
			request('DELETE', { endpoint: registration.endpoint })
		);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ removed: true });
		expect(mocks.remove).toHaveBeenCalledWith(registration.endpoint);
		const missing = await DELETE(request('DELETE', {}));
		expect(missing.status).toBe(400);
	});
});
