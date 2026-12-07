import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	appOrigin,
	requireSettingsOrigin
} from '#lib/server/settings-origin.js';

afterEach(() => vi.unstubAllEnvs());
describe('settings origin protection', () => {
	it('uses configured origin rather than forwarded host and rejects cross-origin or missing-origin mutations', () => {
		vi.stubEnv('ORIGIN', 'https://calendar.example');
		expect(appOrigin()).toBe('https://calendar.example');
		expect(() =>
			requireSettingsOrigin(
				new Request('https://internal/api/sources', {
					headers: {
						Origin: 'https://calendar.example',
						'X-Forwarded-Host': 'attacker.example'
					}
				})
			)
		).not.toThrow();
		expect(() =>
			requireSettingsOrigin(
				new Request('https://internal/api/sources', {
					headers: { Origin: 'https://attacker.example' }
				})
			)
		).toThrow(/Cross-origin/);
		expect(() =>
			requireSettingsOrigin(new Request('https://internal/api/sources'))
		).toThrow(/Cross-origin/);
	});
	it('requires a canonical HTTPS origin for production', () => {
		vi.stubEnv('NODE_ENV', 'production');
		vi.stubEnv('ORIGIN', 'http://calendar.example');
		expect(() => appOrigin()).toThrow(/HTTPS/);
		vi.stubEnv('ORIGIN', 'https://calendar.example/path');
		expect(() => appOrigin()).toThrow(/origin/);
	});
});
