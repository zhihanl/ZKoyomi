import { resolve } from 'node:path';
import { Temporal } from 'temporal-polyfill';
import { parseAllDayReminderTime } from '../../calendar/reminders.js';
import { isMutedCalendarIds } from '../../calendar/notifications.js';
import { HttpError } from '../errors.js';
import { createLogger } from '../log.js';
import { createJsonStore } from './json-store.js';

export interface PushSubscriptionRecord {
	endpoint: string;
	keys: { p256dh: string; auth: string };
	timeZone: string;
	allDayReminderTime: string;
	mutedCalendarIds?: string[];
	createdAt: string;
	lastSeenAt: string;
}

export interface PushSubscriptionInput {
	endpoint: string;
	keys: { p256dh: string; auth: string };
	timeZone: string;
	allDayReminderTime: string;
	mutedCalendarIds?: string[];
}

interface SubscriptionFile {
	version: 1;
	subscriptions: PushSubscriptionRecord[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validTimeZone(value: unknown): value is string {
	if (typeof value !== 'string' || !value) return false;
	try {
		Temporal.Now.zonedDateTimeISO(value);
		return true;
	} catch {
		return false;
	}
}

function validEndpoint(value: unknown): value is string {
	if (typeof value !== 'string' || value.length > 2048) return false;
	try {
		return new URL(value).protocol === 'https:';
	} catch {
		return false;
	}
}

/** Validates a client registration payload, rejecting anything unexpected. */
export function validateSubscriptionInput(
	value: unknown
): PushSubscriptionInput {
	if (
		!isRecord(value) ||
		!validEndpoint(value.endpoint) ||
		!isRecord(value.keys) ||
		typeof value.keys.p256dh !== 'string' ||
		!/^[A-Za-z0-9_-]{80,100}$/.test(value.keys.p256dh) ||
		typeof value.keys.auth !== 'string' ||
		!/^[A-Za-z0-9_-]{16,32}$/.test(value.keys.auth) ||
		!validTimeZone(value.timeZone) ||
		!parseAllDayReminderTime(value.allDayReminderTime) ||
		(value.mutedCalendarIds !== undefined &&
			!isMutedCalendarIds(value.mutedCalendarIds))
	)
		throw new HttpError(400, 'Notification registration is invalid');
	return {
		endpoint: value.endpoint,
		keys: { p256dh: value.keys.p256dh, auth: value.keys.auth },
		timeZone: value.timeZone,
		allDayReminderTime: value.allDayReminderTime as string,
		mutedCalendarIds: [...new Set(value.mutedCalendarIds ?? [])]
	};
}

function validateFile(value: unknown): SubscriptionFile {
	if (
		!isRecord(value) ||
		value.version !== 1 ||
		!Array.isArray(value.subscriptions)
	)
		throw new TypeError('Push subscriptions are invalid');
	const endpoints = new Set<string>();
	const subscriptions = value.subscriptions.map(
		(entry: unknown): PushSubscriptionRecord => {
			const input = validateSubscriptionInput(entry);
			if (
				!isRecord(entry) ||
				typeof entry.createdAt !== 'string' ||
				typeof entry.lastSeenAt !== 'string' ||
				!Number.isFinite(Date.parse(entry.createdAt)) ||
				!Number.isFinite(Date.parse(entry.lastSeenAt))
			)
				throw new TypeError('Push subscription timestamps are invalid');
			if (endpoints.has(input.endpoint))
				throw new TypeError('Push subscription endpoints are duplicated');
			endpoints.add(input.endpoint);
			return {
				...input,
				createdAt: entry.createdAt,
				lastSeenAt: entry.lastSeenAt
			};
		}
	);
	return { version: 1, subscriptions };
}

const log = createLogger('Reminders');

export function createPushSubscriptionRepository(
	file = resolve(process.cwd(), 'data/push-subscriptions.json'),
	now: () => Date = () => new Date()
) {
	const store = createJsonStore<SubscriptionFile>(
		file,
		validateFile,
		() => ({ version: 1, subscriptions: [] }),
		'push subscriptions'
	);

	async function list(): Promise<PushSubscriptionRecord[]> {
		return (await store.read()).subscriptions;
	}

	/** Creates or refreshes a device registration, keyed by its endpoint. */
	async function upsert(
		input: PushSubscriptionInput
	): Promise<PushSubscriptionRecord> {
		const timestamp = now().toISOString();
		const saved = await store.update((current) => {
			const existing = current.subscriptions.find(
				(entry) => entry.endpoint === input.endpoint
			);
			const record: PushSubscriptionRecord = {
				...input,
				createdAt: existing?.createdAt ?? timestamp,
				lastSeenAt: timestamp
			};
			return {
				version: 1,
				subscriptions: [
					...current.subscriptions.filter(
						(entry) => entry.endpoint !== input.endpoint
					),
					record
				]
			};
		});
		const record = saved.subscriptions.find(
			(entry) => entry.endpoint === input.endpoint
		);
		if (!record) throw new HttpError(500, 'Push subscription was not saved');
		log.info('Device registration saved', {
			host: new URL(input.endpoint).host,
			timeZone: input.timeZone,
			new: record.createdAt === timestamp,
			devices: saved.subscriptions.length
		});
		return record;
	}

	async function remove(endpoint: string): Promise<boolean> {
		let removed = false;
		await store.update((current) => {
			const subscriptions = current.subscriptions.filter(
				(entry) => entry.endpoint !== endpoint
			);
			removed = subscriptions.length !== current.subscriptions.length;
			return { version: 1, subscriptions };
		});
		log.info('Device registration removed', {
			host: new URL(endpoint).host,
			found: removed
		});
		return removed;
	}

	return { list, upsert, remove };
}

export type PushSubscriptionRepository = ReturnType<
	typeof createPushSubscriptionRepository
>;

export const pushSubscriptionRepository = createPushSubscriptionRepository();
