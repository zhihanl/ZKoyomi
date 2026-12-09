import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	createSourceRepository,
	mergeSourceDraft,
	safeSource,
	parseSourceDraft
} from '#lib/server/source-repository.js';
import { getSourceGeneration, loadSources } from '#lib/server/sources.js';
import type { SourceDraft } from '#lib/calendar/source-settings.js';

vi.mock('node:fs/promises', async (importOriginal) => ({
	...(await importOriginal<typeof fs>())
}));

let directory: string;
let file: string;
const source = {
	id: 'one',
	provider: 'caldav' as const,
	name: 'Existing',
	url: 'https://calendar.example/',
	username: 'test',
	password: 'test-password',
	calendars: [
		{ name: 'Pinned', url: 'events/', components: ['VEVENT' as const] }
	]
};
const draft: SourceDraft = {
	id: 'one',
	provider: 'caldav',
	name: 'Renamed',
	url: source.url,
	username: 'test',
	authMethod: 'Basic',
	password: { action: 'keep' },
	accessToken: { action: 'keep' }
};

beforeEach(async () => {
	directory = await fs.mkdtemp(join(tmpdir(), 'zkoyomi-sources-test-'));
	file = join(directory, 'sources.json');
	await fs.writeFile(file, JSON.stringify([source]));
});
afterEach(async () => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	await fs.rm(directory, { recursive: true, force: true });
});

describe('source repository', () => {
	it('fences sync creation against a queued source change', async () => {
		const repository = createSourceRepository(file);
		const initial = await repository.read();
		const generation = getSourceGeneration();
		let release: () => void = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const mutation = repository.mutate(initial.revision, async (sources) => {
			await gate;
			return sources.map((entry) => ({ ...entry, name: 'Changed' }));
		});
		const guarded = repository.withUnchangedGeneration(
			generation,
			async () => 'saved'
		);
		release();
		await mutation;
		await expect(guarded).rejects.toMatchObject({ status: 409 });
	});

	it('materializes the effective development fallback on the first save', async () => {
		vi.spyOn(process, 'cwd').mockReturnValue(directory);
		vi.stubEnv('CALDAV_URL', 'https://development.example/');
		const fallbackFile = join(directory, 'data', 'sources.json');
		const repository = createSourceRepository(fallbackFile);
		const initial = await repository.read();
		expect(initial.sources[0].id).toBe('radicale-dev');
		const saved = await repository.save(initial.revision, {
			...draft,
			id: undefined,
			name: 'Second'
		});
		expect(saved.sources).toHaveLength(2);
		expect((await loadSources(fallbackFile))[0]).toEqual(initial.sources[0]);
	});

	it('durably preserves credentials, pinned calendars, and IDs when renaming', async () => {
		const repository = createSourceRepository(file);
		const before = await repository.read();
		await repository.save(before.revision, draft);
		const stored = await loadSources(file);
		expect(stored[0]).toMatchObject({ ...source, name: 'Renamed' });
		expect((await fs.stat(file)).mode & 0o777).toBe(0o600);
		expect(JSON.stringify(safeSource(stored[0]))).not.toContain(
			source.password
		);
		expect(safeSource(stored[0]).hasPassword).toBe(true);
	});
	it('persists source-scoped selections without losing absent calendars or credentials', async () => {
		const repository = createSourceRepository(file);
		const initial = await repository.read();
		expect(initial.sources[0].disabledCalendarIds).toBeUndefined();
		const saved = await repository.setCalendarSelection(
			initial.revision,
			'one',
			[{ id: 'caldav:one:YWJj', enabled: false }]
		);
		await expect(
			repository.setCalendarSelection(initial.revision, 'one', [])
		).rejects.toMatchObject({ status: 409 });
		await expect(
			repository.setCalendarSelection(saved.revision, 'one', [
				{ id: 'caldav:other:YWJj', enabled: false }
			])
		).rejects.toMatchObject({ status: 400 });
		const updated = await repository.setCalendarSelection(
			saved.revision,
			'one',
			[{ id: 'caldav:one:ZGVm', enabled: false }]
		);
		expect(updated.sources[0]).toMatchObject({
			...source,
			disabledCalendarIds: ['caldav:one:YWJj', 'caldav:one:ZGVm']
		});
		const renamed = await repository.rename(updated.revision, 'one', 'Renamed');
		expect(renamed.sources[0].disabledCalendarIds).toEqual([
			'caldav:one:YWJj',
			'caldav:one:ZGVm'
		]);
	});
	it('rejects concurrent stale saves and reports persistence failures without changing committed data', async () => {
		const repository = createSourceRepository(file);
		const { revision } = await repository.read();
		const results = await Promise.allSettled([
			repository.save(revision, draft),
			repository.save(revision, { ...draft, name: 'Other' })
		]);
		expect(results.map((result) => result.status)).toEqual([
			'fulfilled',
			'rejected'
		]);
		const current = await repository.read();
		vi.spyOn(fs, 'rename').mockRejectedValue(new Error('Disk failure'));
		await expect(repository.remove(current.revision, 'one')).rejects.toThrow(
			/Previous connections are unchanged/
		);
		expect((await repository.read()).sources).toEqual(current.sources);
		expect(await fs.readdir(directory)).toEqual(['sources.json']);
	});
	it('reports post-rename durability uncertainty and exposes the committed state on reload', async () => {
		const repository = createSourceRepository(file);
		const { revision } = await repository.read();
		const originalOpen = fs.open;
		vi.spyOn(fs, 'open').mockImplementation(
			(...args: Parameters<typeof fs.open>) => {
				if (args[0] === directory)
					return Promise.reject(new Error('Directory flush failure'));
				return originalOpen(...args);
			}
		);
		await expect(repository.remove(revision, 'one')).rejects.toThrow(
			/durability could not be confirmed/
		);
		expect((await repository.read()).sources).toEqual([]);
	});
	it('requires explicit credential replacement/clearing and validates connection URLs', () => {
		expect(() => parseSourceDraft({ ...draft, id: 123 })).toThrow(
			/must be text/
		);
		expect(() =>
			parseSourceDraft({ ...draft, password: { action: 'replace' } })
		).toThrow(/non-empty/);
		expect(
			safeSource({
				...source,
				url: 'https://embedded-user:embedded-password@calendar.example/'
			}).url
		).toBe('https://calendar.example/');
		expect(
			mergeSourceDraft(
				{ ...draft, password: { action: 'replace', value: 'replacement' } },
				source
			).password
		).toBe('replacement');
		expect(
			mergeSourceDraft({ ...draft, password: { action: 'clear' } }, source)
				.password
		).toBeUndefined();
		expect(() =>
			mergeSourceDraft(
				{ ...draft, url: 'https://user:password@example.com/' },
				source
			)
		).toThrow(/embedded credentials/);
		expect(() =>
			mergeSourceDraft({ ...draft, provider: 'google' }, source)
		).toThrow(/provider cannot be changed/);
	});
	it('retains refresh tokens when omitted and never resurrects removed or reconnected sources', async () => {
		const google = {
			id: 'google',
			provider: 'google' as const,
			name: 'Google',
			accessToken: 'old',
			refreshToken: 'refresh',
			disabledCalendarIds: ['google:google:YWJj']
		};
		await fs.writeFile(file, JSON.stringify([google]));
		const repository = createSourceRepository(file);
		const refreshed = await repository.updateTokens(google, {
			access_token: 'new',
			expiry_date: 1000
		});
		expect(refreshed.refreshToken).toBe('refresh');
		expect(refreshed.disabledCalendarIds).toEqual(google.disabledCalendarIds);
		const replacement = await repository.updateTokens(refreshed, {
			access_token: 'newer',
			refresh_token: 'replacement'
		});
		expect(replacement.refreshToken).toBe('replacement');
		await expect(
			repository.updateTokens(google, { access_token: 'late' })
		).rejects.toMatchObject({ status: 409 });
		const { revision } = await repository.read();
		await repository.remove(revision, google.id);
		await expect(
			repository.updateTokens(replacement, { access_token: 'late' })
		).rejects.toMatchObject({ status: 409 });
		expect(await loadSources(file)).toEqual([]);
	});
});
