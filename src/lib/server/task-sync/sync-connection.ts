import type { calendar_v3 } from 'googleapis';
import { providerCache } from '../cache.js';
import { HttpError } from '../errors.js';
import { fetchCaldavSyncSnapshot } from '../providers/caldav.js';
import {
	GOOGLE_SYNC_MARKERS,
	listGoogleSyncEvents,
	writeGoogleSyncEvent,
	type GoogleSyncEventFields
} from '../providers/google.js';
import { getSources } from '../sources.js';
import { googleTaskEventPatch, sameGoogleReminders } from './fields.js';
import {
	mirroredEventId,
	planTaskMirror,
	type DesiredEvent
} from './mirror.js';
import {
	taskSyncRepository,
	updateConnectionState,
	type SyncConnection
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

async function loadSources(connection: SyncConnection) {
	const [identities, sources] = await Promise.all([
		resolveSyncSelection(
			connection.taskCalendarId,
			connection.googleCalendarId
		),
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

async function mirrorConnection(
	connection: SyncConnection,
	now: number
): Promise<SyncConnection['state']['issues']> {
	const { taskSource, googleSource } = await loadSources(connection);
	const [objects, listed] = await Promise.all([
		fetchCaldavSyncSnapshot(taskSource, connection.taskCalendarId),
		listGoogleSyncEvents(
			googleSource,
			connection.googleCalendarId,
			connection.taskCalendarIdentity
		)
	]);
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
	try {
		for (const desired of plan.events) {
			const current = ownedById.get(desired.id);
			if (current && matches(current.event, desired)) continue;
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
			changed = true;
		}
	} finally {
		if (changed) providerCache.invalidate();
	}
	return plan.issues;
}

export async function syncTaskConnection(
	connectionId: string,
	now = Date.now()
): Promise<void> {
	try {
		const { configuration } = await taskSyncRepository.read();
		const connection = configuration.connections.find(
			(entry) => entry.id === connectionId
		);
		if (!connection) throw new HttpError(404, 'Sync connection not found');
		const issues = await mirrorConnection(connection, now);
		await updateConnectionState(taskSyncRepository, connectionId, () => ({
			lastSuccessfulSync: new Date(now).toISOString(),
			lastError: null,
			issues
		}));
	} catch (error) {
		try {
			await updateConnectionState(
				taskSyncRepository,
				connectionId,
				(state) => ({ ...state, lastError: healthError(error) })
			);
		} catch (healthFailure) {
			console.error(
				`[Task sync] Could not save health state for connection ${connectionId}`,
				healthFailure
			);
		}
		throw error;
	}
}
