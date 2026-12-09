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
			issues: state.issues.map(({ id: issueId, type, taskIds }) => ({
				id: issueId,
				type,
				taskIds
			}))
		})
	);
}

export const GET: RequestHandler = async () => {
	try {
		const current = await taskSyncRepository.read();
		return Response.json(
			{
				revision: current.revision,
				connections: safeConfiguration(current.configuration)
			},
			{ headers: { 'Cache-Control': 'no-store' } }
		);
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
			return Response.json(
				{
					revision: saved.revision,
					connections: safeConfiguration(saved.configuration)
				},
				{ headers: { 'Cache-Control': 'no-store' } }
			);
		}
		if (value.action === 'remove') {
			if (value.confirmed !== true || typeof value.connectionId !== 'string')
				throw new HttpError(400, 'Confirm removal of this sync connection');
			const saved = await connections.remove(
				value.revision,
				value.connectionId
			);
			return Response.json(
				{
					revision: saved.revision,
					connections: safeConfiguration(saved.configuration)
				},
				{ headers: { 'Cache-Control': 'no-store' } }
			);
		}
		if (value.action === 'run') {
			if (typeof value.connectionId !== 'string')
				throw new HttpError(400, 'Sync connection ID is required');
			await runTaskSync(value.connectionId);
			const current = await taskSyncRepository.read();
			return Response.json(
				{
					revision: current.revision,
					connections: safeConfiguration(current.configuration)
				},
				{ headers: { 'Cache-Control': 'no-store' } }
			);
		}
		throw new HttpError(400, 'Task sync operation is not supported');
	} catch (error) {
		return errorResponse(error);
	}
};
