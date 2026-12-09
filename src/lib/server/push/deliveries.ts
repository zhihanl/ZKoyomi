import { resolve } from 'node:path';
import { createJsonStore } from './json-store.js';

interface LedgerFile {
	version: 1;
	/** Trigger instant (ISO) when the scheduler last finished a scan. */
	lastTick: string | null;
	/** `itemId|recurrenceId|triggerInstant|endpoint` keys with their send time. */
	deliveries: Record<string, string>;
}

export const LEDGER_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

function validateFile(value: unknown): LedgerFile {
	if (
		typeof value !== 'object' ||
		value === null ||
		!('version' in value) ||
		value.version !== 1 ||
		!('deliveries' in value) ||
		typeof value.deliveries !== 'object' ||
		value.deliveries === null ||
		Array.isArray(value.deliveries) ||
		!Object.values(value.deliveries).every(
			(entry) => typeof entry === 'string' && Number.isFinite(Date.parse(entry))
		) ||
		!('lastTick' in value) ||
		(value.lastTick !== null &&
			(typeof value.lastTick !== 'string' ||
				!Number.isFinite(Date.parse(value.lastTick))))
	)
		throw new TypeError('Reminder delivery ledger is invalid');
	return {
		version: 1,
		lastTick: value.lastTick,
		deliveries: value.deliveries as Record<string, string>
	};
}

export function deliveryKey(parts: {
	itemId: string;
	recurrenceId: string | null;
	trigger: string;
	endpoint: string;
}): string {
	return [
		parts.itemId,
		parts.recurrenceId ?? '',
		parts.trigger,
		parts.endpoint
	].join('|');
}

/** Remembers what was sent so restarts and refreshes never repeat a reminder. */
export function createDeliveryLedger(
	file = resolve(process.cwd(), 'data/push-deliveries.json')
) {
	const store = createJsonStore<LedgerFile>(
		file,
		validateFile,
		() => ({ version: 1, lastTick: null, deliveries: {} }),
		'reminder delivery ledger'
	);

	return {
		read: store.read,
		/** Records sent keys and the completed tick, pruning old entries. */
		async commit(
			keys: readonly string[],
			tick: Date,
			now: Date = tick
		): Promise<void> {
			await store.update((current) => {
				const cutoff = now.getTime() - LEDGER_RETENTION_MS;
				const deliveries: Record<string, string> = {};
				for (const [key, sentAt] of Object.entries(current.deliveries))
					if (Date.parse(sentAt) >= cutoff) deliveries[key] = sentAt;
				for (const key of keys) deliveries[key] = now.toISOString();
				return { version: 1, lastTick: tick.toISOString(), deliveries };
			});
		}
	};
}

export type DeliveryLedger = ReturnType<typeof createDeliveryLedger>;

export const deliveryLedger = createDeliveryLedger();
