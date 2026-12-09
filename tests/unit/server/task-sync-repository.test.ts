import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	createTaskSyncRepository,
	emptySyncOperationalState,
	updateConnectionState
} from '#lib/server/task-sync/repository.js';

vi.mock('node:fs/promises', async (original) => ({
	...(await original<typeof fs>())
}));

let directory: string;
beforeEach(async () => {
	directory = await fs.mkdtemp(join(tmpdir(), 'zkoyomi-sync-'));
});
afterEach(async () => {
	vi.restoreAllMocks();
	await fs.rm(directory, { recursive: true, force: true });
});

const connection = {
	id: 'one',
	taskCalendarId: 'caldav:tasks:YQ',
	googleCalendarId: 'google:events:Yg',
	taskCalendarIdentity: 'a'.repeat(64),
	googleCalendarIdentity: 'b'.repeat(64),
	state: emptySyncOperationalState()
};

describe('task sync configuration repository', () => {
	it('starts empty and durably persists configuration across repository instances', async () => {
		const file = join(directory, 'sync.json');
		const repository = createTaskSyncRepository(file);
		const initial = await repository.read();
		expect(initial.configuration).toEqual({
			version: 1,
			connections: [],
			reconcileMinutes: 15
		});
		const saved = await repository.save(initial.revision, {
			version: 1,
			connections: [connection]
		});
		expect(await createTaskSyncRepository(file).read()).toEqual(saved);
		expect((await fs.stat(file)).mode & 0o777).toBe(0o600);
	});

	it('persists a validated reconciliation interval and defaults a missing one', async () => {
		const file = join(directory, 'sync.json');
		const repository = createTaskSyncRepository(file);
		const initial = await repository.read();
		const saved = await repository.save(initial.revision, {
			version: 1,
			connections: [],
			reconcileMinutes: 60
		});
		expect(saved.configuration.reconcileMinutes).toBe(60);
		await fs.writeFile(file, JSON.stringify({ version: 1, connections: [] }));
		const defaulted = await repository.read();
		expect(defaulted.configuration.reconcileMinutes).toBe(15);
		for (const invalid of [0, 1441, 1.5, '15'])
			await expect(
				repository.save(defaulted.revision, {
					version: 1,
					connections: [],
					reconcileMinutes: invalid
				})
			).rejects.toMatchObject({ status: 400 });
	});

	it('rejects concurrent stale writes and preserves data on a failed replacement', async () => {
		const file = join(directory, 'sync.json');
		const repository = createTaskSyncRepository(file);
		const initial = await repository.read();
		const results = await Promise.allSettled([
			repository.save(initial.revision, {
				version: 1,
				connections: [connection]
			}),
			repository.save(initial.revision, { version: 1, connections: [] })
		]);
		expect(results.map((result) => result.status)).toEqual([
			'fulfilled',
			'rejected'
		]);
		const saved = await repository.read();
		vi.spyOn(fs, 'rename').mockRejectedValue(new Error('disk failure'));
		await expect(
			repository.save(saved.revision, { version: 1, connections: [] })
		).rejects.toMatchObject({ status: 500 });
		expect(await repository.read()).toEqual(saved);
		expect(await fs.readdir(directory)).toEqual(['sync.json']);
	});

	it('rejects aliases and unexpected credential fields', async () => {
		const repository = createTaskSyncRepository(join(directory, 'sync.json'));
		const { revision } = await repository.read();
		await expect(
			repository.save(revision, {
				version: 1,
				connections: [
					connection,
					{
						...connection,
						id: 'two',
						taskCalendarId: 'caldav:other:Yw',
						googleCalendarId: 'google:other:ZA',
						googleCalendarIdentity: 'c'.repeat(64)
					}
				]
			})
		).rejects.toMatchObject({ status: 400 });
		await expect(
			repository.save(revision, {
				version: 1,
				connections: [{ ...connection, password: 'secret' }]
			})
		).rejects.toMatchObject({ status: 400 });
	});

	it('does not overwrite malformed saved state', async () => {
		const file = join(directory, 'sync.json');
		await fs.writeFile(file, '{invalid');
		const repository = createTaskSyncRepository(file);
		await expect(repository.read()).rejects.toMatchObject({ status: 500 });
		await expect(
			repository.save('stale', { version: 1, connections: [] })
		).rejects.toMatchObject({ status: 500 });
		expect(await fs.readFile(file, 'utf8')).toBe('{invalid');
	});

	it('durably retains health and issues and rejects unknown state', async () => {
		const file = join(directory, 'sync.json');
		const repository = createTaskSyncRepository(file);
		const { revision } = await repository.read();
		const state = {
			lastSuccessfulSync: '2026-12-08T12:00:00Z',
			lastError: 'google-reconnect',
			issues: [{ id: 'issue', type: 'unsupported', taskIds: ['task-1'] }]
		};
		const saved = await repository.save(revision, {
			version: 1,
			connections: [{ ...connection, state }]
		});
		expect((await createTaskSyncRepository(file).read()).configuration).toEqual(
			saved.configuration
		);
		for (const invalid of [
			{ ...state, refreshToken: 'secret' },
			{ ...state, links: [] },
			{ ...state, issues: [{ ...state.issues[0], type: 'ambiguous' }] }
		])
			await expect(
				repository.save(saved.revision, {
					version: 1,
					connections: [{ ...connection, state: invalid }]
				})
			).rejects.toMatchObject({ status: 400 });
		expect(await repository.read()).toEqual(saved);
	});

	it('keeps locating details on issues and accepts details without them', async () => {
		const file = join(directory, 'sync.json');
		const repository = createTaskSyncRepository(file);
		const { revision } = await repository.read();
		const detailed = {
			taskId: 'task-1',
			title: 'Standup',
			reason: 'Schedule end must follow start',
			url: 'https://calendar.example/tasks/task-1.ics',
			status: 'CANCELLED',
			start: '2026-05-02T10:00:00Z',
			due: '2026-05-02T09:30:00Z',
			duration: 'none',
			occurrence: '2026-05-02T09:00:00Z'
		};
		const older = { taskId: 'task-2', title: null, reason: 'Unsupported' };
		const state = {
			lastSuccessfulSync: null,
			lastError: null,
			issues: [
				{
					id: 'issue',
					type: 'unsupported',
					taskIds: ['task-1', 'task-2'],
					details: [detailed, older]
				}
			]
		};
		const saved = await repository.save(revision, {
			version: 1,
			connections: [{ ...connection, state }]
		});
		expect(
			(await createTaskSyncRepository(file).read()).configuration.connections[0]
				.state.issues[0].details
		).toEqual([detailed, older]);
		for (const invalid of [
			{ ...detailed, url: '' },
			{ ...detailed, calendar: 'extra' }
		])
			await expect(
				repository.save(saved.revision, {
					version: 1,
					connections: [
						{
							...connection,
							state: {
								...state,
								issues: [{ ...state.issues[0], details: [invalid] }]
							}
						}
					]
				})
			).rejects.toMatchObject({ status: 400 });
	});

	it('retries a state update after a concurrent save', async () => {
		const repository = createTaskSyncRepository(join(directory, 'sync.json'));
		const { revision } = await repository.read();
		await repository.save(revision, { version: 1, connections: [connection] });
		const save = repository.save;
		let raced = false;
		const racing = {
			read: repository.read,
			save: async (expected: string, value: unknown) => {
				if (!raced) {
					raced = true;
					const current = await repository.read();
					await save(current.revision, {
						version: 1,
						connections: [
							connection,
							{
								...connection,
								id: 'two',
								taskCalendarId: 'caldav:tasks:Yw',
								googleCalendarId: 'google:events:ZA',
								taskCalendarIdentity: 'c'.repeat(64),
								googleCalendarIdentity: 'd'.repeat(64)
							}
						]
					});
				}
				return save(expected, value);
			}
		};
		await expect(
			updateConnectionState(racing, 'one', (state) => ({
				...state,
				lastError: 'unexpected'
			}))
		).resolves.toBe(true);
		const { configuration } = await repository.read();
		expect(configuration.connections.map((entry) => entry.id)).toEqual([
			'one',
			'two'
		]);
		expect(configuration.connections[0].state.lastError).toBe('unexpected');
		await expect(
			updateConnectionState(repository, 'missing', (state) => state)
		).resolves.toBe(false);
	});

	it('reports uncertainty if the directory cannot be flushed after replacement', async () => {
		const file = join(directory, 'sync.json');
		const repository = createTaskSyncRepository(file);
		const { revision } = await repository.read();
		const originalOpen = fs.open;
		vi.spyOn(fs, 'open').mockImplementation(
			(...args: Parameters<typeof fs.open>) => {
				if (args[0] === directory)
					return Promise.reject(new Error('directory flush failure'));
				return originalOpen(...args);
			}
		);
		await expect(
			repository.save(revision, { version: 1, connections: [connection] })
		).rejects.toThrow('durability could not be confirmed');
		expect((await repository.read()).configuration.connections).toEqual([
			connection
		]);
	});
});
