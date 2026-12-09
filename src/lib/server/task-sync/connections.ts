import { randomUUID } from 'node:crypto';
import { HttpError } from '../errors.js';
import { sourceRepository } from '../source-repository.js';
import { getSourceGeneration } from '../sources.js';
import {
	emptySyncOperationalState,
	taskSyncRepository,
	validateReconcileMinutes
} from './repository.js';
import { resolveSyncSelection } from './selection.js';
import { withTaskSyncPaused } from './worker.js';

export function createTaskSyncConnectionService(
	repository = taskSyncRepository,
	sources = sourceRepository,
	pause = withTaskSyncPaused
) {
	async function create(
		revision: string,
		taskCalendarId: string,
		googleCalendarId: string
	) {
		const current = await repository.read();
		if (current.revision !== revision)
			throw new HttpError(
				409,
				'Task sync configuration changed. Reload and retry.',
				true
			);
		const generation = getSourceGeneration();
		const identities = await resolveSyncSelection(
			taskCalendarId,
			googleCalendarId
		);
		return sources.withUnchangedGeneration(generation, () =>
			repository.save(revision, {
				...current.configuration,
				connections: [
					...current.configuration.connections,
					{
						id: randomUUID(),
						taskCalendarId,
						googleCalendarId,
						...identities,
						state: emptySyncOperationalState()
					}
				]
			})
		);
	}

	function remove(revision: string, connectionId: string) {
		return pause(connectionId, async () => {
			const current = await repository.read();
			if (current.revision !== revision)
				throw new HttpError(
					409,
					'Task sync configuration changed. Reload and retry.',
					true
				);
			if (
				!current.configuration.connections.some(
					(entry) => entry.id === connectionId
				)
			)
				throw new HttpError(404, 'Sync connection not found');
			return repository.save(revision, {
				...current.configuration,
				connections: current.configuration.connections.filter(
					(entry) => entry.id !== connectionId
				)
			});
		});
	}

	async function configure(revision: string, reconcileMinutes: unknown) {
		let minutes: number;
		try {
			minutes = validateReconcileMinutes(reconcileMinutes);
		} catch (error) {
			throw new HttpError(
				400,
				error instanceof Error ? error.message : 'Reconcile interval is invalid'
			);
		}
		const current = await repository.read();
		if (current.revision !== revision)
			throw new HttpError(
				409,
				'Task sync configuration changed. Reload and retry.',
				true
			);
		return repository.save(revision, {
			...current.configuration,
			reconcileMinutes: minutes
		});
	}

	return { create, remove, configure };
}
