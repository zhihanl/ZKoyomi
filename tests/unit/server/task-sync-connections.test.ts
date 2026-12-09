import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSourceRepository } from '#lib/server/source-repository.js';
import { resetSourcesForTests } from '#lib/server/sources.js';
import { createTaskSyncConnectionService } from '#lib/server/task-sync/connections.js';
import { createTaskSyncRepository } from '#lib/server/task-sync/repository.js';
import { runTaskSync } from '#lib/server/task-sync/worker.js';

const resolveSelection = vi.hoisted(() => vi.fn());
const syncConnection = vi.hoisted(() => vi.fn());
vi.mock('#lib/server/task-sync/sync-connection.js', () => ({
	syncTaskConnection: syncConnection
}));
vi.mock('#lib/server/task-sync/selection.js', () => ({
	resolveSyncSelection: resolveSelection
}));

let directory: string;
beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), 'zkoyomi-sync-connections-'));
	resolveSelection.mockReset();
	resolveSelection.mockResolvedValue({
		taskCalendarIdentity: 'a'.repeat(64),
		googleCalendarIdentity: 'b'.repeat(64)
	});
});
afterEach(async () => {
	resetSourcesForTests();
	await rm(directory, { recursive: true, force: true });
});

function setup() {
	const repository = createTaskSyncRepository(join(directory, 'sync.json'));
	const sources = createSourceRepository(join(directory, 'sources.json'));
	return {
		repository,
		service: createTaskSyncConnectionService(repository, sources)
	};
}

describe('sync connection creation', () => {
	it('persists validated identities and rejects duplicate calendars through other sources', async () => {
		const { repository, service } = setup();
		const initial = await repository.read();
		const saved = await service.create(
			initial.revision,
			'caldav:one:YQ',
			'google:one:Yg'
		);
		expect(saved.configuration.connections).toHaveLength(1);
		expect(saved.configuration.connections[0]).toMatchObject({
			taskCalendarId: 'caldav:one:YQ',
			googleCalendarId: 'google:one:Yg',
			taskCalendarIdentity: 'a'.repeat(64),
			googleCalendarIdentity: 'b'.repeat(64)
		});
		resolveSelection.mockResolvedValueOnce({
			taskCalendarIdentity: 'a'.repeat(64),
			googleCalendarIdentity: 'c'.repeat(64)
		});
		await expect(
			service.create(saved.revision, 'caldav:other:Yw', 'google:other:ZA')
		).rejects.toMatchObject({ status: 400 });
		resolveSelection.mockResolvedValueOnce({
			taskCalendarIdentity: 'd'.repeat(64),
			googleCalendarIdentity: 'b'.repeat(64)
		});
		await expect(
			service.create(saved.revision, 'caldav:other:Yw', 'google:other:ZA')
		).rejects.toMatchObject({ status: 400 });
		expect(await repository.read()).toEqual(saved);
		resolveSelection.mockResolvedValueOnce({
			taskCalendarIdentity: 'd'.repeat(64),
			googleCalendarIdentity: 'c'.repeat(64)
		});
		const second = await service.create(
			saved.revision,
			'caldav:other:Yw',
			'google:other:ZA'
		);
		expect(second.configuration.connections).toHaveLength(2);
	});

	it('rejects concurrent stale selections without overwriting the first connection', async () => {
		const { repository, service } = setup();
		const { revision } = await repository.read();
		const results = await Promise.allSettled([
			service.create(revision, 'caldav:one:YQ', 'google:one:Yg'),
			service.create(revision, 'caldav:two:Yw', 'google:two:ZA')
		]);
		expect(
			results.filter((result) => result.status === 'fulfilled')
		).toHaveLength(1);
		const rejected = results.find((result) => result.status === 'rejected');
		expect(rejected).toMatchObject({ reason: { status: 409 } });
		expect((await repository.read()).configuration.connections).toHaveLength(1);
	});

	it('does not save if a source changes during calendar discovery', async () => {
		const { repository, service } = setup();
		const { revision } = await repository.read();
		resolveSelection.mockImplementationOnce(async () => {
			resetSourcesForTests();
			return {
				taskCalendarIdentity: 'a'.repeat(64),
				googleCalendarIdentity: 'b'.repeat(64)
			};
		});
		await expect(
			service.create(revision, 'caldav:one:YQ', 'google:one:Yg')
		).rejects.toMatchObject({ status: 409 });
		expect((await repository.read()).configuration.connections).toEqual([]);
	});

	it('waits for an in-flight sync before removing only local connection state', async () => {
		const { repository, service } = setup();
		const initial = await repository.read();
		const saved = await service.create(
			initial.revision,
			'caldav:one:YQ',
			'google:one:Yg'
		);
		const connectionId = saved.configuration.connections[0].id;
		let release: () => void = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		let finished = false;
		syncConnection.mockImplementationOnce(async () => {
			await gate;
			finished = true;
		});
		const work = runTaskSync(connectionId);
		const removal = service.remove(saved.revision, connectionId);
		expect((await repository.read()).configuration.connections).toHaveLength(1);
		release();
		await work;
		const removed = await removal;
		expect(finished).toBe(true);
		expect(syncConnection).toHaveBeenCalledTimes(1);
		expect(removed.configuration.connections).toEqual([]);
		await expect(
			service.remove(saved.revision, connectionId)
		).rejects.toMatchObject({
			status: 409
		});
	});
});
