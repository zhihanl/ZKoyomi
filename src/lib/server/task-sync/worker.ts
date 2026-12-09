import { createLogger, describeError, elapsed } from '../log.js';
import { taskSyncRepository } from './repository.js';
import { syncTaskConnection, type SyncRunOptions } from './sync-connection.js';

const log = createLogger('TaskSync');

const running = new Map<string, Promise<void>>();
const paused = new Map<string, number>();
let timer: ReturnType<typeof setInterval> | null = null;
let startup: ReturnType<typeof setTimeout> | null = null;

export function runTaskSync(
	connectionId: string,
	options: SyncRunOptions = {}
): Promise<void> {
	const active = running.get(connectionId);
	if (active) {
		log.debug('Run already in progress; joining it', {
			connection: connectionId
		});
		return active;
	}
	if (paused.has(connectionId)) {
		log.debug('Run skipped while paused', { connection: connectionId });
		return Promise.resolve();
	}
	const startedAt = Date.now();
	log.debug('Run started', {
		connection: connectionId,
		full: options.full ?? false
	});
	const operation = syncTaskConnection(connectionId, Date.now(), options).then(
		() =>
			log.debug('Run finished', {
				connection: connectionId,
				duration: elapsed(startedAt)
			}),
		(error: unknown) => {
			log.error('Run failed', {
				connection: connectionId,
				duration: elapsed(startedAt),
				...describeError(error)
			});
			throw error;
		}
	);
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
	log.debug('Scheduled tick', {
		connections: configuration.connections.length
	});
	await Promise.all(
		configuration.connections.map(async (connection) => {
			try {
				await runTaskSync(connection.id);
			} catch {
				// Already logged by runTaskSync; the health state is shown in Settings.
			}
		})
	);
}

export function startTaskSyncWorker(): void {
	if (timer) return;
	log.info('Worker started', { intervalMs: 60_000 });
	startup = setTimeout(() => {
		void runAll().catch((error: unknown) => {
			log.error('Unable to load configured connections', describeError(error));
		});
		startup = null;
	}, 0);
	timer = setInterval(() => {
		void runAll().catch((error: unknown) => {
			log.error('Unable to load configured connections', describeError(error));
		});
	}, 60_000);
	timer.unref?.();
}

export function stopTaskSyncWorker(): void {
	if (startup) clearTimeout(startup);
	if (timer) clearInterval(timer);
	if (timer) log.info('Worker stopped');
	startup = null;
	timer = null;
}
