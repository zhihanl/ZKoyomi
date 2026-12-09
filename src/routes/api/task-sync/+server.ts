import type { RequestHandler } from './$types.js';
import { errorResponse, HttpError } from '#lib/server/errors.js';
import {
	requireSettingsOrigin,
	settingsBody
} from '#lib/server/settings-origin.js';
import { createTaskSyncConnectionService } from '#lib/server/task-sync/connections.js';
import { taskSyncRepository } from '#lib/server/task-sync/repository.js';
import { runTaskSync } from '#lib/server/task-sync/worker.js';

function safeConfiguration(
	configuration: Awaited<
		ReturnType<typeof taskSyncRepository.read>
	>['configuration']
) {
	return configuration.connections.map(
		({ id, taskCalendarId, googleCalendarId, state }) => ({
			id,
			taskCalendarId,
			googleCalendarId,
			lastSuccessfulSync: state.lastSuccessfulSync,
			lastError: state.lastError,
			issues: state.issues.map(({ id: issueId, type, taskIds, details }) => ({
				id: issueId,
				type,
				taskIds,
				details
			}))
		})
	);
}

function payload(current: Awaited<ReturnType<typeof taskSyncRepository.read>>) {
	return {
		revision: current.revision,
		reconcileMinutes: current.configuration.reconcileMinutes,
		connections: safeConfiguration(current.configuration)
	};
}

export const GET: RequestHandler = async () => {
	try {
		const current = await taskSyncRepository.read();
		return Response.json(payload(current), {
			headers: { 'Cache-Control': 'no-store' }
		});
	} catch (error) {
		return errorResponse(error);
	}
};

export const POST: RequestHandler = async ({ request }) => {
	try {
		requireSettingsOrigin(request);
		const body = await settingsBody(request);
		if (!body || typeof body !== 'object' || Array.isArray(body))
			throw new HttpError(400, 'Task sync operation is invalid');
		const value = body as Record<string, unknown>;
		if (typeof value.revision !== 'string')
			throw new HttpError(400, 'Task sync revision is required');
		const connections = createTaskSyncConnectionService();
		if (value.action === 'create') {
			if (
				typeof value.taskCalendarId !== 'string' ||
				typeof value.googleCalendarId !== 'string'
			)
				throw new HttpError(400, 'Both sync calendars are required');
			const saved = await connections.create(
				value.revision,
				value.taskCalendarId,
				value.googleCalendarId
			);
			const created = saved.configuration.connections.at(-1);
			if (!created) throw new HttpError(500, 'Sync connection was not saved');
			void runTaskSync(created.id).catch(() => {
				console.error(
					`[Task sync] Connection ${created.id} initial sync failed; see health state in Settings`
				);
			});
			return Response.json(payload(saved), {
				headers: { 'Cache-Control': 'no-store' }
			});
		}
		if (value.action === 'remove') {
			if (value.confirmed !== true || typeof value.connectionId !== 'string')
				throw new HttpError(400, 'Confirm removal of this sync connection');
			const saved = await connections.remove(
				value.revision,
				value.connectionId
			);
			return Response.json(payload(saved), {
				headers: { 'Cache-Control': 'no-store' }
			});
		}
		if (value.action === 'run') {
			if (typeof value.connectionId !== 'string')
				throw new HttpError(400, 'Sync connection ID is required');
			// A manual run always reconciles against Google.
			await runTaskSync(value.connectionId, { full: true });
			const current = await taskSyncRepository.read();
			return Response.json(payload(current), {
				headers: { 'Cache-Control': 'no-store' }
			});
		}
		if (value.action === 'configure') {
			const saved = await connections.configure(
				value.revision,
				value.reconcileMinutes
			);
			return Response.json(payload(saved), {
				headers: { 'Cache-Control': 'no-store' }
			});
		}
		throw new HttpError(400, 'Task sync operation is not supported');
	} catch (error) {
		return errorResponse(error);
	}
};
