import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	appOrigin,
	requireSettingsOrigin
} from '#lib/server/settings-origin.js';

afterEach(() => vi.unstubAllEnvs());
describe('settings origin protection', () => {
	it('accepts both default development loopback origins, but not other origins', () => {
		vi.stubEnv('NODE_ENV', 'development');
		vi.stubEnv('ORIGIN', undefined);
		for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173']) {
			expect(() =>
				requireSettingsOrigin(
					new Request('http://127.0.0.1:5173/api/sources', {
						headers: { Origin: origin }
					})
				)
			).not.toThrow();
		}
		for (const origin of [
			'http://127.0.0.1:4173',
			'http://attacker.example',
			'http://localhost.attacker.example:5173'
		]) {
			expect(() =>
				requireSettingsOrigin(
					new Request('http://127.0.0.1:5173/api/sources', {
						headers: { Origin: origin }
					})
				)
			).toThrow(/Cross-origin/);
		}
	});

	it('does not allow the development alias when an origin is configured', () => {
		vi.stubEnv('NODE_ENV', 'development');
		vi.stubEnv('ORIGIN', 'http://localhost:5173');
		expect(() =>
			requireSettingsOrigin(
				new Request('http://127.0.0.1:5173/api/sources', {
					headers: { Origin: 'http://127.0.0.1:5173' }
				})
			)
		).toThrow(/Cross-origin/);
	});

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
		vi.stubEnv('ORIGIN', 'https://calendar.example');
		expect(() =>
			requireSettingsOrigin(
				new Request('https://calendar.example/api/sources', {
					headers: { Origin: 'http://127.0.0.1:5173' }
				})
			)
		).toThrow(/Cross-origin/);
		vi.stubEnv('ORIGIN', 'http://calendar.example');
		expect(() => appOrigin()).toThrow(/HTTPS/);
		vi.stubEnv('ORIGIN', 'https://calendar.example/path');
		expect(() => appOrigin()).toThrow(/origin/);
	});
});
