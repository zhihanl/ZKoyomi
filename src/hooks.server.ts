import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { startTaskSyncWorker } from '#lib/server/task-sync/worker.js';
import { startReminderWorker } from '#lib/server/push/index.js';
import {
	configuredLogLevel,
	createLogger,
	describeError,
	elapsed,
	redactUrl
} from '#lib/server/log.js';

const log = createLogger('HTTP');

/** Build assets and probes are too noisy to log on every request. */
function isQuietPath(pathname: string): boolean {
	return (
		pathname.startsWith('/_app/') ||
		pathname.startsWith('/fonts/') ||
		pathname === '/favicon.ico' ||
		pathname === '/robots.txt' ||
		pathname === '/service-worker.js' ||
		pathname === '/manifest.webmanifest'
	);
}

export async function init(): Promise<void> {
	createLogger('Server').info('Starting ZKoyomi', {
		logLevel: configuredLogLevel(),
		node: process.version,
		env: process.env.NODE_ENV ?? 'development'
	});
	startTaskSyncWorker();
	startReminderWorker();
}

export const handle: Handle = async ({ event, resolve }) => {
	const startedAt = Date.now();
	const quiet = isQuietPath(event.url.pathname);
	const target = redactUrl(`${event.url.pathname}${event.url.search}`);
	if (!quiet)
		log.debug(`→ ${event.request.method} ${target}`, {
			route: event.route.id ?? undefined
		});
	const response = await resolve(event);
	if (!quiet || response.status >= 400) {
		const details = {
			status: response.status,
			duration: elapsed(startedAt)
		};
		const line = `← ${event.request.method} ${target}`;
		if (response.status >= 500) log.error(line, details);
		else if (response.status >= 400) log.warn(line, details);
		else log.debug(line, details);
	}
	return response;
};

export const handleError: HandleServerError = ({ kind, error, event }) => {
	// Framework errors (404s for unknown routes) are routine; everything else is unexpected.
	const details = { kind, ...describeError(error) };
	const line = `Unhandled error for ${event.request.method} ${redactUrl(`${event.url.pathname}${event.url.search}`)}`;
	if (kind === 'framework') log.debug(line, details);
	else log.error(line, details);
	if (kind === 'unknown' && error instanceof Error && error.stack)
		console.error(error.stack);
};
