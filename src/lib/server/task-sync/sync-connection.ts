import { createHash } from 'node:crypto';
import type { calendar_v3 } from 'googleapis';
import { providerCache } from '../cache.js';
import { HttpError } from '../errors.js';
import { createLogger, describeError } from '../log.js';
import { fetchCaldavSyncSnapshot } from '../providers/caldav/index.js';
import {
	GOOGLE_SYNC_MARKERS,
	listGoogleSyncEvents,
	writeGoogleSyncEvent,
	type GoogleSyncEventFields
} from '../providers/google/index.js';
import { getSourceGeneration, getSources } from '../sources.js';
import { googleTaskEventPatch, sameGoogleReminders } from './fields.js';
import {
	mirroredEventId,
	planTaskMirror,
	type DesiredEvent
} from './mirror.js';
import {
	SYNC_ISSUE_DETAIL_FIELDS,
	taskSyncRepository,
	updateConnectionState,
	type SyncConnection,
	type SyncIssue
} from './repository.js';
import {
	googleEventSchedule,
	googleSchedulePatch,
	sameSchedule
} from './schedule.js';
import { resolveSyncSelection } from './selection.js';

type GoogleEvent = calendar_v3.Schema$Event;

interface OwnedEvent {
	id: string;
	uid: string;
	occurrence: string;
	event: GoogleEvent;
}

function sourceId(calendarId: string): string {
	const [, id] = calendarId.split(':');
	if (!id) throw new HttpError(400, 'Sync calendar source ID is invalid');
	return id;
}

/**
 * Resolved calendar identities per connection and source configuration, so
 * the Google calendar list is fetched once per configuration, not every run.
 */
const identityCache = new Map<
	string,
	{
		generation: number;
		identities: Awaited<ReturnType<typeof resolveSyncSelection>>;
	}
>();

async function resolveIdentities(connection: SyncConnection) {
	const generation = getSourceGeneration();
	const cached = identityCache.get(connection.id);
	if (cached && cached.generation === generation) return cached.identities;
	const identities = await resolveSyncSelection(
		connection.taskCalendarId,
		connection.googleCalendarId
	);
	identityCache.set(connection.id, { generation, identities });
	return identities;
}

async function loadSources(connection: SyncConnection) {
	const [identities, sources] = await Promise.all([
		resolveIdentities(connection),
		getSources()
	]);
	if (
		identities.taskCalendarIdentity !== connection.taskCalendarIdentity ||
		identities.googleCalendarIdentity !== connection.googleCalendarIdentity
	)
		throw new HttpError(
			409,
			'Sync calendar identity changed; reconnect to resume',
			true
		);
	const taskSource = sources.find(
		(entry) => entry.id === sourceId(connection.taskCalendarId)
	);
	const googleSource = sources.find(
		(entry) => entry.id === sourceId(connection.googleCalendarId)
	);
	if (!taskSource || !googleSource)
		throw new HttpError(409, 'A sync calendar source is unavailable', true);
	return { taskSource, googleSource };
}

/** Keeps only events whose ID proves they were created for this calendar. */
function ownedEvents(
	events: GoogleEvent[],
	taskCalendarIdentity: string
): OwnedEvent[] {
	return events.flatMap((event) => {
		const markers = event.extendedProperties?.private ?? {};
		const uid = markers[GOOGLE_SYNC_MARKERS.uid];
		const occurrence = markers[GOOGLE_SYNC_MARKERS.occurrence] ?? '';
		if (
			!event.id ||
			!uid ||
			markers[GOOGLE_SYNC_MARKERS.calendar] !== taskCalendarIdentity ||
			event.id !== mirroredEventId(taskCalendarIdentity, uid, occurrence)
		)
			return [];
		return [{ id: event.id, uid, occurrence, event }];
	});
}

function eventFields(desired: DesiredEvent): GoogleSyncEventFields {
	return {
		...googleTaskEventPatch(desired.fields),
		...googleSchedulePatch(desired.schedule)
	};
}

function matches(event: GoogleEvent, desired: DesiredEvent): boolean {
	if (event.status === 'cancelled') return false;
	const fields = googleTaskEventPatch(desired.fields);
	if (
		(event.summary ?? '') !== fields.summary ||
		(event.description ?? '') !== fields.description ||
		(event.location ?? '') !== fields.location ||
		!sameGoogleReminders(event.reminders, fields.reminders)
	)
		return false;
	const expected = desired.schedule;
	try {
		const actual = googleEventSchedule(
			event,
			expected.kind === 'timed' ? expected.start.timeZoneId : 'UTC'
		);
		if (!sameSchedule(actual, expected)) return false;
	} catch {
		return false;
	}
	if (expected.kind !== 'timed') return true;
	const zone = googleSchedulePatch(expected).start?.timeZone ?? null;
	return (
		(event.start?.timeZone ?? null) === zone &&
		(event.end?.timeZone ?? null) === zone
	);
}

function healthError(error: unknown): SyncConnection['state']['lastError'] {
	if (error instanceof HttpError) {
		if (error.status === 401) return 'google-reconnect';
		if (error.status === 404 || error.status === 403 || error.status === 409)
			return 'calendar-unavailable';
		if (error.message.toLowerCase().includes('google'))
			return 'google-unavailable';
		if (error.message.toLowerCase().includes('caldav'))
			return 'caldav-unavailable';
	}
	return 'unexpected';
}

/** Last successful full reconciliation per connection, in memory. */
const reconciliations = new Map<
	string,
	{ fingerprint: string; reconciledAt: number }
>();

function snapshotFingerprint(
	objects: { url: string; etag?: string; data?: unknown }[]
): string {
	const hash = createHash('sha256');
	for (const object of [...objects].sort((a, b) => a.url.localeCompare(b.url)))
		hash.update(
			`${object.url}\u0000${object.etag ?? ''}\u0000${String(object.data ?? '')}\u0000`
		);
	return hash.digest('hex');
}

/** Clears in-memory run state so tests start from a cold server. */
export function resetTaskSyncRunnerForTests(): void {
	identityCache.clear();
	reconciliations.clear();
}

const log = createLogger('TaskSync');

export interface SyncRunOptions {
	/** Reconcile against Google even if the CalDAV calendar is unchanged. */
	full?: boolean;
}

async function mirrorConnection(
	connection: SyncConnection,
	now: number,
	options: SyncRunOptions,
	reconcileMs: number
): Promise<{ issues: SyncConnection['state']['issues']; skipped: boolean }> {
	const { taskSource, googleSource } = await loadSources(connection);
	const objects = await fetchCaldavSyncSnapshot(
		taskSource,
		connection.taskCalendarId
	);
	const fingerprint = snapshotFingerprint(objects);
	const previous = reconciliations.get(connection.id);
	if (
		!options.full &&
		previous &&
		previous.fingerprint === fingerprint &&
		now - previous.reconciledAt < reconcileMs
	) {
		// Nothing changed on the CalDAV side: Google was reconciled recently, so
		// this run costs no Google requests.
		log.debug('CalDAV tasks unchanged; skipping Google reconciliation', {
			connection: connection.id,
			objects: objects.length,
			nextFullReconcileIn: `${Math.max(0, Math.round((previous.reconciledAt + reconcileMs - now) / 1000))}s`
		});
		return { issues: connection.state.issues, skipped: true };
	}
	log.debug('Reconciling with Google', {
		connection: connection.id,
		objects: objects.length,
		reason: options.full
			? 'full run requested'
			: !previous
				? 'first run'
				: previous.fingerprint !== fingerprint
					? 'CalDAV tasks changed'
					: 'reconcile interval elapsed'
	});
	reconciliations.delete(connection.id);
	const listed = await listGoogleSyncEvents(
		googleSource,
		connection.googleCalendarId,
		connection.taskCalendarIdentity
	);
	const owned = ownedEvents(listed, connection.taskCalendarIdentity);
	const existing = new Map<string, Set<string>>();
	for (const entry of owned) {
		const occurrences = existing.get(entry.uid) ?? new Set<string>();
		occurrences.add(entry.occurrence);
		existing.set(entry.uid, occurrences);
	}
	const plan = planTaskMirror({
		objects: objects.map((object) => ({
			url: object.url,
			data: String(object.data)
		})),
		taskCalendarIdentity: connection.taskCalendarIdentity,
		existing,
		now,
		floatingZone: taskSource.displayTimeZone ?? 'UTC'
	});

	const ownedById = new Map(owned.map((entry) => [entry.id, entry]));
	const desiredIds = new Set(plan.events.map((entry) => entry.id));
	let changed = false;
	const counts = { created: 0, updated: 0, deleted: 0, unchanged: 0 };
	try {
		for (const desired of plan.events) {
			const current = ownedById.get(desired.id);
			if (current && matches(current.event, desired)) {
				counts.unchanged += 1;
				continue;
			}
			if (current) counts.updated += 1;
			else counts.created += 1;
			await writeGoogleSyncEvent(googleSource, connection.googleCalendarId, {
				action: current ? 'update' : 'create',
				id: desired.id,
				markers: {
					calendar: connection.taskCalendarIdentity,
					uid: desired.uid,
					occurrence: desired.occurrence
				},
				fields: eventFields(desired)
			});
			changed = true;
		}
		for (const entry of owned) {
			if (
				desiredIds.has(entry.id) ||
				entry.event.status === 'cancelled' ||
				plan.preservedUids.has(entry.uid) ||
				(!plan.deleteOrphans && !plan.taskUids.has(entry.uid))
			)
				continue;
			await writeGoogleSyncEvent(googleSource, connection.googleCalendarId, {
				action: 'delete',
				id: entry.id
			});
			counts.deleted += 1;
			changed = true;
		}
	} finally {
		if (changed) providerCache.invalidate();
	}
	reconciliations.set(connection.id, { fingerprint, reconciledAt: now });
	log.info('Reconciled with Google', {
		connection: connection.id,
		owned: owned.length,
		desired: plan.events.length,
		...counts,
		issues: plan.issues.reduce((sum, issue) => sum + issue.details.length, 0)
	});
	return { issues: plan.issues, skipped: false };
}

const ISSUE_LABELS: Record<SyncIssue['type'], string> = {
	undated: 'Task has no schedule',
	unsupported: 'Unsupported item or schedule'
};

/** Logs each unsynced task the first time it appears and when it clears. */
function logIssueChanges(
	connection: SyncConnection,
	issues: SyncIssue[]
): void {
	const key = (type: SyncIssue['type'], taskId: string) =>
		`${type}\u0000${taskId}`;
	const previous = new Set(
		connection.state.issues.flatMap((issue) =>
			issue.details.map((detail) => key(issue.type, detail.taskId))
		)
	);
	const current = new Set<string>();
	const label = `${connection.taskCalendarId} → ${connection.googleCalendarId}`;
	for (const issue of issues) {
		for (const detail of issue.details) {
			current.add(key(issue.type, detail.taskId));
			if (previous.has(key(issue.type, detail.taskId))) continue;
			log.warn(
				`${label}: ${ISSUE_LABELS[issue.type]}: ${detail.title ? `"${detail.title}" ` : ''}(${detail.taskId}) — ${detail.reason}`,
				Object.fromEntries(
					SYNC_ISSUE_DETAIL_FIELDS.flatMap((field) =>
						detail[field] ? [[field, detail[field]]] : []
					)
				)
			);
		}
	}
	const cleared = [...previous].filter((entry) => !current.has(entry)).length;
	if (cleared)
		log.info(`${label}: ${cleared} previously unsynced task(s) now sync`);
}

export async function syncTaskConnection(
	connectionId: string,
	now = Date.now(),
	options: SyncRunOptions = {}
): Promise<void> {
	try {
		const { configuration } = await taskSyncRepository.read();
		const connection = configuration.connections.find(
			(entry) => entry.id === connectionId
		);
		if (!connection) throw new HttpError(404, 'Sync connection not found');
		const { issues, skipped } = await mirrorConnection(
			connection,
			now,
			options,
			configuration.reconcileMinutes * 60_000
		);
		if (!skipped) logIssueChanges(connection, issues);
		await updateConnectionState(taskSyncRepository, connectionId, () => ({
			lastSuccessfulSync: new Date(now).toISOString(),
			lastError: null,
			issues
		}));
	} catch (error) {
		reconciliations.delete(connectionId);
		try {
			await updateConnectionState(
				taskSyncRepository,
				connectionId,
				(state) => ({ ...state, lastError: healthError(error) })
			);
		} catch (healthFailure) {
			log.error('Could not save health state', {
				connection: connectionId,
				...describeError(healthFailure)
			});
		}
		throw error;
	}
}
