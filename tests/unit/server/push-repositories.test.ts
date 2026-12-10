import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import webPush from 'web-push';
import {
	createPushSubscriptionRepository,
	validateSubscriptionInput
} from '#lib/server/push/subscriptions.js';
import {
	LEDGER_RETENTION_MS,
	createDeliveryLedger,
	deliveryKey
} from '#lib/server/push/deliveries.js';
import {
	PLACEHOLDER_SUBJECT,
	createVapidKeyRepository
} from '#lib/server/push/keys.js';
import type { Logger } from '#lib/server/log.js';

let directory: string;
beforeEach(async () => {
	directory = await fs.mkdtemp(join(tmpdir(), 'zkoyomi-push-'));
});
afterEach(async () => {
	await fs.rm(directory, { recursive: true, force: true });
});

const input = {
	endpoint: 'https://push.example.test/send/abc',
	keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
	timeZone: 'America/Denver',
	allDayReminderTime: '08:00'
};

describe('push subscription repository', () => {
	it('persists device exclusions independently and defaults legacy records to none', async () => {
		const file = join(directory, 'subscriptions.json');
		const stamp = '2026-12-08T12:00:00.000Z';
		await fs.writeFile(
			file,
			JSON.stringify({
				version: 1,
				subscriptions: [{ ...input, createdAt: stamp, lastSeenAt: stamp }]
			})
		);
		const repository = createPushSubscriptionRepository(file);
		expect((await repository.list())[0].mutedCalendarIds).toEqual([]);
		await repository.upsert(
			validateSubscriptionInput({
				...input,
				mutedCalendarIds: ['work', 'work', 'temporarily-unavailable']
			})
		);
		await repository.upsert({
			...input,
			endpoint: 'https://push.example.test/send/other'
		});
		const records = await createPushSubscriptionRepository(file).list();
		expect(records[0].mutedCalendarIds).toEqual([
			'work',
			'temporarily-unavailable'
		]);
		expect(records[1].mutedCalendarIds).toEqual([]);
		await repository.upsert({ ...input, mutedCalendarIds: [] });
		expect((await repository.list())[1].mutedCalendarIds).toEqual([]);
	});

	it('upserts by endpoint, survives a new instance, and removes registrations', async () => {
		const file = join(directory, 'subscriptions.json');
		let clock = new Date('2026-12-08T12:00:00Z');
		const repository = createPushSubscriptionRepository(file, () => clock);
		expect(await repository.list()).toEqual([]);
		const created = await repository.upsert(input);
		expect(created).toMatchObject({
			...input,
			createdAt: '2026-12-08T12:00:00.000Z',
			lastSeenAt: '2026-12-08T12:00:00.000Z'
		});
		expect((await fs.stat(file)).mode & 0o777).toBe(0o600);

		clock = new Date('2026-12-09T12:00:00Z');
		const refreshed = await repository.upsert({
			...input,
			timeZone: 'Asia/Tokyo',
			allDayReminderTime: '07:30'
		});
		expect(refreshed).toMatchObject({
			timeZone: 'Asia/Tokyo',
			allDayReminderTime: '07:30',
			createdAt: '2026-12-08T12:00:00.000Z',
			lastSeenAt: '2026-12-09T12:00:00.000Z'
		});
		await repository.upsert({
			...input,
			endpoint: 'https://push.example.test/send/other'
		});
		const reopened = createPushSubscriptionRepository(file, () => clock);
		expect((await reopened.list()).map((entry) => entry.endpoint)).toEqual([
			input.endpoint,
			'https://push.example.test/send/other'
		]);
		expect(await reopened.remove(input.endpoint)).toBe(true);
		expect(await reopened.remove(input.endpoint)).toBe(false);
		expect(await reopened.list()).toHaveLength(1);
	});

	it('rejects malformed registrations', () => {
		expect(() => validateSubscriptionInput(input)).not.toThrow();
		for (const mutedCalendarIds of [null, 'work', [1], [''], ['  ']]) {
			expect(() =>
				validateSubscriptionInput({ ...input, mutedCalendarIds })
			).toThrow(/invalid/);
		}
		expect(() =>
			validateSubscriptionInput({
				...input,
				endpoint: 'http://insecure.test/x'
			})
		).toThrow(/invalid/);
		expect(() =>
			validateSubscriptionInput({
				...input,
				keys: { p256dh: 'short', auth: 'x' }
			})
		).toThrow(/invalid/);
		expect(() =>
			validateSubscriptionInput({ ...input, timeZone: 'Mars/Olympus' })
		).toThrow(/invalid/);
		expect(() =>
			validateSubscriptionInput({ ...input, allDayReminderTime: '8am' })
		).toThrow(/invalid/);
		expect(() => validateSubscriptionInput(null)).toThrow(/invalid/);
	});

	it('reports a corrupt file instead of treating it as empty', async () => {
		const file = join(directory, 'subscriptions.json');
		await fs.writeFile(file, '{"version":1,"subscriptions":"nope"}');
		await expect(createPushSubscriptionRepository(file).list()).rejects.toThrow(
			/invalid/
		);
	});
});

describe('delivery ledger', () => {
	it('records sent keys with the tick and prunes entries older than a week', async () => {
		const file = join(directory, 'deliveries.json');
		const ledger = createDeliveryLedger(file);
		const first = new Date('2026-12-01T08:00:00Z');
		const key = deliveryKey({
			itemId: 'item',
			recurrenceId: null,
			trigger: '2026-12-01T07:59:00Z',
			endpoint: input.endpoint
		});
		await ledger.commit([key], first);
		expect(await createDeliveryLedger(file).read()).toEqual({
			version: 1,
			lastTick: first.toISOString(),
			deliveries: { [key]: first.toISOString() }
		});
		const later = new Date(first.getTime() + LEDGER_RETENTION_MS + 1);
		await ledger.commit(['fresh'], later);
		expect(await ledger.read()).toEqual({
			version: 1,
			lastTick: later.toISOString(),
			deliveries: { fresh: later.toISOString() }
		});
	});
});

describe('VAPID key repository', () => {
	const silent: Logger = {
		scope: 'test',
		debug() {},
		info() {},
		warn() {},
		error() {},
		child() {
			return silent;
		}
	};

	it('generates keys once, persists them, and prefers environment overrides', async () => {
		const file = join(directory, 'keys.json');
		const repository = createVapidKeyRepository(file, {}, silent);
		const keys = await repository.load();
		expect(keys.publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/);
		expect(await createVapidKeyRepository(file, {}, silent).load()).toEqual(
			keys
		);
		expect(JSON.parse(await fs.readFile(file, 'utf8'))).not.toHaveProperty(
			'subject'
		);
		const configured = await createVapidKeyRepository(file, {
			VAPID_PUBLIC_KEY: keys.publicKey,
			VAPID_PRIVATE_KEY: keys.privateKey,
			VAPID_SUBJECT: 'mailto:ops@example.test'
		}).load();
		expect(configured.subject).toBe('mailto:ops@example.test');
		await expect(
			createVapidKeyRepository(file, {
				VAPID_PUBLIC_KEY: 'short',
				VAPID_PRIVATE_KEY: keys.privateKey
			}).load()
		).rejects.toThrow(/invalid/);
	});

	it('resolves the subject from VAPID_SUBJECT, then the HTTPS origin, then a placeholder', async () => {
		const file = join(directory, 'keys.json');
		const warnings: string[] = [];
		const log = {
			...silent,
			warn: (message: string) => void warnings.push(message)
		};
		const generated = await createVapidKeyRepository(file, {}, log).load();
		expect(generated.subject).toBe(PLACEHOLDER_SUBJECT);
		expect(warnings).toHaveLength(1);
		expect(warnings[0]).toMatch(/VAPID_SUBJECT/);
		expect(warnings[0]).toMatch(/ORIGIN/);

		const fromOrigin = await createVapidKeyRepository(file, {
			ORIGIN: 'https://calendar.example.test/'
		}).load();
		expect(fromOrigin.subject).toBe('https://calendar.example.test');
		expect(fromOrigin.publicKey).toBe(generated.publicKey);

		const insecure = await createVapidKeyRepository(
			file,
			{ ORIGIN: 'http://localhost:5173' },
			silent
		).load();
		expect(insecure.subject).toBe(PLACEHOLDER_SUBJECT);

		const configured = await createVapidKeyRepository(file, {
			ORIGIN: 'https://calendar.example.test',
			VAPID_SUBJECT: 'mailto:ops@example.test'
		}).load();
		expect(configured.subject).toBe('mailto:ops@example.test');
	});

	it('ignores the subject recorded by an earlier version and keeps its keys', async () => {
		const file = join(directory, 'keys.json');
		const keys = webPush.generateVAPIDKeys();
		await fs.writeFile(
			file,
			JSON.stringify({ ...keys, subject: 'mailto:admin@zkoyomi.invalid' })
		);
		const loaded = await createVapidKeyRepository(file, {
			ORIGIN: 'https://calendar.example.test'
		}).load();
		expect(loaded).toEqual({
			...keys,
			subject: 'https://calendar.example.test'
		});
	});
});
