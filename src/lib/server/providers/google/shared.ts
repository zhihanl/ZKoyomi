import { google, type calendar_v3 } from 'googleapis';
import { googleSession } from '../../google-auth.js';
import { sourceFingerprint } from '../../source-repository.js';
import { GOOGLE_MAX_REMINDER_MINUTES } from '../../../calendar/reminders.js';
import type {
	Calendar as NormalizedCalendar,
	CalendarCapabilities
} from '../../../calendar/types.js';
import { HttpError } from '../../errors.js';
import { createLogger } from '../../log.js';
import { getSourceGeneration, type ServerSource } from '../../sources.js';

export type GoogleCalendarApi = ReturnType<typeof google.calendar>;
export type GoogleEvent = calendar_v3.Schema$Event;

export const calendarRefs = new Map<
	string,
	{
		sourceId: string;
		googleId: string;
		calendar: NormalizedCalendar;
		readOnly: boolean;
	}
>();
export const accessRoles = new Map<string, string>();
export interface GoogleSyncState {
	token: string;
	events: Map<string, GoogleEvent>;
}
/**
 * Incremental sync state keyed by calendar and the time window the token was
 * issued for: Google scopes a sync token to its original query, so a token
 * from one window never reports events that only fall in another.
 */
export const syncStates = new Map<string, GoogleSyncState>();
/** Distinct windows remembered per calendar before the oldest is dropped. */
export const MAX_SYNC_WINDOWS_PER_CALENDAR = 8;

export function syncStateKey(
	calendarId: string,
	from: string,
	to: string
): string {
	return `${calendarId}\u0000${from}\u0000${to}`;
}

export function forgetSyncStates(calendarId: string): void {
	const prefix = `${calendarId}\u0000`;
	for (const key of syncStates.keys()) {
		if (key.startsWith(prefix)) syncStates.delete(key);
	}
}

export function rememberSyncState(key: string, state: GoogleSyncState): void {
	syncStates.delete(key);
	syncStates.set(key, state);
	const prefix = key.slice(0, key.indexOf('\u0000') + 1);
	const windows = [...syncStates.keys()].filter((entry) =>
		entry.startsWith(prefix)
	);
	for (const stale of windows.slice(
		0,
		Math.max(0, windows.length - MAX_SYNC_WINDOWS_PER_CALENDAR)
	)) {
		syncStates.delete(stale);
	}
}
let clientFactory: ((source: ServerSource) => GoogleCalendarApi) | undefined;
export const sessions = new Map<
	string,
	{ fingerprint: string; session: ReturnType<typeof googleSession> }
>();
let generation = getSourceGeneration();
let epoch = 0;

export function invalidateGoogle(): void {
	calendarRefs.clear();
	accessRoles.clear();
	syncStates.clear();
	sessions.clear();
	generation = getSourceGeneration();
	epoch += 1;
}
export function currentGeneration(): number {
	if (generation !== getSourceGeneration()) invalidateGoogle();
	return epoch;
}
export async function openSession(source: ServerSource) {
	currentGeneration();
	if (clientFactory)
		return { api: clientFactory(source), flush: async () => {} };
	const fingerprint = sourceFingerprint(source);
	let cached = sessions.get(source.id);
	if (!cached || cached.fingerprint !== fingerprint) {
		const session = googleSession(source);
		cached = { fingerprint, session };
		sessions.set(source.id, cached);
		session.catch(() => {
			if (sessions.get(source.id)?.session === session)
				sessions.delete(source.id);
		});
	}
	return cached.session;
}

export function stableId(sourceId: string, googleId: string): string {
	return `google:${sourceId}:${Buffer.from(googleId).toString('base64url')}`;
}

export function color(value: string | null | undefined): string {
	return value && /^#[\da-f]{6}$/i.test(value) ? value : '#4285f4';
}

export function assertGoogleReminderLimit(
	reminders: readonly { minutes: number }[] | null
): true {
	if (
		reminders?.some(
			(reminder) => reminder.minutes > GOOGLE_MAX_REMINDER_MINUTES
		)
	)
		throw new HttpError(
			400,
			'Google reminders cannot be more than 4 weeks before'
		);
	return true;
}

export const googleCapabilities: CalendarCapabilities = {
	location: 'read-write',
	description: 'read-write',
	timeZone: 'read-write',
	recurrence: 'read-write',
	reminders: 'read-write',
	reminderLimitMinutes: GOOGLE_MAX_REMINDER_MINUTES,
	availability: 'read-write',
	visibility: 'read-write',
	participants: 'read-write',
	participantNotifications: 'controllable'
};

export const log = createLogger('Google');

export function replacedTime(
	value: calendar_v3.Schema$EventDateTime
): calendar_v3.Schema$EventDateTime {
	return {
		date: value.date ?? null,
		dateTime: value.dateTime ?? null,
		timeZone: value.timeZone ?? null
	};
}

export function errorStatus(error: unknown): number | undefined {
	const status = (error as { code?: unknown }).code;
	return typeof status === 'number' ? status : undefined;
}

/** Writes one mirrored event, overwriting only the fields the sync manages. */

export function setGoogleClientFactoryForTests(
	factory: (source: ServerSource) => GoogleCalendarApi
): void {
	clientFactory = factory;
}

export function resetGoogleForTests(): void {
	invalidateGoogle();
	clientFactory = undefined;
}
