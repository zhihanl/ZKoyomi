import { resolve } from 'node:path';
import webPush from 'web-push';
import { createJsonStore } from './json-store.js';

export interface VapidKeys {
	publicKey: string;
	privateKey: string;
	subject: string;
}

const base64url = /^[A-Za-z0-9_-]+$/;

function validateKeys(value: unknown): VapidKeys {
	if (
		typeof value !== 'object' ||
		value === null ||
		!('publicKey' in value) ||
		!('privateKey' in value) ||
		typeof value.publicKey !== 'string' ||
		typeof value.privateKey !== 'string' ||
		!base64url.test(value.publicKey) ||
		!base64url.test(value.privateKey) ||
		value.publicKey.length !== 87 ||
		value.privateKey.length !== 43
	)
		throw new TypeError('VAPID keys are invalid');
	const subject =
		'subject' in value && typeof value.subject === 'string'
			? value.subject
			: defaultSubject();
	return { publicKey: value.publicKey, privateKey: value.privateKey, subject };
}

function defaultSubject(env: NodeJS.ProcessEnv = process.env): string {
	return env.VAPID_SUBJECT || 'mailto:admin@zkoyomi.invalid';
}

/**
 * VAPID keys identify this server to push services. Operators can supply them
 * through the environment; otherwise they are generated once and persisted.
 */
export function createVapidKeyRepository(
	file = resolve(process.cwd(), 'data/push-keys.json'),
	env: NodeJS.ProcessEnv = process.env
) {
	const store = createJsonStore<VapidKeys | null>(
		file,
		(value) => (value === null ? null : validateKeys(value)),
		() => null,
		'push keys'
	);

	async function load(): Promise<VapidKeys> {
		if (env.VAPID_PUBLIC_KEY || env.VAPID_PRIVATE_KEY) {
			return validateKeys({
				publicKey: env.VAPID_PUBLIC_KEY,
				privateKey: env.VAPID_PRIVATE_KEY,
				subject: defaultSubject(env)
			});
		}
		const existing = await store.read();
		if (existing) return existing;
		return (await store.update(
			(current) =>
				current ?? {
					...webPush.generateVAPIDKeys(),
					subject: defaultSubject(env)
				}
		)) as VapidKeys;
	}

	return { load };
}

export const vapidKeyRepository = createVapidKeyRepository();
