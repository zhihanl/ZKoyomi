import { google } from 'googleapis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	beginGoogleAuthorization,
	finishGoogleAuthorization,
	googleSession
} from '#lib/server/google-auth.js';
import { sourceRepository } from '#lib/server/source-repository.js';
import type { ServerSource } from '#lib/server/sources.js';
import { HttpError } from '#lib/server/errors.js';

let sources: ServerSource[];
let revision: string;

beforeEach(() => {
	sources = [];
	revision = 'initial';
	vi.stubEnv('ORIGIN', 'https://calendar.example');
	vi.stubEnv('GOOGLE_CLIENT_ID', 'test-client');
	vi.stubEnv('GOOGLE_CLIENT_SECRET', 'test-secret');
	vi.spyOn(sourceRepository, 'read').mockImplementation(async () => ({
		sources,
		revision
	}));
	vi.spyOn(sourceRepository, 'mutate').mockImplementation(
		async (expected, update) => {
			if (expected !== revision) throw new Error('Configuration conflict');
			sources = await update(sources);
			revision = 'updated';
			return { sources, revision };
		}
	);
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

async function attempt(browser = 'browser', sourceId?: string): Promise<URL> {
	const authorization = new URL(
		await beginGoogleAuthorization(browser, revision, sourceId)
	);
	expect(authorization.searchParams.get('redirect_uri')).toBe(
		'https://calendar.example/api/sources/google/callback'
	);
	expect(authorization.searchParams.get('code_challenge_method')).toBe('S256');
	expect(authorization.searchParams.get('code_challenge')).toHaveLength(43);
	return new URL(
		`https://calendar.example/api/sources/google/callback?state=${authorization.searchParams.get('state')}&code=test-code`
	);
}

describe('Google authorization', () => {
	it('requires deployment configuration before issuing authorization', async () => {
		vi.stubEnv('GOOGLE_CLIENT_ID', '');
		await expect(beginGoogleAuthorization('browser', revision)).rejects.toThrow(
			/Configure GOOGLE/
		);
	});
	it('binds state to the browser, uses PKCE, and rejects callback replay', async () => {
		const getToken = vi
			.spyOn(google.auth.OAuth2.prototype, 'getToken')
			.mockImplementation(async () => ({
				tokens: {
					access_token: 'access',
					refresh_token: 'refresh',
					expiry_date: 1234
				},
				res: null
			}));
		const callback = await attempt();
		await expect(
			finishGoogleAuthorization(callback, 'different-browser')
		).rejects.toThrow(/could not be verified/);
		expect(getToken).not.toHaveBeenCalled();
		await expect(
			finishGoogleAuthorization(callback, 'browser')
		).resolves.toMatch(/successfully/);
		expect(getToken).toHaveBeenCalledWith(
			expect.objectContaining({
				code: 'test-code',
				codeVerifier: expect.any(String)
			})
		);
		expect(sources[0]).toMatchObject({
			provider: 'google',
			accessToken: 'access',
			refreshToken: 'refresh'
		});
		await expect(
			finishGoogleAuthorization(callback, 'browser')
		).rejects.toThrow(/could not be verified/);
		expect(getToken).toHaveBeenCalledTimes(1);
	});
	it('rejects expired state and treats denial as cancellation without exchanging tokens', async () => {
		const getToken = vi.spyOn(google.auth.OAuth2.prototype, 'getToken');
		const cancelled = await attempt('cancel-browser');
		cancelled.searchParams.set('error', 'access_denied');
		expect(
			await finishGoogleAuthorization(cancelled, 'cancel-browser')
		).toMatch(/cancelled/);
		const callback = await attempt('expired-browser');
		vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 11 * 60_000);
		await expect(
			finishGoogleAuthorization(callback, 'expired-browser')
		).rejects.toThrow(/expired/);
		expect(getToken).not.toHaveBeenCalled();
		expect(sources).toEqual([]);
	});
	it('retains identity, name, and existing refresh credentials on reconnect', async () => {
		sources = [
			{
				id: 'existing',
				provider: 'google',
				name: 'Work',
				accessToken: 'old',
				refreshToken: 'old-refresh'
			}
		];
		vi.spyOn(google.auth.OAuth2.prototype, 'getToken').mockImplementation(
			async () => ({ tokens: { access_token: 'new' }, res: null })
		);
		const callback = await attempt('browser', 'existing');
		await finishGoogleAuthorization(callback, 'browser');
		expect(sources).toEqual([
			{
				id: 'existing',
				provider: 'google',
				name: 'Work',
				accessToken: 'new',
				refreshToken: 'old-refresh',
				tokenExpiry: undefined
			}
		]);
	});
	it('does not create a new connection without offline credentials or on exchange/save failure', async () => {
		const getToken = vi
			.spyOn(google.auth.OAuth2.prototype, 'getToken')
			.mockImplementation(async () => ({
				tokens: { access_token: 'access' },
				res: null
			}));
		await expect(
			finishGoogleAuthorization(await attempt(), 'browser')
		).rejects.toThrow(/offline access/);
		getToken.mockRejectedValueOnce(
			new Error('Provider failure including private data')
		);
		await expect(
			finishGoogleAuthorization(await attempt(), 'browser')
		).rejects.toThrow(
			'Google authorization exchange failed. Connections are unchanged.'
		);
		getToken.mockImplementation(async () => ({
			tokens: { access_token: 'access', refresh_token: 'refresh' },
			res: null
		}));
		vi.spyOn(sourceRepository, 'mutate').mockRejectedValue(
			new Error('Disk failure')
		);
		await expect(
			finishGoogleAuthorization(await attempt(), 'browser')
		).rejects.toThrow('Disk failure');
		expect(sources).toEqual([]);
	});
	it('does not resurrect a removed source or overwrite a newer reconnect', async () => {
		sources = [
			{
				id: 'existing',
				provider: 'google',
				name: 'Work',
				refreshToken: 'original'
			}
		];
		const removedCallback = await attempt('browser', 'existing');
		sources = [];
		revision = 'removed';
		await expect(
			finishGoogleAuthorization(removedCallback, 'browser')
		).rejects.toThrow(/removed/);
		sources = [
			{
				id: 'existing',
				provider: 'google',
				name: 'Work',
				refreshToken: 'current'
			}
		];
		const staleCallback = await attempt('browser', 'existing');
		revision = 'reconnected';
		vi.spyOn(google.auth.OAuth2.prototype, 'getToken').mockImplementation(
			async () => ({ tokens: { refresh_token: 'late' }, res: null })
		);
		await expect(
			finishGoogleAuthorization(staleCallback, 'browser')
		).rejects.toThrow(/conflict/);
		expect(sources[0].refreshToken).toBe('current');
	});
	it('persists refresh updates before exposing an API client and reports revoked grants', async () => {
		const source: ServerSource = {
			id: 'google',
			provider: 'google',
			name: 'Work',
			refreshToken: 'refresh'
		};
		const update = vi
			.spyOn(sourceRepository, 'updateTokens')
			.mockResolvedValue({ ...source, accessToken: 'access' });
		vi.spyOn(google.auth.OAuth2.prototype, 'getAccessToken').mockImplementation(
			async function (this: InstanceType<typeof google.auth.OAuth2>) {
				this.emit('tokens', { access_token: 'access', expiry_date: 5000 });
				return { token: 'access' };
			}
		);
		await googleSession(source);
		expect(update).toHaveBeenCalledWith(source, {
			access_token: 'access',
			expiry_date: 5000
		});
		update.mockRejectedValue(
			new HttpError(500, 'Could not persist refreshed credentials')
		);
		await expect(googleSession(source)).rejects.toThrow(
			'Could not persist refreshed credentials'
		);
		vi.spyOn(google.auth.OAuth2.prototype, 'getAccessToken').mockRejectedValue(
			new Error('invalid_grant')
		);
		await expect(googleSession(source)).rejects.toThrow(/Reconnect/);
	});
});
