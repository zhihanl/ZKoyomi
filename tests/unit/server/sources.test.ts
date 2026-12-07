import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { loadSources, validateSources } from '#lib/server/sources.js';

const fixtures = resolve(process.cwd(), 'tests/fixtures/server');

describe('source configuration', () => {
	it('loads and validates the documented source shape', async () => {
		const sources = await loadSources(resolve(fixtures, 'sources.valid.json'));
		expect(sources).toEqual([
			{
				id: 'radicale-dev',
				provider: 'caldav',
				name: 'Radicale development',
				url: 'http://radicale:5232/',
				authMethod: 'Basic'
			}
		]);
	});

	it('treats a missing optional file as no sources', async () => {
		expect(await loadSources(resolve(fixtures, 'does-not-exist.json'))).toEqual(
			[]
		);
	});

	it('rejects malformed JSON and invalid shapes', async () => {
		await expect(
			loadSources(resolve(fixtures, 'sources.malformed.txt'))
		).rejects.toThrow('not valid JSON');
		await expect(
			loadSources(resolve(fixtures, 'sources.invalid.json'))
		).rejects.toThrow('Source configuration must be an array');
		expect(() =>
			validateSources([{ id: 'a', provider: 'google', name: 'G' }])
		).toThrow('accessToken or refreshToken');
	});
	it('preserves pinned metadata without unrelated optional string fields', () => {
		const configured = {
			id: 'google',
			provider: 'google',
			name: 'Google',
			accessToken: 'test-token',
			calendars: [{ name: 'Pinned', url: 'primary', components: ['VEVENT'] }]
		};
		expect(validateSources([configured])[0].calendars).toEqual(
			configured.calendars
		);
		expect(() =>
			validateSources([{ ...configured, calendars: 'invalid' }])
		).toThrow(/calendars must be an array/);
	});
});
