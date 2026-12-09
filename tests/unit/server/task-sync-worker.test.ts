import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	runTaskSync,
	startTaskSyncWorker,
	stopTaskSyncWorker,
	withTaskSyncPaused
} from '#lib/server/task-sync/worker.js';

const mocks = vi.hoisted(() => ({
	read: vi.fn(),
	sync: vi.fn()
}));
vi.mock('#lib/server/task-sync/repository.js', () => ({
	taskSyncRepository: { read: mocks.read }
}));
vi.mock('#lib/server/task-sync/sync-connection.js', () => ({
	syncTaskConnection: mocks.sync
}));

beforeEach(() => {
	vi.useFakeTimers();
	vi.resetAllMocks();
});

afterEach(() => {
	stopTaskSyncWorker();
	vi.useRealTimers();
});

describe('task sync worker', () => {
	it('coalesces overlapping runs per connection and allows retry after failure', async () => {
		let release!: () => void;
		mocks.sync.mockReturnValueOnce(
			new Promise<void>((resolve) => {
				release = resolve;
			})
		);
		const first = runTaskSync('connection');
		expect(runTaskSync('connection')).toBe(first);
		expect(mocks.sync).toHaveBeenCalledTimes(1);
		release();
		await first;

		mocks.sync.mockRejectedValueOnce(new Error('provider failed'));
		await expect(runTaskSync('connection')).rejects.toThrow('provider failed');
		mocks.sync.mockResolvedValueOnce(undefined);
		await runTaskSync('connection');
		expect(mocks.sync).toHaveBeenCalledTimes(3);
	});

	it('does not start runs while a connection is paused for removal', async () => {
		let release!: () => void;
		mocks.sync.mockReturnValueOnce(
			new Promise<void>((resolve) => {
				release = resolve;
			})
		);
		const active = runTaskSync('connection');
		let removed = false;
		const removal = withTaskSyncPaused('connection', async () => {
			removed = true;
		});
		await Promise.resolve();
		expect(removed).toBe(false);
		release();
		await active;
		await removal;
		expect(removed).toBe(true);
		const blocked = withTaskSyncPaused('connection', async () => {
			await runTaskSync('connection');
		});
		await blocked;
		expect(mocks.sync).toHaveBeenCalledTimes(1);
	});

	it('starts one periodic runner and stops scheduling on shutdown', async () => {
		mocks.read.mockResolvedValue({
			configuration: { connections: [{ id: 'one' }, { id: 'two' }] }
		});
		mocks.sync.mockResolvedValue(undefined);
		startTaskSyncWorker();
		startTaskSyncWorker();
		await vi.advanceTimersByTimeAsync(0);
		expect(mocks.sync.mock.calls.map(([id]) => id)).toEqual(['one', 'two']);

		stopTaskSyncWorker();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(mocks.sync).toHaveBeenCalledTimes(2);
	});

	it('retries failed connections on the next tick without blocking others', async () => {
		mocks.read.mockResolvedValue({
			configuration: { connections: [{ id: 'one' }, { id: 'two' }] }
		});
		mocks.sync
			.mockRejectedValueOnce(new Error('provider unavailable'))
			.mockResolvedValue(undefined);
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		startTaskSyncWorker();
		await vi.advanceTimersByTimeAsync(0);
		expect(mocks.sync.mock.calls.map(([id]) => id)).toEqual(['one', 'two']);
		expect(log).toHaveBeenCalledTimes(1);
		expect(log.mock.calls[0][0]).toMatch(
			/^\d{4}-\d{2}-\d{2}T[\d:.]+Z ERROR \[TaskSync\] Run failed connection=one duration=\d+ms error="provider unavailable"$/
		);

		await vi.advanceTimersByTimeAsync(60_000);
		expect(mocks.sync.mock.calls.map(([id]) => id)).toEqual([
			'one',
			'two',
			'one',
			'two'
		]);
		log.mockRestore();
	});

	it('can restart scheduling after shutdown', async () => {
		mocks.read.mockResolvedValue({
			configuration: { connections: [{ id: 'one' }] }
		});
		mocks.sync.mockResolvedValue(undefined);
		startTaskSyncWorker();
		await vi.advanceTimersByTimeAsync(0);
		stopTaskSyncWorker();
		startTaskSyncWorker();
		await vi.advanceTimersByTimeAsync(0);
		expect(mocks.sync).toHaveBeenCalledTimes(2);
	});
});
