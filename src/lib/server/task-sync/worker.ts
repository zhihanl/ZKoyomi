import { taskSyncRepository } from './repository.js';
import { syncTaskConnection, type SyncRunOptions } from './sync-connection.js';

const running = new Map<string, Promise<void>>();
const paused = new Map<string, number>();
let timer: ReturnType<typeof setInterval> | null = null;
let startup: ReturnType<typeof setTimeout> | null = null;

export function runTaskSync(
	connectionId: string,
	options: SyncRunOptions = {}
): Promise<void> {
	const active = running.get(connectionId);
	if (active) return active;
	if (paused.has(connectionId)) return Promise.resolve();
	const operation = syncTaskConnection(connectionId, Date.now(), options);
	running.set(connectionId, operation);
	const clear = () => {
		if (running.get(connectionId) === operation) running.delete(connectionId);
	};
	void operation.then(clear, clear);
	return operation;
}

/** Waits for an in-flight run and blocks new runs while `operation` runs. */
export async function withTaskSyncPaused<T>(
	connectionId: string,
	operation: () => Promise<T>
): Promise<T> {
	paused.set(connectionId, (paused.get(connectionId) ?? 0) + 1);
	try {
		await running.get(connectionId)?.catch(() => undefined);
		return await operation();
	} finally {
		const count = (paused.get(connectionId) ?? 1) - 1;
		if (count) paused.set(connectionId, count);
		else paused.delete(connectionId);
	}
}

async function runAll(): Promise<void> {
	const { configuration } = await taskSyncRepository.read();
	await Promise.all(
		configuration.connections.map(async (connection) => {
			try {
				await runTaskSync(connection.id);
			} catch {
				console.error(
					`[Task sync] Connection ${connection.id} failed; see health state in Settings`
				);
			}
		})
	);
}

export function startTaskSyncWorker(): void {
	if (timer) return;
	startup = setTimeout(() => {
		void runAll().catch(() => {
			console.error('[Task sync] Unable to load configured connections');
		});
		startup = null;
	}, 0);
	timer = setInterval(() => {
		void runAll().catch(() => {
			console.error('[Task sync] Unable to load configured connections');
		});
	}, 60_000);
	timer.unref?.();
}

export function stopTaskSyncWorker(): void {
	if (startup) clearTimeout(startup);
	if (timer) clearInterval(timer);
	startup = null;
	timer = null;
}
