import { resolve } from 'node:path';
import webPush from 'web-push';
import { createJsonStore } from './json-store.js';
import { createLogger, type Logger } from '../log.js';

export interface VapidKeys {
	publicKey: string;
	privateKey: string;
	subject: string;
}

interface KeyPair {
	publicKey: string;
	privateKey: string;
}

/** Accepted by Google and Mozilla, rejected by Apple (403 BadJwtToken). */
export const PLACEHOLDER_SUBJECT = 'mailto:admin@zkoyomi.invalid';

const base64url = /^[A-Za-z0-9_-]+$/;

function validateKeyPair(value: unknown): KeyPair {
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
	return { publicKey: value.publicKey, privateKey: value.privateKey };
}

function httpsOrigin(value: string | undefined): string | null {
	if (!value) return null;
	try {
		const url = new URL(value);
		return url.protocol === 'https:' ? url.origin : null;
	} catch {
		return null;
	}
}

/**
 * The VAPID subject Apple requires to be a real contact: the configured
 * `VAPID_SUBJECT`, else the HTTPS app origin, else a placeholder that only
 * non-Apple push services accept.
 */
export function resolveVapidSubject(env: NodeJS.ProcessEnv): string {
	return env.VAPID_SUBJECT || httpsOrigin(env.ORIGIN) || PLACEHOLDER_SUBJECT;
}

/**
 * VAPID keys identify this server to push services. Operators can supply them
 * through the environment; otherwise they are generated once and persisted.
 * The subject is resolved from the environment on every load, never from the
 * stored file, so changing it keeps existing registrations valid.
 */
export function createVapidKeyRepository(
	file = resolve(process.cwd(), 'data/push-keys.json'),
	env: NodeJS.ProcessEnv = process.env,
	log: Logger = createLogger('Reminders')
) {
	const store = createJsonStore<KeyPair | null>(
		file,
		(value) => (value === null ? null : validateKeyPair(value)),
		() => null,
		'push keys'
	);
	let warnedPlaceholder = false;

	function subject(): string {
		const resolved = resolveVapidSubject(env);
		if (resolved === PLACEHOLDER_SUBJECT && !warnedPlaceholder) {
			warnedPlaceholder = true;
			log.warn(
				'Using a placeholder VAPID subject; Apple devices will reject notifications until VAPID_SUBJECT or an HTTPS ORIGIN is configured'
			);
		}
		return resolved;
	}

	async function load(): Promise<VapidKeys> {
		if (env.VAPID_PUBLIC_KEY || env.VAPID_PRIVATE_KEY) {
			return {
				...validateKeyPair({
					publicKey: env.VAPID_PUBLIC_KEY,
					privateKey: env.VAPID_PRIVATE_KEY
				}),
				subject: subject()
			};
		}
		const existing = await store.read();
		const pair =
			existing ??
			((await store.update(
				(current) => current ?? webPush.generateVAPIDKeys()
			)) as KeyPair);
		return {
			publicKey: pair.publicKey,
			privateKey: pair.privateKey,
			subject: subject()
		};
	}

	return { load };
}

export const vapidKeyRepository = createVapidKeyRepository();
