import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { google } from 'googleapis';
import { HttpError } from './errors.js';
import { createLogger, describeError, elapsed } from './log.js';
import { appOrigin } from './settings-origin.js';
import { sourceRepository } from './source-repository.js';
import type { ServerSource } from './sources.js';

const pending = new Map<
	string,
	{
		browser: string;
		verifier: string;
		expires: number;
		revision: string;
		sourceId?: string;
	}
>();
export const googleCallbackPath = '/api/sources/google/callback';

const log = createLogger('Google:auth');

export function googleEnabled(): boolean {
	return Boolean(
		process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
	);
}

export function googleCredentialError(error: unknown): HttpError | null {
	if (error instanceof Error && /invalid_grant/.test(error.message)) {
		return new HttpError(
			502,
			'Google credentials were revoked or expired. Reconnect this connection.'
		);
	}
	return null;
}

function configuredClient(source?: ServerSource) {
	const clientId = source?.clientId ?? process.env.GOOGLE_CLIENT_ID;
	const clientSecret = source?.clientSecret ?? process.env.GOOGLE_CLIENT_SECRET;
	if (!clientId || !clientSecret)
		throw new HttpError(
			503,
			'Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable Google sign-in'
		);
	return new google.auth.OAuth2(
		clientId,
		clientSecret,
		`${appOrigin()}${googleCallbackPath}`
	);
}

export async function beginGoogleAuthorization(
	browser: string,
	revision: string,
	sourceId?: string
): Promise<string> {
	const snapshot = await sourceRepository.read();
	if (revision !== snapshot.revision)
		throw new HttpError(
			409,
			'Source configuration changed. Reload Sources and retry.',
			true
		);
	const source = sourceId
		? snapshot.sources.find((entry) => entry.id === sourceId)
		: undefined;
	if (sourceId && (!source || source.provider !== 'google'))
		throw new HttpError(404, 'Google connection not found');
	const client = configuredClient(source);
	const state = randomBytes(32).toString('base64url');
	const verifier = randomBytes(32).toString('base64url');
	for (const [key, attempt] of pending)
		if (attempt.expires < Date.now() || attempt.browser === browser)
			pending.delete(key);
	if (pending.size >= 1000)
		throw new HttpError(
			429,
			'Too many pending Google sign-in attempts. Try again later.'
		);
	pending.set(state, {
		browser,
		verifier,
		expires: Date.now() + 10 * 60_000,
		revision,
		sourceId
	});
	const authorization = new URL(
		client.generateAuthUrl({
			access_type: 'offline',
			prompt: 'consent',
			state,
			scope: [
				'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
				'https://www.googleapis.com/auth/calendar.events'
			],
			code_challenge: createHash('sha256').update(verifier).digest('base64url')
		})
	);
	authorization.searchParams.set('code_challenge_method', 'S256');
	log.info('Started Google authorization', {
		reconnect: Boolean(sourceId),
		source: sourceId,
		pending: pending.size
	});
	return authorization.toString();
}

export async function finishGoogleAuthorization(
	url: URL,
	browser: string | undefined
): Promise<string> {
	const state = url.searchParams.get('state');
	const attempt = state ? pending.get(state) : undefined;
	if (
		!attempt ||
		!browser ||
		attempt.browser !== browser ||
		attempt.expires < Date.now()
	) {
		log.warn('Google authorization callback rejected', {
			reason: !attempt
				? 'unknown state'
				: !browser || attempt.browser !== browser
					? 'browser mismatch'
					: 'expired'
		});
		throw new HttpError(
			400,
			'Google authorization expired or could not be verified. Start sign-in again.'
		);
	}
	pending.delete(state!);
	if (url.searchParams.has('error')) {
		log.info('Google sign-in cancelled by user', {
			error: url.searchParams.get('error')
		});
		return 'Google sign-in was cancelled. Connections are unchanged.';
	}
	const code = url.searchParams.get('code');
	if (!code)
		throw new HttpError(400, 'Google authorization did not return a code');
	const snapshot = await sourceRepository.read();
	const existing = attempt.sourceId
		? snapshot.sources.find((source) => source.id === attempt.sourceId)
		: undefined;
	if (attempt.sourceId && !existing)
		throw new HttpError(
			409,
			'Google connection was removed during authorization'
		);
	const client = configuredClient(existing);
	let tokens;
	try {
		({ tokens } = await client.getToken({
			code,
			codeVerifier: attempt.verifier
		}));
	} catch (error) {
		log.error(
			'Google authorization code exchange failed',
			describeError(error)
		);
		throw new HttpError(
			502,
			'Google authorization exchange failed. Connections are unchanged.'
		);
	}
	if (!tokens.refresh_token && !existing?.refreshToken)
		throw new HttpError(
			400,
			'Google did not grant offline access. Sign in again and grant renewed consent.'
		);
	const connection: ServerSource = {
		...existing,
		id: existing?.id ?? randomUUID(),
		provider: 'google',
		name: existing?.name ?? 'Google Calendar',
		accessToken: tokens.access_token ?? existing?.accessToken,
		refreshToken: tokens.refresh_token ?? existing?.refreshToken,
		tokenExpiry: tokens.expiry_date ?? existing?.tokenExpiry
	};
	await sourceRepository.mutate(attempt.revision, (sources) =>
		existing
			? sources.map((source) =>
					source.id === existing.id ? connection : source
				)
			: [...sources, connection]
	);
	log.info('Google connection authorized', {
		source: connection.id,
		reconnect: Boolean(existing),
		refreshTokenGranted: Boolean(tokens.refresh_token)
	});
	return 'Google Calendar connected successfully.';
}

export async function googleSession(source: ServerSource) {
	const auth = new google.auth.OAuth2(
		source.clientId ?? process.env.GOOGLE_CLIENT_ID,
		source.clientSecret ?? process.env.GOOGLE_CLIENT_SECRET
	);
	auth.setCredentials({
		access_token: source.accessToken,
		refresh_token: source.refreshToken,
		expiry_date: source.tokenExpiry ?? (source.refreshToken ? 1 : undefined)
	});
	let original = source;
	let updates: Parameters<typeof sourceRepository.updateTokens>[1] = {};
	let saving: Promise<void> = Promise.resolve();
	auth.on('tokens', (tokens) => {
		log.debug('Received refreshed Google tokens', {
			source: source.id,
			expiresAt: tokens.expiry_date
				? new Date(tokens.expiry_date).toISOString()
				: undefined,
			refreshTokenRotated: Boolean(tokens.refresh_token)
		});
		updates = { ...updates, ...tokens };
	});
	function flush(): Promise<void> {
		const result = saving.then(async () => {
			if (!Object.keys(updates).length) return;
			const tokens = updates;
			updates = {};
			original = await sourceRepository.updateTokens(original, tokens);
		});
		saving = result;
		return result;
	}
	const startedAt = Date.now();
	try {
		await auth.getAccessToken();
		await flush();
		log.debug('Google session ready', {
			source: source.id,
			duration: elapsed(startedAt)
		});
	} catch (error) {
		log.error('Google access token could not be obtained', {
			source: source.id,
			duration: elapsed(startedAt),
			...describeError(error)
		});
		if (error instanceof HttpError) throw error;
		throw new HttpError(
			502,
			'Google credentials could not be refreshed. Reconnect this connection.'
		);
	}
	return {
		api: google.calendar({ version: 'v3', auth }),
		flush
	};
}
