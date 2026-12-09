import { startTaskSyncWorker } from '#lib/server/task-sync/worker.js';
import { startReminderWorker } from '#lib/server/push/index.js';

export async function init(): Promise<void> {
	startTaskSyncWorker();
	startReminderWorker();
}
