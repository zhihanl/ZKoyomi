import { startTaskSyncWorker } from '#lib/server/task-sync/worker.js';

export async function init(): Promise<void> {
	startTaskSyncWorker();
}
